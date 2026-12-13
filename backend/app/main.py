import logging
import os
import re
import secrets
import sqlite3
import uuid
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator
from pwdlib import PasswordHash
from pwdlib.exceptions import HashVerificationError, UnknownHashError

from .assistant import GeminiDecision, ask_gemini
from .auth import ACCESS_TOKEN_MINUTES, create_access_token, optional_customer, require_admin, require_customer
from .database import connect, initialize_database

BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BACKEND_DIR / ".env")
logger = logging.getLogger(__name__)

app = FastAPI(title="DemoMart Support API", version="1.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("FRONTEND_URL", "http://localhost:5173")],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.on_event("startup")
def startup() -> None:
    initialize_database()


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ChatRequest(StrictModel):
    message: str = Field(min_length=1, max_length=2000)
    conversation_id: str | None = Field(default=None, min_length=1, max_length=80)


class RegisterRequest(StrictModel):
    email: str = Field(min_length=5, max_length=254)
    password: SecretStr = Field(min_length=12, max_length=128)

    @field_validator("email")
    @classmethod
    def valid_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", normalized):
            raise ValueError("Enter a valid email address.")
        return normalized


class CustomerLoginRequest(StrictModel):
    email: str = Field(min_length=5, max_length=254)
    password: SecretStr = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()


class AdminLoginRequest(StrictModel):
    password: SecretStr = Field(min_length=1, max_length=128)


class FeedbackRequest(StrictModel):
    conversation_id: str = Field(min_length=1, max_length=80)
    message_id: int = Field(gt=0)
    helpful: bool


class TicketUpdate(StrictModel):
    ticket_id: int | None = Field(default=None, gt=0)
    status: Literal["open", "in_progress", "resolved"]


class FAQCreate(StrictModel):
    category: str = Field(min_length=2, max_length=60)
    question: str = Field(min_length=5, max_length=250)
    answer: str = Field(min_length=5, max_length=2000)


password_hasher = PasswordHash.recommended()


def is_greeting(message: str) -> bool:
    text = re.sub(r"[^a-z\s]", "", message.lower()).strip()
    return bool(re.fullmatch(r"(?:hi|hello|hey|good morning|good afternoon|good evening|howdy)(?: there)?", text))


def is_human_request(message: str) -> bool:
    return bool(re.search(r"\b(human|real person|representative|agent|talk to someone|speak to someone|speak with someone)\b", message, re.I))


def infer_critical_intent(message: str) -> str | None:
    text = message.lower()
    payment_issue = re.search(
        r"\b(payment|charge|charged|billing|card|transaction)\b.*\b(problem|issue|wrong|failed|declined|missing|double|twice|stuck|pending|incorrect|unrecognized|unauthorized)\b"
        r"|\b(double charge|double charged|charged twice|payment failed|card declined|payment declined|unauthorized charge)\b",
        text,
    )
    security_issue = re.search(
        r"\b(hack(?:ed)?|compromised|unauthorized login|unrecognized login|suspicious login|account security|stolen account|locked out|can't access my account|cannot access my account)\b",
        text,
    )
    if payment_issue:
        return "payment_problem"
    if security_issue:
        return "account_security"
    return None


def fallback_intent(message: str) -> str:
    critical = infer_critical_intent(message)
    if critical:
        return critical
    text = message.lower()
    if any(term in text for term in ("refund", "money back")):
        return "refund"
    if any(term in text for term in ("return", "exchange")):
        return "return"
    if any(term in text for term in ("shipping", "delivery", "package", "tracking", "track")):
        return "shipping"
    if any(term in text for term in ("order", "cancel", "confirmation")):
        return "order"
    return "general"


def fallback_sentiment(message: str) -> str:
    return "frustrated" if any(term in message.lower() for term in ("angry", "frustrated", "upset", "terrible", "ridiculous")) else "calm"


def escalation_reason(decision: GeminiDecision, message: str, negative_count: int) -> str | None:
    if decision.wants_human or is_human_request(message):
        return "Customer requested a human"
    if decision.intent == "payment_problem":
        return "Payment problem"
    if decision.intent == "account_security":
        return "Account security concern"
    if negative_count >= 2:
        return "Customer said two answers did not help"
    if not decision.faq_ids and not is_greeting(message):
        return "No matching FAQ found"
    return None


def ensure_conversation(conversation_id: str | None, user_id: int | None = None) -> str:
    with connect() as db:
        if conversation_id:
            row = db.execute("SELECT user_id FROM conversations WHERE id=?", (conversation_id,)).fetchone()
            if not row or row["user_id"] != user_id:
                raise HTTPException(status_code=404, detail="Conversation not found. Start a new chat.")
            return conversation_id
        new_id = str(uuid.uuid4())
        db.execute("INSERT INTO conversations(id, user_id) VALUES (?, ?)", (new_id, user_id))
        return new_id


def load_faqs(active_only: bool = False) -> list[dict]:
    query = "SELECT id, category, question, answer, active FROM faqs"
    if active_only:
        query += " WHERE active=1"
    query += " ORDER BY id"
    with connect() as db:
        return [dict(row) for row in db.execute(query).fetchall()]


def load_recent_history(conversation_id: str, limit: int = 12) -> list[dict]:
    with connect() as db:
        rows = db.execute(
            "SELECT role, content FROM messages WHERE conversation_id=? ORDER BY id DESC LIMIT ?",
            (conversation_id, limit),
        ).fetchall()
    return [{"role": row["role"], "text": row["content"]} for row in reversed(rows)]


def transcript(conversation_id: str) -> list[dict]:
    with connect() as db:
        rows = db.execute(
            "SELECT id, role, content, created_at FROM messages WHERE conversation_id=? ORDER BY id",
            (conversation_id,),
        ).fetchall()
    return [{"id": row["id"], "role": row["role"], "text": row["content"], "time": row["created_at"]} for row in rows]


def transcript_summary(conversation_id: str) -> str:
    with connect() as db:
        rows = db.execute(
            "SELECT role, content FROM messages WHERE conversation_id=? ORDER BY id DESC LIMIT 12",
            (conversation_id,),
        ).fetchall()
    lines = [f"{row['role']}: {row['content']}" for row in reversed(rows)]
    return " | ".join(lines)[-1200:] or "Customer requested DemoMart support."


def save_assistant_message(conversation_id: str, answer: str) -> int:
    with connect() as db:
        cursor = db.execute(
            "INSERT INTO messages(conversation_id, role, content) VALUES (?, 'assistant', ?)",
            (conversation_id, answer),
        )
        return cursor.lastrowid


def ticket_priority(intent: str, sentiment: str, wants_human: bool) -> str:
    if intent in {"payment_problem", "account_security"}:
        return "high"
    if sentiment == "frustrated" or wants_human:
        return "medium"
    return "low"


def create_ticket(
    conversation_id: str,
    reason: str,
    intent: str,
    sentiment: str,
    summary: str,
    wants_human: bool = False,
) -> dict:
    priority = ticket_priority(intent, sentiment, wants_human)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        existing = db.execute(
            "SELECT * FROM tickets WHERE conversation_id=? AND status!='resolved' ORDER BY id DESC LIMIT 1",
            (conversation_id,),
        ).fetchone()
        if existing:
            db.execute(
                "UPDATE tickets SET summary=?, intent=?, sentiment=?, priority=?, reason=?, updated_at=CURRENT_TIMESTAMP WHERE id=?",
                (summary, intent, sentiment, priority, reason, existing["id"]),
            )
            ticket = db.execute("SELECT * FROM tickets WHERE id=?", (existing["id"],)).fetchone()
        else:
            cursor = db.execute(
                "INSERT INTO tickets(conversation_id, summary, intent, sentiment, priority, reason) VALUES (?, ?, ?, ?, ?, ?)",
                (conversation_id, summary, intent, sentiment, priority, reason),
            )
            ticket = db.execute("SELECT * FROM tickets WHERE id=?", (cursor.lastrowid,)).fetchone()
        db.execute(
            "UPDATE conversations SET outcome='escalated', intent=?, sentiment=?, summary=?, updated_at=CURRENT_TIMESTAMP WHERE id=?",
            (intent, sentiment, summary, conversation_id),
        )
        return dict(ticket)


def ticket_response(ticket: dict, apology: bool = False) -> str:
    if apology:
        return f"Sorry, I couldn't check our help articles just now. I've opened support ticket #{ticket['id']} so our team can help."
    return f"I've passed this to our support team. Your support ticket is #{ticket['id']}."


def ticket_json(row, messages: list[dict]) -> dict:
    result = dict(row)
    result["transcript"] = messages
    return result


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}


def customer_record(principal: dict) -> dict:
    try:
        user_id = int(principal["sub"])
    except (KeyError, TypeError, ValueError):
        raise HTTPException(status_code=401, detail="Customer sign-in is invalid. Please sign in again.") from None
    with connect() as db:
        user = db.execute("SELECT id, email, created_at FROM users WHERE id=?", (user_id,)).fetchone()
    if not user:
        raise HTTPException(status_code=401, detail="Customer account no longer exists.")
    return dict(user)


def auth_payload(token: str, user: dict | None = None) -> dict:
    response = {"access_token": token, "token_type": "bearer", "expires_in": ACCESS_TOKEN_MINUTES * 60}
    if user is not None:
        response["user"] = {"id": user["id"], "email": user["email"]}
    return response


@app.post("/api/auth/register", status_code=201)
def register_customer(payload: RegisterRequest) -> dict:
    password = payload.password.get_secret_value()
    password_hash = password_hasher.hash(password)
    try:
        with connect() as db:
            cursor = db.execute(
                "INSERT INTO users(email, password_hash) VALUES (?, ?)", (payload.email, password_hash)
            )
            user = db.execute("SELECT id, email FROM users WHERE id=?", (cursor.lastrowid,)).fetchone()
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=409, detail="An account with this email already exists.") from None
    return auth_payload(create_access_token(str(user["id"]), "customer"), dict(user))


@app.post("/api/auth/login")
def login_customer(payload: CustomerLoginRequest) -> dict:
    with connect() as db:
        user = db.execute("SELECT id, email, password_hash FROM users WHERE email=?", (payload.email,)).fetchone()
    valid = False
    if user:
        try:
            valid = password_hasher.verify(payload.password.get_secret_value(), user["password_hash"])
        except (HashVerificationError, UnknownHashError):
            valid = False
    if not valid:
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    return auth_payload(create_access_token(str(user["id"]), "customer"), dict(user))


@app.get("/api/auth/me")
def current_customer(principal: dict = Depends(require_customer)) -> dict:
    return customer_record(principal)


@app.post("/api/admin/auth/login")
def login_admin(payload: AdminLoginRequest) -> dict:
    expected = os.getenv("ADMIN_PASSWORD", "")
    supplied = payload.password.get_secret_value()
    if not expected or not secrets.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Administrator password is incorrect.")
    return auth_payload(create_access_token("admin", "admin"))


@app.get("/api/customer/conversations")
def customer_conversations(principal: dict = Depends(require_customer)) -> list[dict]:
    customer = customer_record(principal)
    with connect() as db:
        rows = db.execute(
            """SELECT c.id, c.intent, c.outcome, c.summary, c.created_at, c.updated_at,
                (SELECT content FROM messages m WHERE m.conversation_id=c.id AND m.role='customer' ORDER BY m.id DESC LIMIT 1) AS last_message,
                (SELECT id FROM tickets t WHERE t.conversation_id=c.id AND t.status!='resolved' ORDER BY t.id DESC LIMIT 1) AS open_ticket_id
                FROM conversations c WHERE c.user_id=? ORDER BY c.updated_at DESC""",
            (customer["id"],),
        ).fetchall()
    return [dict(row) for row in rows]


@app.get("/api/customer/conversations/{conversation_id}")
def customer_conversation(conversation_id: str, principal: dict = Depends(require_customer)) -> dict:
    customer = customer_record(principal)
    with connect() as db:
        conversation = db.execute(
            "SELECT id, intent, sentiment, outcome, summary, created_at, updated_at FROM conversations WHERE id=? AND user_id=?",
            (conversation_id, customer["id"]),
        ).fetchone()
        if not conversation:
            raise HTTPException(status_code=404, detail="Conversation not found.")
        ticket = db.execute(
            "SELECT id, status, reason, created_at FROM tickets WHERE conversation_id=? ORDER BY id DESC LIMIT 1",
            (conversation_id,),
        ).fetchone()
    return {**dict(conversation), "transcript": transcript(conversation_id), "ticket": dict(ticket) if ticket else None}


@app.get("/api/faqs")
def list_faqs(search: str = Query(default="", max_length=100), category: str | None = Query(default=None, max_length=60)) -> list[dict]:
    query = "SELECT id, category, question, answer FROM faqs WHERE active=1"
    conditions: list[str] = []
    params: list[str] = []
    if category:
        conditions.append("LOWER(category)=LOWER(?)")
        params.append(category.strip())
    if search.strip():
        conditions.append("(question LIKE ? OR answer LIKE ? OR category LIKE ?)")
        pattern = f"%{search.strip()}%"
        params.extend([pattern, pattern, pattern])
    if conditions:
        query += " AND " + " AND ".join(conditions)
    query += " ORDER BY id"
    with connect() as db:
        return [dict(row) for row in db.execute(query, params).fetchall()]


@app.post("/api/chat")
def chat(payload: ChatRequest, principal: dict | None = Depends(optional_customer)) -> dict:
    user_id = customer_record(principal)["id"] if principal else None
    conversation_id = ensure_conversation(payload.conversation_id, user_id)
    with connect() as db:
        db.execute("INSERT INTO messages(conversation_id, role, content) VALUES (?, 'customer', ?)", (conversation_id, payload.message))
        conversation = db.execute(
            "SELECT negative_answer_count FROM conversations WHERE id=?", (conversation_id,)
        ).fetchone()
    history = load_recent_history(conversation_id)
    faqs = load_faqs()
    fallback = False
    try:
        decision = ask_gemini(history, faqs)
        faq_by_id = {faq["id"]: faq for faq in faqs if faq["active"]}
        if any(faq_id not in faq_by_id for faq_id in decision.faq_ids):
            raise ValueError("Gemini returned an unknown or inactive FAQ ID")
    except Exception as exc:
        # Only the exception type is logged because model inputs may contain private support data.
        logger.warning(
            "Gemini reply failed validation (%s, service_status=%s); escalating to support",
            type(exc).__name__, getattr(exc, "code", "unknown"),
        )
        fallback = True
        critical_intent = infer_critical_intent(payload.message)
        intent = critical_intent or fallback_intent(payload.message)
        decision = GeminiDecision(
            reply="Sorry, I couldn't check our help articles just now.",
            intent=intent,
            sentiment=fallback_sentiment(payload.message),
            faq_ids=[],
            wants_human=is_human_request(payload.message),
            summary=transcript_summary(conversation_id),
        )

    if fallback:
        reason = "Assistant service unavailable"
    else:
        critical_intent = infer_critical_intent(payload.message)
        if critical_intent:
            decision.intent = critical_intent
        if is_human_request(payload.message):
            decision.wants_human = True
        reason = escalation_reason(decision, payload.message, conversation["negative_answer_count"])

    with connect() as db:
        db.execute(
            "UPDATE conversations SET intent=?, sentiment=?, summary=?, updated_at=CURRENT_TIMESTAMP WHERE id=?",
            (decision.intent, decision.sentiment, decision.summary, conversation_id),
        )

    if reason:
        ticket = create_ticket(conversation_id, reason, decision.intent, decision.sentiment, decision.summary, decision.wants_human)
        answer = ticket_response(ticket, apology=fallback)
        message_id = save_assistant_message(conversation_id, answer)
        return {
            "conversation_id": conversation_id, "message_id": message_id, "answer": answer,
            "reply": answer, "escalated": True, "ticket_id": ticket["id"], "faq_id": None,
            "faq_ids": decision.faq_ids, "intent": decision.intent, "sentiment": decision.sentiment,
            "wants_human": decision.wants_human, "summary": decision.summary,
        }

    if is_greeting(payload.message):
        answer = "Hi! I'm the DemoMart assistant. What can I help you with today?"
        with connect() as db:
            db.execute("UPDATE conversations SET outcome='open' WHERE id=?", (conversation_id,))
    else:
        answer = "\n\n".join(faq_by_id[faq_id]["answer"] for faq_id in dict.fromkeys(decision.faq_ids))
        if not answer:
            ticket = create_ticket(
                conversation_id, "No matching FAQ found", decision.intent, decision.sentiment,
                decision.summary, decision.wants_human,
            )
            answer = ticket_response(ticket)
            message_id = save_assistant_message(conversation_id, answer)
            return {
                "conversation_id": conversation_id, "message_id": message_id, "answer": answer,
                "reply": answer, "escalated": True, "ticket_id": ticket["id"], "faq_id": None,
                "faq_ids": [], "intent": decision.intent, "sentiment": decision.sentiment,
                "wants_human": decision.wants_human, "summary": decision.summary,
            }
        with connect() as db:
            db.execute("UPDATE conversations SET outcome='solved' WHERE id=?", (conversation_id,))

    message_id = save_assistant_message(conversation_id, answer)
    faq_ids = list(dict.fromkeys(decision.faq_ids))
    return {
        "conversation_id": conversation_id, "message_id": message_id, "answer": answer,
        "reply": answer, "escalated": False, "ticket_id": None,
        "faq_id": faq_ids[0] if faq_ids else None, "faq_ids": faq_ids,
        "intent": decision.intent, "sentiment": decision.sentiment,
        "wants_human": decision.wants_human, "summary": decision.summary,
    }


@app.post("/api/feedback")
def feedback(payload: FeedbackRequest, principal: dict | None = Depends(optional_customer)) -> dict:
    user_id = customer_record(principal)["id"] if principal else None
    with connect() as db:
        conversation = db.execute(
            "SELECT id, user_id, negative_answer_count, intent, sentiment, summary FROM conversations WHERE id=?",
            (payload.conversation_id,),
        ).fetchone()
        if not conversation or conversation["user_id"] != user_id:
            raise HTTPException(status_code=404, detail="Conversation not found.")
        message = db.execute(
            "SELECT id, role FROM messages WHERE id=? AND conversation_id=?",
            (payload.message_id, payload.conversation_id),
        ).fetchone()
        if not message or message["role"] != "assistant":
            raise HTTPException(status_code=404, detail="Assistant message not found.")
        db.execute("UPDATE messages SET helpful=? WHERE id=?", (int(payload.helpful), payload.message_id))
        negatives = conversation["negative_answer_count"] + (0 if payload.helpful else 1)
        db.execute(
            "UPDATE conversations SET negative_answer_count=?, updated_at=CURRENT_TIMESTAMP WHERE id=?",
            (negatives, payload.conversation_id),
        )

    if not payload.helpful and negatives >= 2:
        ticket = create_ticket(
            payload.conversation_id,
            "Customer said two answers did not help",
            conversation["intent"],
            conversation["sentiment"],
            conversation["summary"] or transcript_summary(payload.conversation_id),
        )
        answer = ticket_response(ticket)
        save_assistant_message(payload.conversation_id, answer)
        return {"escalated": True, "ticket_id": ticket["id"], "message": answer}
    return {"escalated": False, "message": "Thanks for your feedback."}


@app.get("/api/admin/tickets", dependencies=[Depends(require_admin)])
def get_tickets(status: str | None = Query(default=None, max_length=20), priority: str | None = Query(default=None, max_length=20)) -> list[dict]:
    if status and status not in {"open", "in_progress", "resolved"}:
        raise HTTPException(status_code=422, detail="Status must be open, in_progress, or resolved.")
    if priority and priority not in {"high", "medium", "low"}:
        raise HTTPException(status_code=422, detail="Priority must be high, medium, or low.")
    sql = "SELECT * FROM tickets"
    clauses: list[str] = []
    params: list[str] = []
    if status:
        clauses.append("status=?")
        params.append(status)
    if priority:
        clauses.append("priority=?")
        params.append(priority)
    if clauses:
        sql += " WHERE " + " AND ".join(clauses)
    sql += " ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, created_at DESC"
    with connect() as db:
        rows = db.execute(sql, params).fetchall()
    return [ticket_json(row, transcript(row["conversation_id"])) for row in rows]


@app.patch("/api/admin/tickets", dependencies=[Depends(require_admin)])
@app.patch("/api/admin/tickets/{ticket_id}", dependencies=[Depends(require_admin)])
def patch_ticket(payload: TicketUpdate, ticket_id: int | None = None) -> dict:
    selected_id = ticket_id or payload.ticket_id
    if not selected_id:
        raise HTTPException(status_code=422, detail="ticket_id is required.")
    with connect() as db:
        result = db.execute("UPDATE tickets SET status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?", (payload.status, selected_id))
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="Ticket not found.")
        row = db.execute("SELECT * FROM tickets WHERE id=?", (selected_id,)).fetchone()
    return ticket_json(row, transcript(row["conversation_id"]))


@app.get("/api/admin/faqs", dependencies=[Depends(require_admin)])
def get_admin_faqs() -> list[dict]:
    with connect() as db:
        return [dict(row) for row in db.execute("SELECT * FROM faqs ORDER BY category, question").fetchall()]


@app.post("/api/admin/faqs", status_code=201, dependencies=[Depends(require_admin)])
def add_faq(payload: FAQCreate) -> dict:
    with connect() as db:
        cursor = db.execute("INSERT INTO faqs(category, question, answer) VALUES (?, ?, ?)", (payload.category, payload.question, payload.answer))
        return dict(db.execute("SELECT * FROM faqs WHERE id=?", (cursor.lastrowid,)).fetchone())


@app.put("/api/admin/faqs/{faq_id}", dependencies=[Depends(require_admin)])
def put_faq(faq_id: int, payload: FAQCreate) -> dict:
    with connect() as db:
        result = db.execute("UPDATE faqs SET category=?, question=?, answer=?, updated_at=CURRENT_TIMESTAMP WHERE id=?", (payload.category, payload.question, payload.answer, faq_id))
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="FAQ not found.")
        return dict(db.execute("SELECT * FROM faqs WHERE id=?", (faq_id,)).fetchone())


@app.delete("/api/admin/faqs/{faq_id}", status_code=204, dependencies=[Depends(require_admin)])
def delete_faq(faq_id: int) -> None:
    with connect() as db:
        result = db.execute("DELETE FROM faqs WHERE id=?", (faq_id,))
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="FAQ not found.")


@app.get("/api/admin/stats", dependencies=[Depends(require_admin)])
def stats() -> dict:
    with connect() as db:
        totals = db.execute(
            "SELECT COUNT(*) AS total_chats, SUM(CASE WHEN outcome='solved' THEN 1 ELSE 0 END) AS solved_by_bot, SUM(CASE WHEN outcome='escalated' THEN 1 ELSE 0 END) AS escalated FROM conversations"
        ).fetchone()
        intents = db.execute("SELECT intent, COUNT(*) AS count FROM conversations GROUP BY intent ORDER BY count DESC").fetchall()
        tickets = db.execute("SELECT status, COUNT(*) AS count FROM tickets GROUP BY status").fetchall()
    return {
        "total_chats": totals["total_chats"] or 0,
        "solved_by_bot": totals["solved_by_bot"] or 0,
        "escalated": totals["escalated"] or 0,
        "intents": [{"label": row["intent"], "value": row["count"]} for row in intents],
        "tickets_by_status": [dict(row) for row in tickets],
    }

import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BACKEND_DIR / ".env")
DATABASE_PATH = Path(os.getenv("DATABASE_PATH", str(BACKEND_DIR / "demomart.sqlite3")))
if not DATABASE_PATH.is_absolute():
    DATABASE_PATH = BACKEND_DIR / DATABASE_PATH


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DATABASE_PATH)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def initialize_database() -> None:
    with connect() as db:
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT NOT NULL COLLATE NOCASE UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS faqs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                category TEXT NOT NULL,
                question TEXT NOT NULL,
                answer TEXT NOT NULL,
                active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY,
                intent TEXT NOT NULL DEFAULT 'general',
                sentiment TEXT NOT NULL DEFAULT 'calm',
                summary TEXT NOT NULL DEFAULT '',
                user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                outcome TEXT NOT NULL DEFAULT 'open' CHECK(outcome IN ('open', 'solved', 'escalated')),
                negative_answer_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
                role TEXT NOT NULL CHECK(role IN ('customer', 'assistant')),
                content TEXT NOT NULL,
                helpful INTEGER CHECK(helpful IN (0, 1) OR helpful IS NULL),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS tickets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
                summary TEXT NOT NULL,
                intent TEXT NOT NULL,
                sentiment TEXT NOT NULL DEFAULT 'calm',
                priority TEXT NOT NULL CHECK(priority IN ('high', 'medium', 'low')),
                reason TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'in_progress', 'resolved')),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_faqs_category_active ON faqs(category, active);
            CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, id);
            """
        )
        _migrate_conversations(db)
        _migrate_tickets(db)
        db.execute(
            "UPDATE tickets SET sentiment=CASE sentiment WHEN 'frustrated' THEN 'frustrated' "
            "WHEN 'confused' THEN 'confused' WHEN 'concerned' THEN 'confused' ELSE 'calm' END"
        )
        db.execute(
            "UPDATE tickets SET intent=CASE intent WHEN 'payment' THEN 'payment_problem' "
            "WHEN 'account' THEN 'account_security' WHEN 'general_support' THEN 'general' "
            "WHEN 'orders' THEN 'order' WHEN 'returns' THEN 'return' WHEN 'refunds' THEN 'refund' ELSE intent END"
        )
        db.execute("CREATE INDEX IF NOT EXISTS idx_tickets_status_priority ON tickets(status, priority)")
        db.execute("CREATE INDEX IF NOT EXISTS idx_conversations_user_id ON conversations(user_id, updated_at DESC)")
        db.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_one_open_ticket_per_conversation "
            "ON tickets(conversation_id) WHERE status != 'resolved'"
        )
        db.execute("UPDATE conversations SET intent='general' WHERE intent='general_support'")
        db.execute("UPDATE conversations SET intent='payment_problem' WHERE intent='payment'")
        db.execute("UPDATE conversations SET intent='account_security' WHERE intent='account'")
        if db.execute("SELECT COUNT(*) FROM faqs").fetchone()[0] == 0:
            import json

            with (BACKEND_DIR / "faqs.json").open("r", encoding="utf-8") as file:
                items = json.load(file)
            db.executemany(
                "INSERT INTO faqs(category, question, answer) VALUES (?, ?, ?)",
                [(item["category"], item["question"], item["answer"]) for item in items],
            )


def _migrate_conversations(db: sqlite3.Connection) -> None:
    columns = {row["name"] for row in db.execute("PRAGMA table_info(conversations)")}
    if "sentiment" not in columns:
        db.execute("ALTER TABLE conversations ADD COLUMN sentiment TEXT NOT NULL DEFAULT 'calm'")
    if "summary" not in columns:
        db.execute("ALTER TABLE conversations ADD COLUMN summary TEXT NOT NULL DEFAULT ''")
    if "user_id" not in columns:
        db.execute("ALTER TABLE conversations ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE SET NULL")


def _migrate_tickets(db: sqlite3.Connection) -> None:
    definition = db.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='tickets'").fetchone()[0]
    columns = {row["name"] for row in db.execute("PRAGMA table_info(tickets)")}
    if "sentiment" in columns and "UNIQUE" not in definition and "'normal'" not in definition:
        return

    sentiment_column = "sentiment" if "sentiment" in columns else "mood" if "mood" in columns else None
    sentiment_expr = (
        f"CASE {sentiment_column} WHEN 'frustrated' THEN 'frustrated' WHEN 'confused' THEN 'confused' "
        "WHEN 'concerned' THEN 'confused' ELSE 'calm' END"
        if sentiment_column else "'calm'"
    )
    db.execute("DROP INDEX IF EXISTS idx_tickets_status_priority")
    db.execute("ALTER TABLE tickets RENAME TO tickets_before_gemini")
    db.execute(
        """CREATE TABLE tickets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            summary TEXT NOT NULL,
            intent TEXT NOT NULL,
            sentiment TEXT NOT NULL DEFAULT 'calm',
            priority TEXT NOT NULL CHECK(priority IN ('high', 'medium', 'low')),
            reason TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'in_progress', 'resolved')),
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )"""
    )
    db.execute(
        f"""INSERT INTO tickets(id, conversation_id, summary, intent, sentiment, priority, reason, status, created_at, updated_at)
            SELECT id, conversation_id, summary,
                CASE intent WHEN 'payment' THEN 'payment_problem' WHEN 'account' THEN 'account_security'
                    WHEN 'general_support' THEN 'general' WHEN 'orders' THEN 'order'
                    WHEN 'returns' THEN 'return' WHEN 'refunds' THEN 'refund' ELSE intent END,
                {sentiment_expr},
                CASE priority WHEN 'high' THEN 'high' WHEN 'low' THEN 'low' ELSE 'medium' END,
                reason, status, created_at, updated_at
            FROM tickets_before_gemini"""
    )
    db.execute("DROP TABLE tickets_before_gemini")

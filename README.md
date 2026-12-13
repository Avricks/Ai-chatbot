# DemoMart Support Assistant

DemoMart is a small customer help center with a React/Vite frontend and a FastAPI/SQLite backend. The backend seeds the FAQ table from `backend/faqs.json` the first time it starts. Gemini classifies each chat message into validated JSON using the recent transcript and FAQ records; the customer receives the exact answer text stored in the selected FAQ rows. Messages that need a person, lack a matching FAQ, concern payment or account security, or follow two negative answers create a support ticket. Gemini credentials and the model name stay in `backend/.env` and are never sent to the frontend.

## Run the backend (PowerShell)

From the project root:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The backend reads `backend/.env`. It is already created locally and ignored by Git. `backend/.env.example` shows the required variable names. Customer passwords are stored as Argon2 hashes. Admin and customer sessions use 45-minute signed bearer tokens. Keep `JWT_SECRET_KEY` random and private; set `ADMIN_PASSWORD` to your own value before sharing or deploying the project.

For a fresh setup, copy `backend/.env.example` to `backend/.env`, add the Gemini API key and admin password, and set `JWT_SECRET_KEY` to a fresh random value. Generate one with `py -c "import secrets; print(secrets.token_urlsafe(48))"`. Customers create/sign in at `/account`; only chats started while signed in appear in their account. Existing anonymous chats stay unassigned. Staff sign in at `/admin`; successful password verification returns a short-lived admin token, so the password is not sent with subsequent staff requests.

## Run the frontend (a second PowerShell window)

From the project root:

```powershell
cd frontend
npm.cmd install
npm.cmd run dev -- --host 127.0.0.1
```

Open `http://127.0.0.1:5173`. The API listens at `http://127.0.0.1:8000`. FastAPI allows browser requests only from the configured `FRONTEND_URL` in `backend/.env`.

## API routes

- `GET /api/faqs` — public FAQ list, with optional `search` and `category` query parameters.
- `POST /api/chat` — create or continue a conversation and receive a FAQ answer or escalation.
- `POST /api/feedback` — save helpful/not-helpful feedback. Two unhelpful answers create a ticket.
- `POST /api/auth/register`, `POST /api/auth/login`, and `GET /api/auth/me` — create/sign in to a customer account.
- `GET /api/customer/conversations` and `GET /api/customer/conversations/{id}` — view only that customer's chat history and ticket details.
- `POST /api/admin/auth/login` — exchange the server-side admin password for a short-lived staff token.
- `GET /api/admin/tickets` and `PATCH /api/admin/tickets` — list/filter and update ticket status.
- `GET`, `POST`, `PUT`, and `DELETE /api/admin/faqs` — manage FAQ records.
- `GET /api/admin/stats` — chat totals and intent counts.

Authenticated customer and staff requests use `Authorization: Bearer <access_token>`. Customer tokens can only access conversations linked to that account. Staff endpoints require an admin-role token. See `/docs` on the local API server for request shapes.

## Folder guide

- `frontend/src/` contains the pages, reusable view components, API client, and styles.
- `backend/app/` contains the FastAPI routes and SQLite database setup.
- `backend/faqs.json` contains the 30 starter FAQs used to seed the database.

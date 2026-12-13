import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

import jwt
from dotenv import load_dotenv
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt.exceptions import InvalidTokenError

bearer_scheme = HTTPBearer(auto_error=False)
ACCESS_TOKEN_MINUTES = 45
BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BACKEND_DIR / ".env")


def _secret_key() -> str:
    secret = os.getenv("JWT_SECRET_KEY", "")
    if len(secret) < 32 or secret == "generate-a-random-secret-at-least-32-characters":
        raise RuntimeError("JWT_SECRET_KEY must be set to a random value of at least 32 characters.")
    return secret


def create_access_token(subject: str, role: str) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {"sub": subject, "role": role, "iat": now, "exp": now + timedelta(minutes=ACCESS_TOKEN_MINUTES)},
        _secret_key(),
        algorithm="HS256",
    )


def decode_access_token(credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)) -> dict | None:
    if credentials is None:
        return None
    try:
        claims = jwt.decode(
            credentials.credentials,
            _secret_key(),
            algorithms=["HS256"],
            options={"require": ["exp", "iat", "sub", "role"]},
        )
    except (InvalidTokenError, RuntimeError):
        raise HTTPException(status_code=401, detail="Your sign-in has expired or is invalid. Please sign in again.") from None
    return claims


def require_admin(principal: dict | None = Depends(decode_access_token)) -> dict:
    if principal is None:
        raise HTTPException(status_code=401, detail="Administrator sign-in is required.")
    if principal.get("role") != "admin" or principal.get("sub") != "admin":
        raise HTTPException(status_code=403, detail="Administrator access is required.")
    return principal


def require_customer(principal: dict | None = Depends(decode_access_token)) -> dict:
    if principal is None:
        raise HTTPException(status_code=401, detail="Customer sign-in is required.")
    if principal.get("role") != "customer":
        raise HTTPException(status_code=403, detail="Customer access is required.")
    return principal


def optional_customer(principal: dict | None = Depends(decode_access_token)) -> dict | None:
    if principal is not None and principal.get("role") != "customer":
        raise HTTPException(status_code=403, detail="A customer account is required for this action.")
    return principal

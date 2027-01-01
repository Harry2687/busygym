import asyncio
import json
import logging
import secrets
from datetime import timedelta
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

from app.config import Settings, get_settings
from app.db.models import DEFAULT_EQUIPMENT, OAuthToken, User, utcnow
from app.db.session import engine, get_session
from app.hevy.crypto import encrypt_token

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["auth"])

SESSION_COOKIE_NAME = "busygym_session"
STATE_COOKIE_NAME = "busygym_oauth_state"
SESSION_MAX_AGE = 60 * 60 * 24 * 14


def _serializer(settings: Settings) -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(settings.session_secret, salt="busygym-auth")


def create_session_cookie_value(user_id: str, settings: Settings) -> str:
    return _serializer(settings).dumps({"user_id": user_id})


def read_session_user_id(request: Request, settings: Settings | None = None) -> str | None:
    cfg = settings or get_settings()
    raw = request.cookies.get(SESSION_COOKIE_NAME)
    if not raw:
        return None
    try:
        data = _serializer(cfg).loads(raw, max_age=SESSION_MAX_AGE)
        return data.get("user_id")
    except BadSignature, SignatureExpired:
        return None


def require_current_user(
    request: Request,
    session: Session = Depends(get_session),
) -> User:
    user_id = read_session_user_id(request)
    if not user_id:
        raise HTTPException(status_code=401, detail="Not authenticated")
    user = session.get(User, user_id)
    if not user:
        raise HTTPException(status_code=401, detail="Session expired")
    return user


@router.get("/login")
def oauth_login(settings: Settings = Depends(get_settings)):
    if not settings.oauth_configured:
        raise HTTPException(
            status_code=503,
            detail="Hevy OAuth credentials are not configured in .env",
        )
    state = secrets.token_urlsafe(24)
    query = urlencode(
        {
            "client_id": settings.hevy_client_id,
            "redirect_uri": settings.hevy_redirect_uri,
            "state": state,
        }
    )
    redirect = RedirectResponse(url=f"{settings.hevy_auth_base}/oauth/authorize?{query}")
    redirect.set_cookie(
        STATE_COOKIE_NAME,
        state,
        httponly=True,
        samesite="lax",
        secure=settings.is_production,
        max_age=600,
    )
    return redirect


def _upsert_oauth_user(
    payload: dict[str, Any],
    settings: Settings,
) -> tuple[str, str, bool, int, bool]:
    """Create or update User and OAuthToken in a short transaction off the event loop."""
    user_id = str(payload.get("user_id") or "")
    expires_at = utcnow() + timedelta(seconds=int(payload.get("expires_in", 3600)))
    enc_access = encrypt_token(payload["access_token"], settings)
    enc_refresh = encrypt_token(payload["refresh_token"], settings)

    def _write() -> tuple[str, str, bool, int, bool]:
        with Session(engine) as session:
            user = session.get(User, user_id)
            is_new_user = user is None
            if not user:
                user = User(
                    id=user_id,
                    username=payload.get("username") or "hevy_user",
                    profile_pic=payload.get("profile_pic"),
                    available_equipment_json=json.dumps(DEFAULT_EQUIPMENT),
                    is_demo=False,
                )
            else:
                if payload.get("username"):
                    user.username = payload["username"]
                if payload.get("profile_pic"):
                    user.profile_pic = payload["profile_pic"]
                user.updated_at = utcnow()
            session.add(user)
            session.flush()

            token = session.get(OAuthToken, user_id)
            if not token:
                token = OAuthToken(
                    user_id=user_id,
                    access_token=enc_access,
                    refresh_token=enc_refresh,
                    expires_at=expires_at,
                )
            else:
                token.access_token = enc_access
                token.refresh_token = enc_refresh
                token.expires_at = expires_at
                token.updated_at = utcnow()
            session.add(token)
            session.commit()

            total_users = 0
            if is_new_user:
                total_users = session.exec(
                    select(func.count()).select_from(User).where(col(User.is_demo).is_(False))
                ).one()
            return user.id, user.username, is_new_user, total_users, user.last_synced_at is None

    try:
        return _write()
    except IntegrityError:
        # Handle concurrent first-time callbacks for the same user by retrying as an update.
        return _write()


@router.get("/callback")
async def oauth_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    settings: Settings = Depends(get_settings),
):
    if error:
        return RedirectResponse(url=f"{settings.frontend_url}/?error={error}")
    expected_state = request.cookies.get(STATE_COOKIE_NAME)
    if (
        not code
        or not state
        or not expected_state
        or not secrets.compare_digest(state, expected_state)
    ):
        return RedirectResponse(url=f"{settings.frontend_url}/?error=invalid_state")

    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.post(
            f"{settings.hevy_auth_base}/api/token",
            data={
                "grant_type": "authorization_code",
                "code": code,
                "client_id": settings.hevy_client_id,
                "client_secret": settings.hevy_client_secret,
                "redirect_uri": settings.hevy_redirect_uri,
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )

    if resp.status_code != 200:
        return RedirectResponse(url=f"{settings.frontend_url}/?error=token_exchange_failed")

    payload = resp.json()
    user_id = str(payload.get("user_id") or "")
    if not user_id:
        return RedirectResponse(url=f"{settings.frontend_url}/?error=missing_user_id")

    user_id, username, is_new_user, total_users, needs_full_sync = await asyncio.to_thread(
        _upsert_oauth_user, payload, settings
    )

    if is_new_user:
        logger.info(
            "NEW_HEVY_USER_SIGNUP user_id=%s username=%s total_users=%d",
            user_id,
            username,
            total_users,
        )

    sync_mode = "full" if needs_full_sync else "incremental"
    redirect = RedirectResponse(url=f"{settings.frontend_url}/dashboard?sync={sync_mode}")
    redirect.delete_cookie(STATE_COOKIE_NAME)
    redirect.set_cookie(
        SESSION_COOKIE_NAME,
        create_session_cookie_value(user_id, settings),
        httponly=True,
        samesite="lax",
        secure=settings.is_production,
        max_age=SESSION_MAX_AGE,
    )
    return redirect


@router.post("/logout")
def oauth_logout(settings: Settings = Depends(get_settings)):
    resp = RedirectResponse(url=f"{settings.frontend_url}/", status_code=303)
    resp.delete_cookie(SESSION_COOKIE_NAME)
    return resp

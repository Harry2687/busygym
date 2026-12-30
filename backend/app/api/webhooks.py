from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import logging
from functools import lru_cache
from typing import TYPE_CHECKING

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlmodel import Session

from app.api.service import apply_pinned_notes_sync, restore_auto_snapshots
from app.config import Settings, get_settings
from app.db.models import User, WebhookEventLog
from app.db.session import engine, get_session
from app.hevy.sync import sync_single_workout

if TYPE_CHECKING:
    from google.cloud import tasks_v2

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/webhooks", tags=["webhooks"])

GOOGLE_OIDC_ISSUERS = {"https://accounts.google.com", "accounts.google.com"}


class WebhookTaskPayload(BaseModel):
    log_id: int
    user_id: str
    workout_id: str


@lru_cache(maxsize=1)
def _get_tasks_client() -> tasks_v2.CloudTasksClient:
    from google.cloud import tasks_v2

    return tasks_v2.CloudTasksClient()


def verify_hevy_signature(raw_body: bytes, signature_header: str | None, secret: str) -> bool:
    if not signature_header or not secret:
        return False
    expected = "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature_header.strip())


def verify_cloud_tasks_oidc_token(bearer_token: str, settings: Settings) -> dict:
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    claims = id_token.verify_oauth2_token(
        bearer_token,
        google_requests.Request(),
        audience=settings.resolved_cloud_tasks_audience,
    )
    if claims.get("iss") not in GOOGLE_OIDC_ISSUERS:
        raise ValueError("Invalid OIDC token issuer")
    expected_email = settings.cloud_tasks_service_account_email.strip().lower()
    token_email = str(claims.get("email") or "").strip().lower()
    if not token_email or token_email != expected_email or not claims.get("email_verified"):
        raise ValueError("OIDC token service account mismatch")
    return claims


def _enqueue_cloud_task_sync(
    payload: WebhookTaskPayload,
    settings: Settings,
) -> str:
    from google.cloud import tasks_v2

    client = _get_tasks_client()
    parent = client.queue_path(
        settings.gcp_project_id.strip(),
        settings.cloud_tasks_location.strip(),
        settings.cloud_tasks_queue.strip(),
    )
    task = tasks_v2.Task(
        http_request=tasks_v2.HttpRequest(
            http_method=tasks_v2.HttpMethod.POST,
            url=settings.resolved_webhook_worker_url,
            headers={"Content-Type": "application/json"},
            body=payload.model_dump_json().encode("utf-8"),
            oidc_token=tasks_v2.OidcToken(
                service_account_email=settings.cloud_tasks_service_account_email.strip(),
                audience=settings.resolved_cloud_tasks_audience,
            ),
        )
    )
    response = client.create_task(parent=parent, task=task, timeout=3.5)
    return response.name


async def enqueue_webhook_task(
    log_id: int,
    user_id: str,
    workout_id: str,
    settings: Settings,
) -> str:
    payload = WebhookTaskPayload(log_id=log_id, user_id=user_id, workout_id=workout_id)
    return await asyncio.to_thread(_enqueue_cloud_task_sync, payload, settings)


async def _process_workout_webhook(
    log_id: int,
    user_id: str,
    workout_id: str,
    *,
    raise_on_error: bool = False,
) -> None:
    with Session(engine) as session:
        log = session.get(WebhookEventLog, log_id)
        if log and log.status == "processed":
            return

        user = session.get(User, user_id)
        if not user or user.is_demo:
            if log:
                log.status = "ignored"
                log.detail = "Unknown or demo user"
                session.add(log)
                session.commit()
            return

        try:
            await sync_single_workout(session, user_id, workout_id)
            parts = ["Workout cached"]
            restored = await restore_auto_snapshots(session, user)
            if restored:
                parts.append(f"restored {len(restored)} temporary routine(s)")
            if user.auto_sync_webhook:
                result = await apply_pinned_notes_sync(session, user)
                total = result["created"] + result["updated"]
                parts.append(f"updated {total} pinned note(s)")
            if log:
                log.status = "processed"
                log.detail = "; ".join(parts)
                session.add(log)
                session.commit()
        except Exception as exc:
            logger.exception(
                "Webhook processing failed for user=%s workout=%s", user_id, workout_id
            )
            if log:
                log.status = "error"
                log.detail = str(exc)[:240]
                session.add(log)
                session.commit()
            if raise_on_error:
                raise


@router.post("/hevy")
async def receive_hevy_webhook(
    request: Request,
    background_tasks: BackgroundTasks,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
):
    raw_body = await request.body()
    signature = request.headers.get("Hevy-Signature")
    if not verify_hevy_signature(raw_body, signature, settings.hevy_client_secret):
        raise HTTPException(status_code=401, detail="Invalid Hevy-Signature")

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="Invalid JSON payload") from exc

    event_type = str(payload.get("type") or "workout.created")
    user_id = str(payload.get("userId") or payload.get("user_id") or "")
    workout_id = str(payload.get("workoutId") or payload.get("workout_id") or "")

    if user_id and workout_id:
        log = WebhookEventLog(
            user_id=user_id,
            workout_id=workout_id,
            event_type=event_type,
            status="queued",
            detail="Queued for background calibration",
        )
        session.add(log)
        session.commit()
        session.refresh(log)
        if log.id is None:
            raise RuntimeError("WebhookEventLog.id was not populated after commit")

        if settings.cloud_tasks_enabled:
            try:
                await enqueue_webhook_task(log.id, user_id, workout_id, settings)
            except Exception as exc:
                logger.exception(
                    "Failed to enqueue Cloud Task for log=%s user=%s workout=%s",
                    log.id,
                    user_id,
                    workout_id,
                )
                log.status = "error"
                log.detail = f"Enqueue failed: {str(exc)[:220]}"
                session.add(log)
                session.commit()
                raise HTTPException(
                    status_code=503, detail="Failed to enqueue webhook task"
                ) from exc
        else:
            background_tasks.add_task(_process_workout_webhook, log.id, user_id, workout_id)

    # Hevy requires exact HTTP 200 OK within 5 seconds.
    return JSONResponse({"ok": True}, status_code=200)


@router.post("/internal/process")
async def process_hevy_webhook_task(
    body: WebhookTaskPayload,
    request: Request,
    settings: Settings = Depends(get_settings),
):
    if not settings.cloud_tasks_enabled:
        raise HTTPException(status_code=503, detail="Cloud Tasks worker is not configured")

    auth_header = request.headers.get("authorization", "")
    scheme, _, token = auth_header.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise HTTPException(status_code=401, detail="Missing OIDC bearer token")

    try:
        await asyncio.to_thread(verify_cloud_tasks_oidc_token, token.strip(), settings)
    except Exception as exc:
        logger.warning("Rejected internal webhook worker request: %s", exc)
        raise HTTPException(status_code=401, detail="Invalid OIDC token") from exc

    await _process_workout_webhook(
        body.log_id,
        body.user_id,
        body.workout_id,
        raise_on_error=True,
    )
    return JSONResponse({"ok": True}, status_code=200)

import hashlib
import hmac
import json
import logging

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from sqlmodel import Session

from app.api.service import apply_pinned_notes_sync, restore_auto_snapshots
from app.config import Settings, get_settings
from app.db.models import User, WebhookEventLog
from app.db.session import engine, get_session
from app.hevy.sync import sync_single_workout

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/webhooks", tags=["webhooks"])


def verify_hevy_signature(raw_body: bytes, signature_header: str | None, secret: str) -> bool:
    if not signature_header or not secret:
        return False
    expected = "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature_header.strip())


async def _process_workout_webhook(log_id: int, user_id: str, workout_id: str) -> None:
    with Session(engine) as session:
        log = session.get(WebhookEventLog, log_id)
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
        background_tasks.add_task(_process_workout_webhook, log.id, user_id, workout_id)

    # Hevy requires exact HTTP 200 OK within 5 seconds.
    return JSONResponse({"ok": True}, status_code=200)

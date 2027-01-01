import asyncio
import json

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlmodel import Session, col, select

from app.api.demo import reset_demo_user, seed_demo_user
from app.api.service import (
    apply_pinned_notes_sync,
    apply_temporary_swap,
    clean_all_busygym_notes,
    compute_dashboard_state,
    get_user_equipment,
    get_user_gym_profile,
    list_lookup_catalog,
    lookup_exercise_swaps,
    preview_equipment_fork,
    push_forked_routine,
    restore_temporary_swap,
    serialize_gym_profile,
)
from app.config import Settings, get_settings
from app.db.models import (
    CachedPinnedNote,
    CachedWorkout,
    ExerciseTemplateRecord,
    OAuthToken,
    RoutineSnapshot,
    SwapOverride,
    User,
    UserRoutine,
    WebhookEventLog,
    utcnow,
)
from app.db.session import engine, get_session
from app.hevy.client import HevyAPIError
from app.hevy.oauth import (
    SESSION_COOKIE_NAME,
    SESSION_MAX_AGE,
    create_session_cookie_value,
    read_session_user_id,
    require_current_user,
)
from app.hevy.sync import sync_user_account

router = APIRouter(prefix="/api", tags=["api"])


class OverrideRequest(BaseModel):
    primary_template_id: str
    backup_template_id: str
    action: str = Field(description="pin | exclude | custom_weight | reset_primary")
    custom_weight_kg: float | None = None
    custom_rep_range: str | None = None


class SyncNotesRequest(BaseModel):
    template_ids: list[str] | None = None


class ForkRequest(BaseModel):
    routine_id: str
    unavailable_equipment: list[str] = Field(default_factory=list)
    custom_title: str | None = None
    auto_restore_on_workout: bool = True
    swapped_template_ids: list[str] = Field(default_factory=list)
    kept_template_ids: list[str] = Field(default_factory=list)
    backup_selections: dict[str, str] = Field(default_factory=dict)


class RestoreRequest(BaseModel):
    routine_id: str


class GymProfileUpdate(BaseModel):
    max_dumbbell_kg: float | None = Field(default=None, gt=0, le=200)
    dumbbell_step: float | None = Field(default=None, gt=0, le=25)
    barbell_step: float | None = Field(default=None, gt=0, le=25)
    machine_step: float | None = Field(default=None, gt=0, le=25)
    step_unit: str | None = None


class SettingsUpdateRequest(BaseModel):
    weight_unit: str | None = None
    available_equipment: list[str] | None = None
    max_swaps_per_exercise: int | None = Field(default=None, ge=1, le=3)
    auto_sync_webhook: bool | None = None
    gym_profile: GymProfileUpdate | None = None


class DeleteAccountRequest(BaseModel):
    clean_hevy_notes: bool = True


@router.get("/health")
def health(settings: Settings = Depends(get_settings)):
    return {"status": "ok", "version": settings.app_version}


def _serialize_me(user: User | None, settings: Settings) -> dict:
    if not user:
        return {
            "authenticated": False,
            "oauth_configured": settings.oauth_configured,
            "user": None,
        }
    return {
        "authenticated": True,
        "oauth_configured": settings.oauth_configured,
        "user": {
            "id": user.id,
            "username": user.username,
            "profile_pic": user.profile_pic,
            "weight_unit": user.weight_unit,
            "is_pro": user.is_pro,
            "auto_sync_webhook": user.auto_sync_webhook,
            "available_equipment": get_user_equipment(user),
            "gym_profile": serialize_gym_profile(get_user_gym_profile(user)),
            "max_swaps_per_exercise": user.max_swaps_per_exercise,
            "last_synced_at": user.last_synced_at.isoformat() if user.last_synced_at else None,
            "is_demo": user.is_demo,
        },
    }


@router.get("/me")
def get_me(
    request: Request,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
):
    user_id = read_session_user_id(request, settings)
    user = session.get(User, user_id) if user_id else None
    return _serialize_me(user, settings)


@router.get("/bootstrap")
def get_bootstrap(
    request: Request,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
):
    user_id = read_session_user_id(request, settings)
    user = session.get(User, user_id) if user_id else None
    me = _serialize_me(user, settings)
    dashboard = compute_dashboard_state(session, user) if user else None
    return {**me, "dashboard": dashboard}


@router.post("/demo/enter")
def enter_demo_mode(
    response: Response,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
):
    user = seed_demo_user(session)
    response.set_cookie(
        SESSION_COOKIE_NAME,
        create_session_cookie_value(user.id, settings),
        httponly=True,
        samesite="lax",
        secure=settings.is_production,
        max_age=SESSION_MAX_AGE,
    )
    return {"ok": True, "user_id": user.id}


@router.post("/demo/reset")
def reset_demo(
    user: User = Depends(require_current_user),
    session: Session = Depends(get_session),
):
    if not user.is_demo:
        raise HTTPException(status_code=400, detail="Only available in Demo Mode")
    reset_demo_user(session, user.id)
    return {"ok": True}


def _prepare_sync_user(user_id: str) -> bool | None:
    """Validate user and update demo timestamp in a short session off the event loop."""
    with Session(engine) as session:
        user = session.get(User, user_id)
        if not user:
            return None
        if user.is_demo:
            user.last_synced_at = utcnow()
            session.add(user)
            session.commit()
            return True
        return False


@router.post("/sync")
async def trigger_sync(
    request: Request,
    full: bool = False,
):
    user_id = read_session_user_id(request)
    if not user_id:
        raise HTTPException(status_code=401, detail="Not authenticated")
    is_demo = await asyncio.to_thread(_prepare_sync_user, user_id)
    if is_demo is None:
        raise HTTPException(status_code=401, detail="Session expired")
    if is_demo:
        return {"ok": True, "demo": True, "counts": {"templates": 43, "routines": 3, "workouts": 6}}
    try:
        counts = await sync_user_account(None, user_id, full=full)
    except HevyAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"ok": True, "demo": False, "counts": counts}


@router.get("/dashboard")
def get_dashboard(
    user: User = Depends(require_current_user),
    session: Session = Depends(get_session),
):
    return compute_dashboard_state(session, user)


@router.get("/swaps/catalog")
def get_swap_catalog(
    user: User = Depends(require_current_user),
    session: Session = Depends(get_session),
):
    return {"items": list_lookup_catalog(session, user)}


@router.get("/swaps/lookup")
def get_swap_lookup(
    template_id: str,
    reps: int = 8,
    exclude_equipment: str = "",
    user: User = Depends(require_current_user),
    session: Session = Depends(get_session),
):
    excluded = [e.strip() for e in exclude_equipment.split(",") if e.strip()]
    try:
        return lookup_exercise_swaps(
            session,
            user,
            template_id=template_id,
            target_reps=reps,
            exclude_equipment=excluded,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/swaps/override")
def update_swap_override(
    body: OverrideRequest,
    user: User = Depends(require_current_user),
    session: Session = Depends(get_session),
):
    if body.action == "reset_primary":
        rows = session.exec(
            select(SwapOverride).where(
                SwapOverride.user_id == user.id,
                SwapOverride.primary_template_id == body.primary_template_id,
            )
        ).all()
        for r in rows:
            session.delete(r)
        session.commit()
        return {"ok": True}

    existing = session.exec(
        select(SwapOverride).where(
            SwapOverride.user_id == user.id,
            SwapOverride.primary_template_id == body.primary_template_id,
            SwapOverride.backup_template_id == body.backup_template_id,
        )
    ).first()

    if body.action == "exclude":
        rec = existing or SwapOverride(
            user_id=user.id,
            primary_template_id=body.primary_template_id,
            backup_template_id=body.backup_template_id,
        )
        rec.is_excluded = True
        rec.updated_at = utcnow()
        session.add(rec)
    elif body.action == "pin":
        rec = existing or SwapOverride(
            user_id=user.id,
            primary_template_id=body.primary_template_id,
            backup_template_id=body.backup_template_id,
        )
        rec.is_excluded = False
        rec.priority = 1
        rec.updated_at = utcnow()
        session.add(rec)
    elif body.action == "custom_weight":
        rec = existing or SwapOverride(
            user_id=user.id,
            primary_template_id=body.primary_template_id,
            backup_template_id=body.backup_template_id,
        )
        rec.is_excluded = False
        rec.custom_weight_kg = body.custom_weight_kg
        if body.custom_rep_range is not None:
            rec.custom_rep_range = body.custom_rep_range.strip() or None
        rec.updated_at = utcnow()
        session.add(rec)
    else:
        raise HTTPException(status_code=400, detail="Unsupported override action")

    session.commit()
    return {"ok": True}


@router.post("/notes/sync")
async def sync_notes_to_hevy(
    body: SyncNotesRequest,
    user: User = Depends(require_current_user),
    session: Session = Depends(get_session),
):
    return await apply_pinned_notes_sync(session, user, template_ids=body.template_ids)


@router.post("/notes/clean")
async def clean_notes(
    user: User = Depends(require_current_user),
    session: Session = Depends(get_session),
):
    return await clean_all_busygym_notes(session, user)


@router.post("/fork/preview")
def fork_preview(
    body: ForkRequest,
    user: User = Depends(require_current_user),
    session: Session = Depends(get_session),
):
    try:
        return preview_equipment_fork(
            session,
            user,
            routine_id=body.routine_id,
            unavailable_equipment=body.unavailable_equipment,
            custom_title=body.custom_title,
            swapped_template_ids=body.swapped_template_ids,
            kept_template_ids=body.kept_template_ids,
            backup_selections=body.backup_selections,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/fork/push")
async def fork_push(
    body: ForkRequest,
    user: User = Depends(require_current_user),
    session: Session = Depends(get_session),
):
    try:
        return await push_forked_routine(
            session,
            user,
            routine_id=body.routine_id,
            unavailable_equipment=body.unavailable_equipment,
            custom_title=body.custom_title,
            swapped_template_ids=body.swapped_template_ids,
            kept_template_ids=body.kept_template_ids,
            backup_selections=body.backup_selections,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post("/fork/apply-temp")
async def fork_apply_temp(
    body: ForkRequest,
    user: User = Depends(require_current_user),
    session: Session = Depends(get_session),
):
    try:
        return await apply_temporary_swap(
            session,
            user,
            routine_id=body.routine_id,
            unavailable_equipment=body.unavailable_equipment,
            custom_title=body.custom_title,
            auto_restore_on_workout=body.auto_restore_on_workout,
            swapped_template_ids=body.swapped_template_ids,
            kept_template_ids=body.kept_template_ids,
            backup_selections=body.backup_selections,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/fork/restore")
async def fork_restore(
    body: RestoreRequest,
    user: User = Depends(require_current_user),
    session: Session = Depends(get_session),
):
    try:
        return await restore_temporary_swap(
            session,
            user,
            routine_id=body.routine_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.patch("/settings")
def update_settings(
    body: SettingsUpdateRequest,
    user: User = Depends(require_current_user),
    session: Session = Depends(get_session),
):
    if body.weight_unit in {"kg", "lbs"}:
        user.weight_unit = body.weight_unit
        user.weight_unit_locked = True
    if body.available_equipment is not None:
        user.available_equipment_json = json.dumps(body.available_equipment)
    if body.max_swaps_per_exercise is not None:
        user.max_swaps_per_exercise = body.max_swaps_per_exercise
    if body.auto_sync_webhook is not None:
        user.auto_sync_webhook = body.auto_sync_webhook
    if body.gym_profile is not None:
        step_unit = body.gym_profile.step_unit or user.weight_unit
        if step_unit not in {"kg", "lbs"}:
            step_unit = user.weight_unit
        user.gym_profile_json = json.dumps(
            {
                "max_dumbbell_kg": body.gym_profile.max_dumbbell_kg,
                "dumbbell_step": body.gym_profile.dumbbell_step,
                "barbell_step": body.gym_profile.barbell_step,
                "machine_step": body.gym_profile.machine_step,
                "step_unit": step_unit,
            }
        )
    user.updated_at = utcnow()
    session.add(user)
    session.commit()
    return {"ok": True}


@router.get("/webhooks/logs")
def list_webhook_logs(
    user: User = Depends(require_current_user),
    session: Session = Depends(get_session),
):
    rows = session.exec(
        select(WebhookEventLog)
        .where(WebhookEventLog.user_id == user.id)
        .order_by(col(WebhookEventLog.received_at).desc())
        .limit(15)
    ).all()
    return {
        "logs": [
            {
                "id": r.id,
                "workout_id": r.workout_id,
                "event_type": r.event_type,
                "status": r.status,
                "detail": r.detail,
                "received_at": r.received_at.isoformat(),
            }
            for r in rows
        ]
    }


@router.delete("/account")
async def delete_account(
    body: DeleteAccountRequest,
    response: Response,
    user: User = Depends(require_current_user),
    session: Session = Depends(get_session),
):
    cleaned = None
    if body.clean_hevy_notes:
        cleaned = await clean_all_busygym_notes(session, user)

    active_snaps = session.exec(
        select(RoutineSnapshot).where(RoutineSnapshot.user_id == user.id)
    ).all()
    for snap in active_snaps:
        try:
            await restore_temporary_swap(session, user, routine_id=snap.routine_id)
        except Exception:
            session.delete(snap)

    for model in (
        RoutineSnapshot,
        WebhookEventLog,
        SwapOverride,
        CachedPinnedNote,
        CachedWorkout,
        UserRoutine,
        ExerciseTemplateRecord,
        OAuthToken,
    ):
        rows = session.exec(select(model).where(model.user_id == user.id)).all()
        for r in rows:
            session.delete(r)

    session.delete(user)
    session.commit()
    response.delete_cookie(SESSION_COOKIE_NAME)
    return {"ok": True, "cleaned_notes": cleaned}

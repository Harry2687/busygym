import json
import logging
from datetime import UTC, datetime
from typing import Any

from sqlmodel import Session, select

from app.db.models import (
    CachedPinnedNote,
    CachedWorkout,
    ExerciseTemplateRecord,
    User,
    UserRoutine,
    utcnow,
)
from app.hevy.client import HevyClient

logger = logging.getLogger(__name__)


def _parse_dt(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=UTC)
    except ValueError:
        return None


def _extract_note_content(raw: dict[str, Any]) -> str:
    return str(raw.get("content") or raw.get("note") or raw.get("text") or "")


def _extract_note_id(raw: dict[str, Any]) -> str:
    return str(raw.get("id") or raw.get("note_id") or "")


def _extract_weight_unit(user_info: dict[str, Any]) -> str:
    unit = str(
        user_info.get("weight_unit")
        or user_info.get("units", {}).get("weight", "")
        or user_info.get("unit_system", "")
        or "kg"
    ).lower()
    return "lbs" if "lb" in unit or "imperial" in unit else "kg"


def _extract_is_pro(user_info: dict[str, Any]) -> bool:
    for key in ("is_pro", "pro", "has_pro", "isPro"):
        if key in user_info:
            return bool(user_info[key])
    status = str(user_info.get("subscription") or user_info.get("plan") or "").lower()
    return "pro" in status


async def sync_user_account(
    session: Session, user_id: str, *, full: bool = False
) -> dict[str, int]:
    """Sync profile, exercise templates, routines, pinned notes, and workouts from Hevy."""
    user = session.get(User, user_id)
    if not user or user.is_demo:
        return {"templates": 0, "routines": 0, "workouts": 0, "pinned_notes": 0}

    client = HevyClient(session, user_id)

    try:
        user_info = await client.get_user_info()
        if user_info:
            if not user.weight_unit_locked:
                user.weight_unit = _extract_weight_unit(user_info)
            user.is_pro = _extract_is_pro(user_info)
            if user_info.get("name") and user.username == "hevy_user":
                user.username = str(user_info["name"])
    except Exception as exc:
        logger.warning("Failed to fetch /v1/user/info for %s: %s", user_id, exc)

    templates_raw = await client.list_exercise_templates()
    existing_templates = {
        rec.template_id: rec
        for rec in session.exec(
            select(ExerciseTemplateRecord).where(ExerciseTemplateRecord.user_id == user_id)
        ).all()
    }
    for item in templates_raw:
        tid = str(item.get("id") or item.get("exercise_template_id") or "")
        if not tid:
            continue
        rec = existing_templates.get(tid) or ExerciseTemplateRecord(
            user_id=user_id, template_id=tid, title=""
        )
        rec.title = str(item.get("title") or "Unknown Exercise")
        rec.exercise_type = str(item.get("type") or "weight_reps")
        rec.primary_muscle_group = str(item.get("primary_muscle_group") or "other").lower()
        rec.secondary_muscle_groups_json = json.dumps(
            [str(m).lower() for m in (item.get("secondary_muscle_groups") or [])]
        )
        rec.equipment = str(item.get("equipment") or "other").lower()
        rec.is_custom = bool(item.get("is_custom", False))
        session.add(rec)

    routines_raw = await client.list_routines()
    seen_routine_ids: set[str] = set()
    existing_routines = {
        r.routine_id: r
        for r in session.exec(select(UserRoutine).where(UserRoutine.user_id == user_id)).all()
    }
    for item in routines_raw:
        rid = str(item.get("id") or "")
        if not rid:
            continue
        seen_routine_ids.add(rid)
        rec = existing_routines.get(rid) or UserRoutine(user_id=user_id, routine_id=rid, title="")
        rec.folder_id = item.get("folder_id")
        rec.title = str(item.get("title") or "Untitled Routine")
        rec.notes = str(item.get("notes") or "")
        rec.exercises_json = json.dumps(item.get("exercises") or [])
        rec.updated_at = utcnow()
        session.add(rec)
    for rid, rec in existing_routines.items():
        if rid not in seen_routine_ids:
            session.delete(rec)

    pinned_raw = await client.list_pinned_notes()
    seen_note_ids: set[str] = set()
    existing_notes = {
        n.note_id: n
        for n in session.exec(
            select(CachedPinnedNote).where(CachedPinnedNote.user_id == user_id)
        ).all()
    }
    for item in pinned_raw:
        nid = _extract_note_id(item)
        tid = str(item.get("exercise_template_id") or "")
        if not nid or not tid:
            continue
        seen_note_ids.add(nid)
        rec = existing_notes.get(nid) or CachedPinnedNote(
            user_id=user_id,
            note_id=nid,
            exercise_template_id=tid,
        )
        rec.exercise_template_id = tid
        rec.content = _extract_note_content(item)
        rec.updated_at = utcnow()
        session.add(rec)
    for nid, rec in existing_notes.items():
        if nid not in seen_note_ids:
            session.delete(rec)

    workouts_synced = 0
    existing_workouts = {
        w.workout_id: w
        for w in session.exec(select(CachedWorkout).where(CachedWorkout.user_id == user_id)).all()
    }
    sync_started_iso = utcnow().isoformat().replace("+00:00", "Z")

    if full or not user.last_events_since or not existing_workouts:
        workouts_raw = await client.list_workouts(max_pages=25)
        for item in workouts_raw:
            wid = str(item.get("id") or "")
            if not wid:
                continue
            rec = existing_workouts.get(wid) or CachedWorkout(user_id=user_id, workout_id=wid)
            rec.title = str(item.get("title") or "")
            rec.start_time = _parse_dt(item.get("start_time"))
            rec.end_time = _parse_dt(item.get("end_time"))
            rec.exercises_json = json.dumps(item.get("exercises") or [])
            rec.updated_at = utcnow()
            session.add(rec)
            workouts_synced += 1
    else:
        events = await client.list_workout_events(since=user.last_events_since)
        for ev in events:
            ev_type = str(ev.get("type") or "")
            if ev_type == "deleted":
                wid = str(ev.get("id") or ev.get("workout_id") or "")
                if wid in existing_workouts:
                    session.delete(existing_workouts[wid])
            elif ev_type == "updated" and isinstance(ev.get("workout"), dict):
                w = ev["workout"]
                wid = str(w.get("id") or "")
                if not wid:
                    continue
                rec = existing_workouts.get(wid) or CachedWorkout(user_id=user_id, workout_id=wid)
                rec.title = str(w.get("title") or "")
                rec.start_time = _parse_dt(w.get("start_time"))
                rec.end_time = _parse_dt(w.get("end_time"))
                rec.exercises_json = json.dumps(w.get("exercises") or [])
                rec.updated_at = utcnow()
                session.add(rec)
                workouts_synced += 1

    user.last_synced_at = utcnow()
    user.last_events_since = sync_started_iso
    user.updated_at = utcnow()
    session.add(user)
    session.commit()

    return {
        "templates": len(templates_raw),
        "routines": len(routines_raw),
        "workouts": workouts_synced,
        "pinned_notes": len(pinned_raw),
    }


async def sync_single_workout(session: Session, user_id: str, workout_id: str) -> bool:
    """Fetch and cache a single workout after a workout.created webhook."""
    client = HevyClient(session, user_id)
    w = await client.get_workout(workout_id)
    wid = str(w.get("id") or workout_id)
    if not w:
        return False

    existing = session.exec(
        select(CachedWorkout).where(
            CachedWorkout.user_id == user_id,
            CachedWorkout.workout_id == wid,
        )
    ).first()
    rec = existing or CachedWorkout(user_id=user_id, workout_id=wid)
    rec.title = str(w.get("title") or "")
    rec.start_time = _parse_dt(w.get("start_time"))
    rec.end_time = _parse_dt(w.get("end_time"))
    rec.exercises_json = json.dumps(w.get("exercises") or [])
    rec.updated_at = utcnow()
    session.add(rec)
    session.commit()
    return True

import asyncio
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
from app.db.session import engine
from app.hevy.client import HevyClient

logger = logging.getLogger(__name__)

_sync_locks: dict[str, asyncio.Lock] = {}


def _get_sync_lock(user_id: str) -> asyncio.Lock:
    if user_id not in _sync_locks:
        _sync_locks[user_id] = asyncio.Lock()
    return _sync_locks[user_id]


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


def _read_sync_context(
    session: Session | None, user_id: str, *, full: bool
) -> tuple[bool, bool, str | None]:
    """Read sync preconditions without holding a transaction open across network I/O."""

    def _query(target: Session) -> tuple[bool, bool, str | None]:
        user = target.get(User, user_id)
        if not user or user.is_demo:
            return False, False, None
        has_workouts = (
            target.exec(
                select(CachedWorkout.id).where(CachedWorkout.user_id == user_id).limit(1)
            ).first()
            is not None
        )
        should_full = full or not user.last_events_since or not has_workouts
        return True, should_full, user.last_events_since

    if session is not None:
        result = _query(session)
        # Release any implicit read transaction before awaiting external HTTP calls.
        if not session.dirty and not session.new and not session.deleted:
            session.rollback()
        return result

    with Session(engine) as short_session:
        return _query(short_session)


def _apply_sync_results(
    session: Session | None,
    user_id: str,
    *,
    user_info: dict[str, Any] | None,
    templates_raw: list[dict[str, Any]],
    routines_raw: list[dict[str, Any]],
    pinned_raw: list[dict[str, Any]],
    workouts_raw: list[dict[str, Any]] | None,
    events_raw: list[dict[str, Any]] | None,
    sync_started_iso: str,
) -> dict[str, int]:
    """Commit all fetched Hevy entities in one short atomic transaction."""

    def _write(target: Session) -> dict[str, int]:
        user = target.get(User, user_id)
        if not user or user.is_demo:
            return {"templates": 0, "routines": 0, "workouts": 0, "pinned_notes": 0}

        if user_info:
            if not user.weight_unit_locked:
                user.weight_unit = _extract_weight_unit(user_info)
            user.is_pro = _extract_is_pro(user_info)
            if user_info.get("name") and user.username == "hevy_user":
                user.username = str(user_info["name"])

        existing_templates = {
            rec.template_id: rec
            for rec in target.exec(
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
            target.add(rec)

        seen_routine_ids: set[str] = set()
        existing_routines = {
            r.routine_id: r
            for r in target.exec(select(UserRoutine).where(UserRoutine.user_id == user_id)).all()
        }
        for item in routines_raw:
            rid = str(item.get("id") or "")
            if not rid:
                continue
            seen_routine_ids.add(rid)
            rec = existing_routines.get(rid) or UserRoutine(
                user_id=user_id, routine_id=rid, title=""
            )
            rec.folder_id = item.get("folder_id")
            rec.title = str(item.get("title") or "Untitled Routine")
            rec.notes = str(item.get("notes") or "")
            rec.exercises_json = json.dumps(item.get("exercises") or [])
            rec.updated_at = utcnow()
            target.add(rec)
        for rid, rec in existing_routines.items():
            if rid not in seen_routine_ids:
                target.delete(rec)

        seen_note_ids: set[str] = set()
        existing_notes = {
            n.note_id: n
            for n in target.exec(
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
            target.add(rec)
        for nid, rec in existing_notes.items():
            if nid not in seen_note_ids:
                target.delete(rec)

        workouts_synced = 0
        existing_workouts = {
            w.workout_id: w
            for w in target.exec(
                select(CachedWorkout).where(CachedWorkout.user_id == user_id)
            ).all()
        }
        if workouts_raw is not None:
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
                target.add(rec)
                workouts_synced += 1
        elif events_raw is not None:
            for ev in events_raw:
                ev_type = str(ev.get("type") or "")
                if ev_type == "deleted":
                    wid = str(ev.get("id") or ev.get("workout_id") or "")
                    if wid in existing_workouts:
                        target.delete(existing_workouts[wid])
                elif ev_type == "updated" and isinstance(ev.get("workout"), dict):
                    w = ev["workout"]
                    wid = str(w.get("id") or "")
                    if not wid:
                        continue
                    rec = existing_workouts.get(wid) or CachedWorkout(
                        user_id=user_id, workout_id=wid
                    )
                    rec.title = str(w.get("title") or "")
                    rec.start_time = _parse_dt(w.get("start_time"))
                    rec.end_time = _parse_dt(w.get("end_time"))
                    rec.exercises_json = json.dumps(w.get("exercises") or [])
                    rec.updated_at = utcnow()
                    target.add(rec)
                    workouts_synced += 1

        user.last_synced_at = utcnow()
        user.last_events_since = sync_started_iso
        user.updated_at = utcnow()
        target.add(user)
        target.commit()

        return {
            "templates": len(templates_raw),
            "routines": len(routines_raw),
            "workouts": workouts_synced,
            "pinned_notes": len(pinned_raw),
        }

    if session is not None:
        return _write(session)
    with Session(engine) as short_session:
        return _write(short_session)


async def sync_user_account(
    session: Session | None, user_id: str, *, full: bool = False
) -> dict[str, int]:
    """Sync profile, templates, routines, pinned notes, and workouts without holding DB locks."""
    lock = _get_sync_lock(user_id)
    async with lock:
        if session is not None:
            should_sync, should_full, last_events_since = _read_sync_context(
                session, user_id, full=full
            )
        else:
            should_sync, should_full, last_events_since = await asyncio.to_thread(
                _read_sync_context, None, user_id, full=full
            )

        if not should_sync:
            return {"templates": 0, "routines": 0, "workouts": 0, "pinned_notes": 0}

        sync_started_iso = utcnow().isoformat().replace("+00:00", "Z")
        user_info: dict[str, Any] | None = None
        workouts_raw: list[dict[str, Any]] | None = None
        events_raw: list[dict[str, Any]] | None = None

        async with HevyClient(session, user_id) as client:
            try:
                user_info = await client.get_user_info()
            except Exception as exc:
                logger.warning("Failed to fetch /v1/user/info for %s: %s", user_id, exc)

            templates_raw = await client.list_exercise_templates()
            routines_raw = await client.list_routines()
            pinned_raw = await client.list_pinned_notes()

            if should_full:
                workouts_raw = await client.list_workouts(max_pages=25)
            else:
                events_raw = await client.list_workout_events(since=last_events_since or "")

        if session is not None:
            return _apply_sync_results(
                session,
                user_id,
                user_info=user_info,
                templates_raw=templates_raw,
                routines_raw=routines_raw,
                pinned_raw=pinned_raw,
                workouts_raw=workouts_raw,
                events_raw=events_raw,
                sync_started_iso=sync_started_iso,
            )

        return await asyncio.to_thread(
            _apply_sync_results,
            None,
            user_id,
            user_info=user_info,
            templates_raw=templates_raw,
            routines_raw=routines_raw,
            pinned_raw=pinned_raw,
            workouts_raw=workouts_raw,
            events_raw=events_raw,
            sync_started_iso=sync_started_iso,
        )


def _upsert_single_workout(
    session: Session | None, user_id: str, w: dict[str, Any], wid: str
) -> bool:
    def _write(target: Session) -> bool:
        existing = target.exec(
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
        target.add(rec)
        target.commit()
        return True

    if session is not None:
        return _write(session)
    with Session(engine) as short_session:
        return _write(short_session)


async def sync_single_workout(session: Session | None, user_id: str, workout_id: str) -> bool:
    """Fetch and cache a single workout after a workout.created webhook."""
    async with HevyClient(session, user_id) as client:
        w = await client.get_workout(workout_id)
    wid = str(w.get("id") or workout_id)
    if not w:
        return False

    if session is not None:
        return _upsert_single_workout(session, user_id, w, wid)
    return await asyncio.to_thread(_upsert_single_workout, None, user_id, w, wid)

import json
import uuid
from dataclasses import asdict
from typing import Any

from sqlmodel import Session, select

from app.db.models import (
    DEFAULT_EQUIPMENT,
    CachedPinnedNote,
    CachedWorkout,
    ExerciseTemplateRecord,
    SwapOverride,
    User,
    UserRoutine,
    utcnow,
)
from app.engine.calibration import (
    CalibratedSwap,
    ExercisePerformance,
    build_performance_map,
    calibrate_swap,
    extract_routine_rep_target,
)
from app.engine.forker import OUTAGE_PRESETS, build_forked_routine
from app.engine.notes import (
    NoteDiff,
    build_note_diff,
    format_swap_block,
    merge_pinned_note,
    strip_busygym_block,
)
from app.engine.taxonomy import ExerciseInfo, normalize_equipment, rank_backup_candidates
from app.hevy.client import HevyClient

BACKUP_FOLDER_TITLE = "BusyGym Backups"


def get_user_equipment(user: User) -> list[str]:
    try:
        items = json.loads(user.available_equipment_json or "[]")
        if isinstance(items, list) and items:
            return [normalize_equipment(str(x)) for x in items]
    except json.JSONDecodeError:
        pass
    return list(DEFAULT_EQUIPMENT)


def load_user_catalog(session: Session, user_id: str) -> list[ExerciseInfo]:
    rows = session.exec(
        select(ExerciseTemplateRecord).where(ExerciseTemplateRecord.user_id == user_id)
    ).all()
    return [
        ExerciseInfo(
            template_id=r.template_id,
            title=r.title,
            exercise_type=r.exercise_type,
            primary_muscle=r.primary_muscle_group,
            secondary_muscles=tuple(json.loads(r.secondary_muscle_groups_json or "[]")),
            equipment=normalize_equipment(r.equipment),
            is_custom=r.is_custom,
        )
        for r in rows
    ]


def load_user_performance(session: Session, user_id: str) -> dict[str, ExercisePerformance]:
    workouts = session.exec(select(CachedWorkout).where(CachedWorkout.user_id == user_id)).all()
    payload = [
        {
            "workout_id": w.workout_id,
            "start_time": w.start_time,
            "exercises": w.exercises_json,
        }
        for w in workouts
    ]
    return build_performance_map(payload)


def load_overrides_map(session: Session, user_id: str) -> dict[str, dict[str, Any]]:
    rows = session.exec(select(SwapOverride).where(SwapOverride.user_id == user_id)).all()
    by_primary: dict[str, dict[str, Any]] = {}
    for ov in sorted(rows, key=lambda r: (r.priority, r.id or 0)):
        bucket = by_primary.setdefault(
            ov.primary_template_id,
            {"pinned_ids": [], "excluded_ids": [], "custom_by_backup": {}},
        )
        if ov.is_excluded:
            bucket["excluded_ids"].append(ov.backup_template_id)
        else:
            bucket["pinned_ids"].append(ov.backup_template_id)
            bucket["custom_by_backup"][ov.backup_template_id] = {
                "custom_weight_kg": ov.custom_weight_kg,
                "custom_rep_range": ov.custom_rep_range,
            }
    return by_primary


def serialize_swap(swap: CalibratedSwap) -> dict[str, Any]:
    return {
        "backup_template_id": swap.backup.template_id,
        "backup_title": swap.backup.title,
        "backup_equipment": swap.backup.equipment,
        "backup_pattern": swap.backup.pattern,
        "tier": swap.tier,
        "recommended_weight_kg": swap.recommended_weight_kg,
        "display_weight": swap.display_weight,
        "unit": swap.unit,
        "per_hand": swap.per_hand,
        "rep_range_label": swap.rep_range_label,
        "confidence_label": swap.confidence_label,
        "explanation": swap.explanation,
        "score": round(swap.score, 1),
        "reasons": list(swap.reasons),
        "is_pinned": swap.is_pinned,
    }


def compute_dashboard_state(session: Session, user: User) -> dict[str, Any]:
    """Compute routine swap plans, alternative candidates, and pinned-note diffs."""
    catalog = load_user_catalog(session, user.id)
    catalog_by_id = {c.template_id: c for c in catalog}
    perf_map = load_user_performance(session, user.id)
    overrides_map = load_overrides_map(session, user.id)
    available_eq = set(get_user_equipment(user))
    logged_ids = set(perf_map.keys())

    notes_rows = session.exec(
        select(CachedPinnedNote).where(CachedPinnedNote.user_id == user.id)
    ).all()
    notes_by_template: dict[str, CachedPinnedNote] = {}
    for n in notes_rows:
        # Prefer the note that already contains a BusyGym block if multiple exist for one exercise.
        existing = notes_by_template.get(n.exercise_template_id)
        if not existing or "--- BusyGym Swaps ---" in n.content:
            notes_by_template[n.exercise_template_id] = n

    routines_rows = session.exec(select(UserRoutine).where(UserRoutine.user_id == user.id)).all()

    routines_out: list[dict[str, Any]] = []
    diffs_by_template: dict[str, NoteDiff] = {}

    for r in routines_rows:
        exercises_raw = json.loads(r.exercises_json or "[]")
        routine_exercises_out: list[dict[str, Any]] = []

        for ex in exercises_raw:
            tid = str(ex.get("exercise_template_id") or "")
            info = catalog_by_id.get(tid)
            if not info:
                info = ExerciseInfo(
                    template_id=tid,
                    title=str(ex.get("title") or "Unknown Exercise"),
                    exercise_type="weight_reps",
                    primary_muscle="other",
                    secondary_muscles=(),
                    equipment="other",
                )
            lo, hi, rep_label = extract_routine_rep_target(ex)
            ov = overrides_map.get(tid, {})
            ranked = rank_backup_candidates(
                info,
                catalog,
                available_equipment=available_eq,
                logged_template_ids=logged_ids,
                excluded_ids=set(ov.get("excluded_ids") or []),
                pinned_ids=list(ov.get("pinned_ids") or []),
                limit=6,
                diversify_top=user.max_swaps_per_exercise,
            )

            calibrated_all: list[CalibratedSwap] = []
            pinned_set = set(ov.get("pinned_ids") or [])
            custom_map = ov.get("custom_by_backup", {})
            for cand, sc, reasons in ranked:
                custom_ov = custom_map.get(cand.template_id, {})
                calibrated_all.append(
                    calibrate_swap(
                        info,
                        cand,
                        perf_map=perf_map,
                        catalog_by_id=catalog_by_id,
                        target_reps_lo=lo,
                        target_reps_hi=hi,
                        rep_range_label=rep_label,
                        unit=user.weight_unit,
                        score=sc,
                        reasons=reasons,
                        custom_weight_kg=custom_ov.get("custom_weight_kg"),
                        custom_rep_range=custom_ov.get("custom_rep_range"),
                        is_pinned=cand.template_id in pinned_set,
                    )
                )

            active_swaps = calibrated_all[: user.max_swaps_per_exercise]
            alternatives = calibrated_all[user.max_swaps_per_exercise :]

            existing_note = notes_by_template.get(tid)
            existing_content = existing_note.content if existing_note else ""
            swap_block = format_swap_block(active_swaps)
            proposed_content = merge_pinned_note(existing_content, swap_block)
            diff = build_note_diff(
                exercise_template_id=tid,
                exercise_title=info.title,
                existing_note_id=existing_note.note_id if existing_note else None,
                existing_content=existing_content,
                proposed_content=proposed_content,
            )
            diffs_by_template[tid] = diff

            primary_perf = perf_map.get(tid)
            routine_exercises_out.append(
                {
                    "exercise_template_id": tid,
                    "title": info.title,
                    "equipment": info.equipment,
                    "primary_muscle": info.primary_muscle,
                    "pattern": info.pattern,
                    "rep_range_label": rep_label,
                    "set_count": len(
                        [
                            s
                            for s in (ex.get("sets") or [])
                            if str(s.get("type") or "normal") != "warmup"
                        ]
                    ),
                    "primary_last_logged": (
                        {
                            "weight_kg": primary_perf.last_weight_kg,
                            "reps": primary_perf.last_reps,
                            "days_ago": primary_perf.days_ago,
                        }
                        if primary_perf
                        else None
                    ),
                    "swaps": [serialize_swap(s) for s in active_swaps],
                    "alternatives": [serialize_swap(s) for s in alternatives],
                    "excluded_ids": list(ov.get("excluded_ids") or []),
                    "note_diff": asdict(diff),
                }
            )

        routines_out.append(
            {
                "routine_id": r.routine_id,
                "folder_id": r.folder_id,
                "title": r.title,
                "exercises": routine_exercises_out,
            }
        )

    all_diffs = [asdict(d) for d in diffs_by_template.values()]
    pending_changes = sum(1 for d in diffs_by_template.values() if d.action != "unchanged")

    return {
        "routines": routines_out,
        "note_diffs": all_diffs,
        "pending_note_changes": pending_changes,
        "stats": {
            "routine_count": len(routines_out),
            "tracked_exercises": len(perf_map),
            "catalog_size": len(catalog),
            "pinned_notes_count": len(notes_rows),
        },
        "outage_presets": OUTAGE_PRESETS,
        "all_equipment": DEFAULT_EQUIPMENT,
    }


async def apply_pinned_notes_sync(
    session: Session,
    user: User,
    template_ids: list[str] | None = None,
) -> dict[str, Any]:
    """Push changed BusyGym swap blocks into Hevy pinned_notes without clobbering user text."""
    state = compute_dashboard_state(session, user)
    target_set = set(template_ids) if template_ids else None
    diffs = [
        d
        for d in state["note_diffs"]
        if d["action"] != "unchanged"
        and (target_set is None or d["exercise_template_id"] in target_set)
    ]

    created = 0
    updated = 0
    deleted = 0
    errors: list[dict[str, str]] = []
    client = None if user.is_demo else HevyClient(session, user.id)

    for diff in diffs:
        tid = diff["exercise_template_id"]
        note_id = diff["existing_note_id"]
        action = diff["action"]
        after = diff["after"]

        try:
            if user.is_demo:
                if action == "create":
                    session.add(
                        CachedPinnedNote(
                            user_id=user.id,
                            note_id=f"demo_note_{uuid.uuid4().hex[:8]}",
                            exercise_template_id=tid,
                            content=after,
                        )
                    )
                    created += 1
                elif action == "update" and note_id:
                    rec = session.exec(
                        select(CachedPinnedNote).where(
                            CachedPinnedNote.user_id == user.id,
                            CachedPinnedNote.note_id == note_id,
                        )
                    ).first()
                    if rec:
                        rec.content = after
                        rec.updated_at = utcnow()
                        session.add(rec)
                    updated += 1
                elif action == "delete" and note_id:
                    rec = session.exec(
                        select(CachedPinnedNote).where(
                            CachedPinnedNote.user_id == user.id,
                            CachedPinnedNote.note_id == note_id,
                        )
                    ).first()
                    if rec:
                        session.delete(rec)
                    deleted += 1
            else:
                assert client is not None
                if action == "create":
                    resp = await client.create_pinned_note(tid, after)
                    new_note = resp.get("pinned_note") if isinstance(resp, dict) else resp
                    new_id = str(
                        (new_note or {}).get("id")
                        or resp.get("id")
                        or f"synced_{uuid.uuid4().hex[:8]}"
                    )
                    session.add(
                        CachedPinnedNote(
                            user_id=user.id,
                            note_id=new_id,
                            exercise_template_id=tid,
                            content=after,
                        )
                    )
                    created += 1
                elif action == "update" and note_id:
                    await client.update_pinned_note(note_id, after)
                    rec = session.exec(
                        select(CachedPinnedNote).where(
                            CachedPinnedNote.user_id == user.id,
                            CachedPinnedNote.note_id == note_id,
                        )
                    ).first()
                    if rec:
                        rec.content = after
                        rec.updated_at = utcnow()
                        session.add(rec)
                    updated += 1
                elif action == "delete" and note_id:
                    await client.delete_pinned_note(note_id)
                    rec = session.exec(
                        select(CachedPinnedNote).where(
                            CachedPinnedNote.user_id == user.id,
                            CachedPinnedNote.note_id == note_id,
                        )
                    ).first()
                    if rec:
                        session.delete(rec)
                    deleted += 1
        except Exception as exc:
            errors.append({"exercise_title": diff["exercise_title"], "error": str(exc)})

    session.commit()
    return {
        "created": created,
        "updated": updated,
        "deleted": deleted,
        "errors": errors,
    }


async def clean_all_busygym_notes(session: Session, user: User) -> dict[str, Any]:
    """Remove only BusyGym blocks from every pinned note, preserving personal text."""
    notes = session.exec(select(CachedPinnedNote).where(CachedPinnedNote.user_id == user.id)).all()
    client = None if user.is_demo else HevyClient(session, user.id)

    cleaned_updated = 0
    cleaned_deleted = 0
    errors: list[dict[str, str]] = []

    for note in notes:
        if "--- BusyGym Swaps ---" not in note.content:
            continue
        stripped = strip_busygym_block(note.content)
        try:
            if not stripped:
                if client:
                    await client.delete_pinned_note(note.note_id)
                session.delete(note)
                cleaned_deleted += 1
            else:
                if client:
                    await client.update_pinned_note(note.note_id, stripped)
                note.content = stripped
                note.updated_at = utcnow()
                session.add(note)
                cleaned_updated += 1
        except Exception as exc:
            errors.append({"note_id": note.note_id, "error": str(exc)})

    session.commit()
    return {
        "updated": cleaned_updated,
        "deleted": cleaned_deleted,
        "errors": errors,
    }


def preview_equipment_fork(
    session: Session,
    user: User,
    *,
    routine_id: str,
    unavailable_equipment: list[str],
    custom_title: str | None = None,
) -> dict[str, Any]:
    routine = session.exec(
        select(UserRoutine).where(
            UserRoutine.user_id == user.id,
            UserRoutine.routine_id == routine_id,
        )
    ).first()
    if not routine:
        raise ValueError("Routine not found")

    catalog = load_user_catalog(session, user.id)
    perf_map = load_user_performance(session, user.id)
    overrides = load_overrides_map(session, user.id)
    user_eq = set(get_user_equipment(user))

    title, items, hevy_payload = build_forked_routine(
        routine_title=routine.title,
        routine_exercises=json.loads(routine.exercises_json or "[]"),
        unavailable_equipment=set(unavailable_equipment),
        user_available_equipment=user_eq,
        catalog=catalog,
        perf_map=perf_map,
        overrides_by_primary=overrides,
        unit=user.weight_unit,
        custom_title=custom_title,
    )
    return {
        "title": title,
        "replaced_count": sum(1 for i in items if i.replaced),
        "total_count": len(items),
        "items": [
            {
                "original_template_id": i.original_template_id,
                "original_title": i.original_title,
                "original_equipment": i.original_equipment,
                "replaced": i.replaced,
                "final_template_id": i.final_template_id,
                "final_title": i.final_title,
                "final_equipment": i.final_equipment,
                "rest_seconds": i.rest_seconds,
                "sets": i.sets,
                "swap": serialize_swap(i.calibrated_swap) if i.calibrated_swap else None,
                "note": i.note,
            }
            for i in items
        ],
        "hevy_payload": hevy_payload,
    }


async def push_forked_routine(
    session: Session,
    user: User,
    *,
    routine_id: str,
    unavailable_equipment: list[str],
    custom_title: str | None = None,
) -> dict[str, Any]:
    preview = preview_equipment_fork(
        session,
        user,
        routine_id=routine_id,
        unavailable_equipment=unavailable_equipment,
        custom_title=custom_title,
    )
    payload = dict(preview["hevy_payload"])

    if user.is_demo:
        new_id = f"demo_fork_{uuid.uuid4().hex[:8]}"
        session.add(
            UserRoutine(
                user_id=user.id,
                routine_id=new_id,
                folder_id=999,
                title=payload["title"],
                notes=payload["notes"],
                exercises_json=json.dumps(payload["exercises"]),
            )
        )
        session.commit()
        return {
            "routine_id": new_id,
            "folder_title": BACKUP_FOLDER_TITLE,
            "title": payload["title"],
            "demo_mode": True,
        }

    client = HevyClient(session, user.id)
    folders = await client.list_routine_folders()
    folder_id = None
    for f in folders:
        if str(f.get("title") or "").strip().lower() == BACKUP_FOLDER_TITLE.lower():
            folder_id = f.get("id")
            break
    if folder_id is None:
        created_folder = await client.create_routine_folder(BACKUP_FOLDER_TITLE)
        folder_obj = (
            created_folder.get("routine_folder")
            if isinstance(created_folder, dict)
            and isinstance(created_folder.get("routine_folder"), dict)
            else created_folder
        )
        folder_id = folder_obj.get("id") if isinstance(folder_obj, dict) else None

    if folder_id is not None:
        payload["folder_id"] = folder_id

    resp = await client.create_routine(payload)
    routine_obj = (
        resp.get("routine")
        if isinstance(resp, dict) and isinstance(resp.get("routine"), dict)
        else resp
    )
    new_rid = str((routine_obj or {}).get("id") or f"fork_{uuid.uuid4().hex[:8]}")

    session.add(
        UserRoutine(
            user_id=user.id,
            routine_id=new_rid,
            folder_id=folder_id,
            title=payload["title"],
            notes=payload["notes"],
            exercises_json=json.dumps(payload["exercises"]),
        )
    )
    session.commit()

    return {
        "routine_id": new_rid,
        "folder_title": BACKUP_FOLDER_TITLE,
        "title": payload["title"],
        "demo_mode": False,
    }

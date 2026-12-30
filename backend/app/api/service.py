import json
import uuid
from dataclasses import asdict
from typing import Any

from sqlmodel import Session, col, select

from app.db.models import (
    DEFAULT_EQUIPMENT,
    CachedPinnedNote,
    CachedWorkout,
    ExerciseTemplateRecord,
    RoutineSnapshot,
    SwapOverride,
    User,
    UserRoutine,
    WebhookEventLog,
    utcnow,
)
from app.engine.calibration import (
    KG_TO_LBS,
    CalibratedSwap,
    ExercisePerformance,
    GymEquipmentProfile,
    build_performance_map,
    calibrate_swap,
    extract_routine_rep_target,
)
from app.engine.forker import OUTAGE_PRESETS, _sanitize_sets_for_hevy, build_forked_routine
from app.engine.notes import (
    NoteDiff,
    build_note_diff,
    format_swap_block,
    merge_pinned_note,
    strip_busygym_block,
)
from app.engine.taxonomy import (
    ExerciseInfo,
    infer_effective_equipment,
    normalize_base_exercise_name,
    normalize_equipment,
    rank_backup_candidates,
)
from app.hevy.client import HevyAPIError, HevyClient

BACKUP_FOLDER_TITLE = "BusyGym Backups"
FREE_TIER_ROUTINE_LIMIT = 4


def get_user_equipment(user: User) -> list[str]:
    try:
        items = json.loads(user.available_equipment_json or "[]")
        if isinstance(items, list) and items:
            return [normalize_equipment(str(x)) for x in items]
    except json.JSONDecodeError:
        pass
    return list(DEFAULT_EQUIPMENT)


def _positive_float(val: Any) -> float | None:
    if val is None or val == "":
        return None
    try:
        f = float(val)
    except TypeError, ValueError:
        return None
    return round(f, 2) if f > 0 else None


def get_user_gym_profile(user: User) -> GymEquipmentProfile:
    try:
        raw = json.loads(user.gym_profile_json or "{}")
        if not isinstance(raw, dict):
            raw = {}
    except json.JSONDecodeError:
        raw = {}
    step_unit = str(raw.get("step_unit") or user.weight_unit)
    if step_unit not in {"kg", "lbs"}:
        step_unit = user.weight_unit
    return GymEquipmentProfile(
        max_dumbbell_kg=_positive_float(raw.get("max_dumbbell_kg")),
        dumbbell_step=_positive_float(raw.get("dumbbell_step")),
        barbell_step=_positive_float(raw.get("barbell_step")),
        machine_step=_positive_float(raw.get("machine_step")),
        step_unit=step_unit,
    )


def serialize_gym_profile(profile: GymEquipmentProfile) -> dict[str, Any]:
    return {
        "max_dumbbell_kg": profile.max_dumbbell_kg,
        "dumbbell_step": profile.dumbbell_step,
        "barbell_step": profile.barbell_step,
        "machine_step": profile.machine_step,
        "step_unit": profile.step_unit,
    }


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
            equipment=infer_effective_equipment(r.title, r.equipment),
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
        "capped_at_max": swap.capped_at_max,
    }


def compute_dashboard_state(session: Session, user: User) -> dict[str, Any]:
    """Compute routine swap plans, alternative candidates, and pinned-note diffs."""
    catalog = load_user_catalog(session, user.id)
    catalog_by_id = {c.template_id: c for c in catalog}
    perf_map = load_user_performance(session, user.id)
    overrides_map = load_overrides_map(session, user.id)
    available_eq = set(get_user_equipment(user))
    gym_profile = get_user_gym_profile(user)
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

    # Map each exercise to sibling exercises appearing in the same routine(s).
    parsed_routines: list[tuple[UserRoutine, list[dict[str, Any]]]] = []
    co_occurring_ids: dict[str, set[str]] = {}
    for r in routines_rows:
        exercises_raw = json.loads(r.exercises_json or "[]")
        parsed_routines.append((r, exercises_raw))
        routine_tids = {
            str(ex.get("exercise_template_id") or "")
            for ex in exercises_raw
            if ex.get("exercise_template_id")
        }
        for tid in routine_tids:
            co_occurring_ids.setdefault(tid, set()).update(routine_tids - {tid})

    routines_out: list[dict[str, Any]] = []
    diffs_by_template: dict[str, NoteDiff] = {}

    for r, exercises_raw in parsed_routines:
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
            sibling_ids = co_occurring_ids.get(tid, set())
            sibling_infos = [catalog_by_id[s] for s in sibling_ids if s in catalog_by_id]
            sibling_base_names = {normalize_base_exercise_name(s.title) for s in sibling_infos}
            sibling_patterns = {s.pattern for s in sibling_infos}
            ranked = rank_backup_candidates(
                info,
                catalog,
                available_equipment=available_eq,
                logged_template_ids=logged_ids,
                excluded_ids=set(ov.get("excluded_ids") or []),
                pinned_ids=list(ov.get("pinned_ids") or []),
                routine_sibling_ids=sibling_ids,
                routine_sibling_base_names=sibling_base_names,
                routine_sibling_patterns=sibling_patterns,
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
                        gym_profile=gym_profile,
                    )
                )

            # Demote dumbbell swaps that exceed the user's max dumbbell ceiling unless pinned.
            calibrated_all.sort(key=lambda s: s.capped_at_max and not s.is_pinned)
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

    snapshots = session.exec(
        select(RoutineSnapshot).where(RoutineSnapshot.user_id == user.id)
    ).all()
    active_snapshots = []
    for snap in snapshots:
        orig_exs = json.loads(snap.original_exercises_json or "[]")
        summary_lines: list[str] = []
        for ex in orig_exs:
            ex_tid = str(ex.get("exercise_template_id") or "")
            ex_title = (
                catalog_by_id[ex_tid].title
                if ex_tid in catalog_by_id
                else str(ex.get("title") or "Exercise")
            )
            work_sets = [
                s for s in (ex.get("sets") or []) if str(s.get("type") or "normal") != "warmup"
            ]
            _, _, rep_lbl = extract_routine_rep_target(ex)
            sample_w = next(
                (s.get("weight_kg") for s in work_sets if s.get("weight_kg") is not None),
                None,
            )
            if sample_w is not None:
                disp_w = round(
                    float(sample_w) * KG_TO_LBS if user.weight_unit == "lbs" else float(sample_w),
                    1,
                )
                summary_lines.append(
                    f"{ex_title}: {len(work_sets) or 1}x{rep_lbl} @ {disp_w:g} {user.weight_unit}"
                )
            else:
                summary_lines.append(f"{ex_title}: {len(work_sets) or 1}x{rep_lbl}")
        active_snapshots.append(
            {
                "routine_id": snap.routine_id,
                "original_title": snap.original_title,
                "applied_title": snap.applied_title,
                "blocked_equipment": json.loads(snap.blocked_equipment_json or "[]"),
                "auto_restore_on_workout": snap.auto_restore_on_workout,
                "created_at": snap.created_at.isoformat(),
                "original_exercises_summary": summary_lines,
            }
        )

    webhook_logs = session.exec(
        select(WebhookEventLog)
        .where(WebhookEventLog.user_id == user.id)
        .order_by(col(WebhookEventLog.received_at).desc())
        .limit(20)
    ).all()
    last_wh = webhook_logs[0] if webhook_logs else None
    processed_wh_count = sum(1 for log in webhook_logs if log.status == "processed")

    return {
        "routines": routines_out,
        "note_diffs": all_diffs,
        "pending_note_changes": pending_changes,
        "active_snapshots": active_snapshots,
        "routine_limit_reached": (not user.is_pro) and len(routines_out) >= FREE_TIER_ROUTINE_LIMIT,
        "free_routine_limit": FREE_TIER_ROUTINE_LIMIT,
        "webhook_status": {
            "enabled": user.auto_sync_webhook,
            "processed_count": processed_wh_count,
            "last_event": (
                {
                    "id": last_wh.id,
                    "workout_id": last_wh.workout_id,
                    "event_type": last_wh.event_type,
                    "status": last_wh.status,
                    "detail": last_wh.detail,
                    "received_at": last_wh.received_at.isoformat(),
                }
                if last_wh
                else None
            ),
        },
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


def list_lookup_catalog(session: Session, user: User) -> list[dict[str, Any]]:
    """Return searchable exercise catalog sorted with logged exercises first."""
    catalog = load_user_catalog(session, user.id)
    perf_map = load_user_performance(session, user.id)
    logged_ids = set(perf_map.keys())
    sorted_catalog = sorted(
        catalog,
        key=lambda c: (c.template_id not in logged_ids, c.title.lower()),
    )
    return [
        {
            "template_id": c.template_id,
            "title": c.title,
            "equipment": c.equipment,
            "primary_muscle": c.primary_muscle,
            "logged": c.template_id in logged_ids,
        }
        for c in sorted_catalog
    ]


def lookup_exercise_swaps(
    session: Session,
    user: User,
    *,
    template_id: str,
    target_reps: int = 8,
    exclude_equipment: list[str] | None = None,
) -> dict[str, Any]:
    """Compute calibrated swaps for any catalog exercise, even without saved routines."""
    catalog = load_user_catalog(session, user.id)
    catalog_by_id = {c.template_id: c for c in catalog}
    primary = catalog_by_id.get(template_id)
    if not primary:
        raise ValueError("Exercise not found in your Hevy catalog")

    perf_map = load_user_performance(session, user.id)
    overrides_map = load_overrides_map(session, user.id)
    gym_profile = get_user_gym_profile(user)
    logged_ids = set(perf_map.keys())
    excluded_eq = {normalize_equipment(e) for e in (exclude_equipment or [])}
    available_eq = set(get_user_equipment(user)) - excluded_eq
    if not available_eq:
        available_eq = {"none"}

    reps = max(1, min(int(target_reps), 20))
    rep_label = str(reps)
    ov = overrides_map.get(template_id, {})
    ranked = rank_backup_candidates(
        primary,
        catalog,
        available_equipment=available_eq,
        logged_template_ids=logged_ids,
        excluded_ids=set(ov.get("excluded_ids") or []),
        pinned_ids=list(ov.get("pinned_ids") or []),
        limit=6,
        diversify_top=3,
    )

    pinned_set = set(ov.get("pinned_ids") or [])
    custom_map = ov.get("custom_by_backup", {})
    swaps = [
        calibrate_swap(
            primary,
            cand,
            perf_map=perf_map,
            catalog_by_id=catalog_by_id,
            target_reps_lo=reps,
            target_reps_hi=reps,
            rep_range_label=rep_label,
            unit=user.weight_unit,
            score=sc,
            reasons=reasons,
            custom_weight_kg=custom_map.get(cand.template_id, {}).get("custom_weight_kg"),
            custom_rep_range=custom_map.get(cand.template_id, {}).get("custom_rep_range"),
            is_pinned=cand.template_id in pinned_set,
            gym_profile=gym_profile,
        )
        for cand, sc, reasons in ranked
    ]
    swaps.sort(key=lambda s: s.capped_at_max and not s.is_pinned)

    primary_perf = perf_map.get(template_id)
    return {
        "exercise": {
            "template_id": primary.template_id,
            "title": primary.title,
            "equipment": primary.equipment,
            "primary_muscle": primary.primary_muscle,
            "pattern": primary.pattern,
            "last_logged": (
                {
                    "weight_kg": primary_perf.last_weight_kg,
                    "reps": primary_perf.last_reps,
                    "days_ago": primary_perf.days_ago,
                }
                if primary_perf
                else None
            ),
        },
        "target_reps": reps,
        "swaps": [serialize_swap(s) for s in swaps],
        "pinned_note_block": format_swap_block(swaps[: user.max_swaps_per_exercise]),
    }


def preview_equipment_fork(
    session: Session,
    user: User,
    *,
    routine_id: str,
    unavailable_equipment: list[str],
    custom_title: str | None = None,
    swapped_template_ids: list[str] | None = None,
    kept_template_ids: list[str] | None = None,
    backup_selections: dict[str, str] | None = None,
) -> dict[str, Any]:
    routine = session.exec(
        select(UserRoutine).where(
            UserRoutine.user_id == user.id,
            UserRoutine.routine_id == routine_id,
        )
    ).first()
    if not routine:
        raise ValueError("Routine not found")

    # Always fork from the true original routine if a temporary swap is already active.
    snapshot = session.exec(
        select(RoutineSnapshot).where(
            RoutineSnapshot.user_id == user.id,
            RoutineSnapshot.routine_id == routine_id,
        )
    ).first()
    base_title = snapshot.original_title if snapshot else routine.title
    base_exercises = json.loads(
        (snapshot.original_exercises_json if snapshot else routine.exercises_json) or "[]"
    )

    catalog = load_user_catalog(session, user.id)
    perf_map = load_user_performance(session, user.id)
    overrides = load_overrides_map(session, user.id)
    user_eq = set(get_user_equipment(user))
    gym_profile = get_user_gym_profile(user)

    title, items, hevy_payload = build_forked_routine(
        routine_title=base_title,
        routine_exercises=base_exercises,
        unavailable_equipment=set(unavailable_equipment),
        user_available_equipment=user_eq,
        catalog=catalog,
        perf_map=perf_map,
        overrides_by_primary=overrides,
        unit=user.weight_unit,
        custom_title=custom_title,
        swapped_template_ids=set(swapped_template_ids or []),
        kept_template_ids=set(kept_template_ids or []),
        backup_selections=backup_selections or {},
        gym_profile=gym_profile,
    )
    return {
        "title": title,
        "replaced_count": sum(1 for i in items if i.replaced),
        "total_count": len(items),
        "has_active_snapshot": snapshot is not None,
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
                "alternatives": [serialize_swap(alt) for alt in i.alternatives],
                "note": i.note,
            }
            for i in items
        ],
        "hevy_payload": hevy_payload,
    }


def _build_hevy_restore_payload(snapshot: RoutineSnapshot) -> dict[str, Any]:
    raw_exercises = json.loads(snapshot.original_exercises_json or "[]")
    clean_exercises = [
        {
            "exercise_template_id": str(ex.get("exercise_template_id") or ""),
            "superset_id": ex.get("superset_id"),
            "rest_seconds": int(ex.get("rest_seconds") or 90),
            "notes": str(ex.get("notes") or ""),
            "sets": _sanitize_sets_for_hevy(ex.get("sets") or [], fallback_weight_kg=None),
        }
        for ex in raw_exercises
        if ex.get("exercise_template_id")
    ]
    return {
        "title": snapshot.original_title,
        "notes": snapshot.original_notes,
        "exercises": clean_exercises,
    }


async def apply_temporary_swap(
    session: Session,
    user: User,
    *,
    routine_id: str,
    unavailable_equipment: list[str],
    custom_title: str | None = None,
    auto_restore_on_workout: bool = True,
    swapped_template_ids: list[str] | None = None,
    kept_template_ids: list[str] | None = None,
    backup_selections: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Temporarily replace blocked exercises in-place via PUT /v1/routines/{id} with 1-tap restore."""
    routine = session.exec(
        select(UserRoutine).where(
            UserRoutine.user_id == user.id,
            UserRoutine.routine_id == routine_id,
        )
    ).first()
    if not routine:
        raise ValueError("Routine not found")

    preview = preview_equipment_fork(
        session,
        user,
        routine_id=routine_id,
        unavailable_equipment=unavailable_equipment,
        custom_title=custom_title,
        swapped_template_ids=swapped_template_ids,
        kept_template_ids=kept_template_ids,
        backup_selections=backup_selections,
    )
    put_payload = {
        "title": preview["hevy_payload"]["title"],
        "notes": preview["hevy_payload"]["notes"],
        "exercises": preview["hevy_payload"]["exercises"],
    }

    snapshot = session.exec(
        select(RoutineSnapshot).where(
            RoutineSnapshot.user_id == user.id,
            RoutineSnapshot.routine_id == routine_id,
        )
    ).first()

    if not user.is_demo:
        client = HevyClient(session, user.id)
        await client.update_routine(routine_id, put_payload)

    if not snapshot:
        snapshot = RoutineSnapshot(
            user_id=user.id,
            routine_id=routine_id,
            original_title=routine.title,
            original_notes=routine.notes,
            original_exercises_json=routine.exercises_json,
            applied_title=put_payload["title"],
            blocked_equipment_json=json.dumps(unavailable_equipment),
            auto_restore_on_workout=auto_restore_on_workout,
        )
    else:
        snapshot.applied_title = put_payload["title"]
        snapshot.blocked_equipment_json = json.dumps(unavailable_equipment)
        snapshot.auto_restore_on_workout = auto_restore_on_workout
    session.add(snapshot)

    routine.title = put_payload["title"]
    routine.notes = put_payload["notes"]
    routine.exercises_json = json.dumps(put_payload["exercises"])
    routine.updated_at = utcnow()
    session.add(routine)
    session.commit()

    return {
        "routine_id": routine_id,
        "original_title": snapshot.original_title,
        "applied_title": put_payload["title"],
        "replaced_count": preview["replaced_count"],
        "auto_restore_on_workout": auto_restore_on_workout,
        "demo_mode": user.is_demo,
    }


async def restore_temporary_swap(
    session: Session,
    user: User,
    *,
    routine_id: str,
) -> dict[str, Any]:
    """Restore a temporarily swapped routine back to its exact original snapshot."""
    snapshot = session.exec(
        select(RoutineSnapshot).where(
            RoutineSnapshot.user_id == user.id,
            RoutineSnapshot.routine_id == routine_id,
        )
    ).first()
    if not snapshot:
        raise ValueError("No active temporary swap found for this routine")

    restore_payload = _build_hevy_restore_payload(snapshot)
    if not user.is_demo:
        client = HevyClient(session, user.id)
        await client.update_routine(routine_id, restore_payload)

    routine = session.exec(
        select(UserRoutine).where(
            UserRoutine.user_id == user.id,
            UserRoutine.routine_id == routine_id,
        )
    ).first()
    if routine:
        routine.title = snapshot.original_title
        routine.notes = snapshot.original_notes
        routine.exercises_json = snapshot.original_exercises_json
        routine.updated_at = utcnow()
        session.add(routine)

    original_title = snapshot.original_title
    session.delete(snapshot)
    session.commit()

    return {
        "routine_id": routine_id,
        "restored_title": original_title,
        "demo_mode": user.is_demo,
    }


async def restore_auto_snapshots(session: Session, user: User) -> list[str]:
    """Restore any active temporary swaps marked for auto-restore after a workout finishes."""
    snapshots = session.exec(
        select(RoutineSnapshot).where(
            RoutineSnapshot.user_id == user.id,
            RoutineSnapshot.auto_restore_on_workout == True,  # noqa: E712
        )
    ).all()
    restored: list[str] = []
    for snap in snapshots:
        res = await restore_temporary_swap(session, user, routine_id=snap.routine_id)
        restored.append(res["restored_title"])
    return restored


async def push_forked_routine(
    session: Session,
    user: User,
    *,
    routine_id: str,
    unavailable_equipment: list[str],
    custom_title: str | None = None,
    swapped_template_ids: list[str] | None = None,
    kept_template_ids: list[str] | None = None,
    backup_selections: dict[str, str] | None = None,
) -> dict[str, Any]:
    preview = preview_equipment_fork(
        session,
        user,
        routine_id=routine_id,
        unavailable_equipment=unavailable_equipment,
        custom_title=custom_title,
        swapped_template_ids=swapped_template_ids,
        kept_template_ids=kept_template_ids,
        backup_selections=backup_selections,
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

    try:
        resp = await client.create_routine(payload)
    except HevyAPIError as exc:
        if exc.status_code in {400, 403}:
            raise RuntimeError(
                "Hevy rejected creating a new routine (Free accounts are limited to 4 routines). "
                "Switch to 'Temporary In-Place' mode to swap with 0 extra routine slots."
            ) from exc
        raise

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

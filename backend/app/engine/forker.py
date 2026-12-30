from dataclasses import dataclass, field
from typing import Any

from app.engine.calibration import (
    CalibratedSwap,
    ExercisePerformance,
    GymEquipmentProfile,
    calibrate_swap,
    extract_routine_rep_target,
    round_to_equipment_increment,
)
from app.engine.taxonomy import (
    ExerciseInfo,
    infer_effective_equipment,
    normalize_base_exercise_name,
    normalize_equipment,
    rank_backup_candidates,
)

OUTAGE_PRESETS: dict[str, dict[str, Any]] = {
    "no_barbell": {
        "label": "No Squat Rack / Barbells",
        "description": "Barbells and racks are packed; swap to dumbbells, cables, and machines.",
        "unavailable": ["barbell"],
    },
    "no_cables": {
        "label": "Cable Tower Taken",
        "description": "Replace all cable movements with free weights or machines.",
        "unavailable": ["cable"],
    },
    "no_machines": {
        "label": "Machines Packed",
        "description": "Free-weight fallback using barbells, dumbbells, and bodyweight.",
        "unavailable": ["machine"],
    },
    "dumbbells_only": {
        "label": "Dumbbells Only / Hotel Gym",
        "description": "Full session playable with just dumbbells, a bench, and bodyweight.",
        "unavailable": ["barbell", "cable", "machine", "plates", "suspension"],
    },
}


@dataclass(frozen=True)
class ForkedExerciseItem:
    original_template_id: str
    original_title: str
    original_equipment: str
    replaced: bool
    final_template_id: str
    final_title: str
    final_equipment: str
    rest_seconds: int
    sets: list[dict[str, Any]]
    calibrated_swap: CalibratedSwap | None
    note: str
    alternatives: tuple[CalibratedSwap, ...] = field(default_factory=tuple)


def build_forked_routine(
    *,
    routine_title: str,
    routine_exercises: list[dict[str, Any]],
    unavailable_equipment: set[str],
    user_available_equipment: set[str],
    catalog: list[ExerciseInfo],
    perf_map: dict[str, ExercisePerformance],
    overrides_by_primary: dict[str, dict[str, Any]],
    unit: str,
    custom_title: str | None = None,
    swapped_template_ids: set[str] | None = None,
    kept_template_ids: set[str] | None = None,
    backup_selections: dict[str, str] | None = None,
    gym_profile: GymEquipmentProfile | None = None,
) -> tuple[str, list[ForkedExerciseItem], dict[str, Any]]:
    """Replace blocked or manually toggled exercises and return preview plus Hevy payload."""
    catalog_by_id = {c.template_id: c for c in catalog}
    logged_ids = set(perf_map.keys())
    blocked = {normalize_equipment(e) for e in unavailable_equipment}
    user_allowed = {normalize_equipment(e) for e in user_available_equipment}
    forced_swap = swapped_template_ids or set()
    forced_keep = kept_template_ids or set()
    chosen_backups = backup_selections or {}

    # Pre-seed used exercises with kept movements so replacements never duplicate the routine.
    used_template_ids: set[str] = set()
    used_base_names: set[str] = set()
    used_patterns: set[str] = set()
    swap_flags: list[bool] = []
    for ex in routine_exercises:
        tid = str(ex.get("exercise_template_id") or "")
        info = catalog_by_id.get(tid)
        if not info:
            swap_flags.append(False)
            continue
        orig_eq = infer_effective_equipment(info.title, info.equipment)
        should_swap = (tid in forced_swap) or (orig_eq in blocked and tid not in forced_keep)
        swap_flags.append(should_swap)
        if not should_swap:
            used_template_ids.add(tid)
            used_base_names.add(normalize_base_exercise_name(info.title))
            used_patterns.add(info.pattern)

    items: list[ForkedExerciseItem] = []
    hevy_exercises: list[dict[str, Any]] = []

    for ex, should_swap in zip(routine_exercises, swap_flags, strict=True):
        tid = str(ex.get("exercise_template_id") or "")
        if not tid:
            continue
        info = catalog_by_id.get(tid)
        if not info:
            # Preserve exercises missing from the cached catalog (e.g., new custom lifts) as-is.
            info = ExerciseInfo(
                template_id=tid,
                title=str(ex.get("title") or "Custom Exercise"),
                exercise_type="weight_reps",
                primary_muscle="other",
                secondary_muscles=(),
                equipment="other",
                is_custom=True,
            )
            should_swap = False

        orig_eq = infer_effective_equipment(info.title, info.equipment)
        rest_seconds = int(ex.get("rest_seconds") or 90)
        orig_sets = ex.get("sets") or []

        if not should_swap:
            cleaned_sets = _sanitize_sets_for_hevy(orig_sets, fallback_weight_kg=None)
            items.append(
                ForkedExerciseItem(
                    original_template_id=tid,
                    original_title=info.title,
                    original_equipment=orig_eq,
                    replaced=False,
                    final_template_id=tid,
                    final_title=info.title,
                    final_equipment=orig_eq,
                    rest_seconds=rest_seconds,
                    sets=cleaned_sets,
                    calibrated_swap=None,
                    note="Equipment available — kept original movement.",
                )
            )
            hevy_exercises.append(
                {
                    "exercise_template_id": tid,
                    "superset_id": ex.get("superset_id"),
                    "rest_seconds": rest_seconds,
                    "notes": str(ex.get("notes") or ""),
                    "sets": cleaned_sets,
                }
            )
            continue

        allowed = user_allowed - blocked
        if not allowed:
            allowed = {"none"}

        ov = overrides_by_primary.get(tid, {})
        ranked = rank_backup_candidates(
            info,
            catalog,
            available_equipment=allowed,
            logged_template_ids=logged_ids,
            excluded_ids=set(ov.get("excluded_ids") or []),
            pinned_ids=list(ov.get("pinned_ids") or []),
            routine_sibling_ids=used_template_ids,
            routine_sibling_base_names=used_base_names,
            routine_sibling_patterns=used_patterns,
            limit=4,
            diversify_top=2,
        )

        if not ranked:
            cleaned_sets = _sanitize_sets_for_hevy(orig_sets, fallback_weight_kg=None)
            items.append(
                ForkedExerciseItem(
                    original_template_id=tid,
                    original_title=info.title,
                    original_equipment=orig_eq,
                    replaced=False,
                    final_template_id=tid,
                    final_title=info.title,
                    final_equipment=orig_eq,
                    rest_seconds=rest_seconds,
                    sets=cleaned_sets,
                    calibrated_swap=None,
                    note="No matching backup available for remaining equipment; kept original.",
                )
            )
            hevy_exercises.append(
                {
                    "exercise_template_id": tid,
                    "superset_id": ex.get("superset_id"),
                    "rest_seconds": rest_seconds,
                    "notes": str(ex.get("notes") or ""),
                    "sets": cleaned_sets,
                }
            )
            continue

        lo, hi, rep_label = extract_routine_rep_target(ex)
        custom_map = ov.get("custom_by_backup", {})
        pinned_set = set(ov.get("pinned_ids") or [])

        calibrated_options: list[CalibratedSwap] = []
        for cand, sc, reasons in ranked:
            custom_ov = custom_map.get(cand.template_id, {})
            calibrated_options.append(
                calibrate_swap(
                    info,
                    cand,
                    perf_map=perf_map,
                    catalog_by_id=catalog_by_id,
                    target_reps_lo=lo,
                    target_reps_hi=hi,
                    rep_range_label=rep_label,
                    unit=unit,
                    score=sc,
                    reasons=reasons,
                    custom_weight_kg=custom_ov.get("custom_weight_kg"),
                    custom_rep_range=custom_ov.get("custom_rep_range"),
                    is_pinned=cand.template_id in pinned_set,
                    gym_profile=gym_profile,
                )
            )

        calibrated_options.sort(key=lambda opt: opt.capped_at_max and not opt.is_pinned)
        desired_backup_id = chosen_backups.get(tid)
        calibrated = next(
            (opt for opt in calibrated_options if opt.backup.template_id == desired_backup_id),
            calibrated_options[0],
        )
        best_backup = calibrated.backup
        used_template_ids.add(best_backup.template_id)
        used_base_names.add(normalize_base_exercise_name(best_backup.title))
        used_patterns.add(best_backup.pattern)
        final_eq = infer_effective_equipment(best_backup.title, best_backup.equipment)
        alternatives = tuple(
            opt for opt in calibrated_options if opt.backup.template_id != best_backup.template_id
        )

        new_sets = _sanitize_sets_for_hevy(
            orig_sets,
            fallback_weight_kg=calibrated.recommended_weight_kg,
            override_weight=True,
            unit=unit,
            equipment=final_eq,
            is_bilateral_pair=calibrated.per_hand,
            gym_profile=gym_profile,
        )
        swap_note = f"BusyGym swap for {info.title} ({calibrated.confidence_label})"
        items.append(
            ForkedExerciseItem(
                original_template_id=tid,
                original_title=info.title,
                original_equipment=orig_eq,
                replaced=True,
                final_template_id=best_backup.template_id,
                final_title=best_backup.title,
                final_equipment=final_eq,
                rest_seconds=rest_seconds,
                sets=new_sets,
                calibrated_swap=calibrated,
                note=swap_note,
                alternatives=alternatives,
            )
        )
        hevy_exercises.append(
            {
                "exercise_template_id": best_backup.template_id,
                "superset_id": ex.get("superset_id"),
                "rest_seconds": rest_seconds,
                "notes": swap_note,
                "sets": new_sets,
            }
        )

    replaced_count = sum(1 for item in items if item.replaced)
    if custom_title and custom_title.strip():
        final_title = custom_title.strip()
    elif blocked:
        suffix = ", ".join(sorted(e.replace("_", " ").title() for e in blocked))
        final_title = f"{routine_title} (No {suffix})"
    elif replaced_count > 0:
        final_title = f"{routine_title} ({replaced_count} Swapped)"
    else:
        final_title = f"{routine_title} (Backup)"

    blocked_summary = (
        ", ".join(sorted(e.replace("_", " ").title() for e in blocked))
        if blocked
        else f"{replaced_count} manual station swap(s)"
    )
    payload = {
        "title": final_title,
        "notes": f"Generated by BusyGym fallback mode ({blocked_summary}).",
        "exercises": hevy_exercises,
    }
    return final_title, items, payload


def _sanitize_sets_for_hevy(
    orig_sets: list[dict[str, Any]],
    *,
    fallback_weight_kg: float | None,
    override_weight: bool = False,
    unit: str = "kg",
    equipment: str = "barbell",
    is_bilateral_pair: bool = False,
    gym_profile: GymEquipmentProfile | None = None,
) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for s in orig_sets:
        set_type = str(s.get("type") or "normal")
        weight_kg = s.get("weight_kg")
        if override_weight:
            if set_type == "warmup" and fallback_weight_kg:
                _, weight_kg = round_to_equipment_increment(
                    fallback_weight_kg * 0.55,
                    unit,
                    equipment,
                    is_bilateral_pair=is_bilateral_pair,
                    gym_profile=gym_profile,
                )
            else:
                weight_kg = fallback_weight_kg
        entry: dict[str, Any] = {
            "type": set_type,
            "weight_kg": weight_kg,
            "reps": s.get("reps"),
        }
        if isinstance(s.get("rep_range"), dict):
            entry["rep_range"] = s["rep_range"]
        if not override_weight:
            for extra_key in ("duration_seconds", "distance_meters", "custom_metric"):
                if s.get(extra_key) is not None:
                    entry[extra_key] = s[extra_key]
        result.append(entry)
    if not result:
        result.append({"type": "normal", "weight_kg": fallback_weight_kg, "reps": 10})
    return result

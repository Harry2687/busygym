from dataclasses import dataclass
from typing import Any

from app.engine.calibration import (
    CalibratedSwap,
    ExercisePerformance,
    calibrate_swap,
    extract_routine_rep_target,
)
from app.engine.taxonomy import ExerciseInfo, normalize_equipment, rank_backup_candidates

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
) -> tuple[str, list[ForkedExerciseItem], dict[str, Any]]:
    """Replace blocked equipment in a routine and return preview items plus Hevy POST payload."""
    catalog_by_id = {c.template_id: c for c in catalog}
    logged_ids = set(perf_map.keys())
    blocked = {normalize_equipment(e) for e in unavailable_equipment}
    allowed = {normalize_equipment(e) for e in user_available_equipment} - blocked
    if not allowed:
        allowed = {"none"}

    items: list[ForkedExerciseItem] = []
    hevy_exercises: list[dict[str, Any]] = []

    for ex in routine_exercises:
        tid = str(ex.get("exercise_template_id") or "")
        info = catalog_by_id.get(tid)
        if not info:
            continue

        orig_eq = normalize_equipment(info.equipment)
        rest_seconds = int(ex.get("rest_seconds") or 90)
        orig_sets = ex.get("sets") or []

        if orig_eq not in blocked:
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

        ov = overrides_by_primary.get(tid, {})
        ranked = rank_backup_candidates(
            info,
            catalog,
            available_equipment=allowed,
            logged_template_ids=logged_ids,
            excluded_ids=set(ov.get("excluded_ids") or []),
            pinned_ids=list(ov.get("pinned_ids") or []),
            limit=3,
            diversify_top=1,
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

        best_backup, sc, reasons = ranked[0]
        lo, hi, rep_label = extract_routine_rep_target(ex)
        custom_map = ov.get("custom_by_backup", {})
        custom_ov = custom_map.get(best_backup.template_id, {})
        calibrated = calibrate_swap(
            info,
            best_backup,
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
            is_pinned=best_backup.template_id in set(ov.get("pinned_ids") or []),
        )
        new_sets = _sanitize_sets_for_hevy(
            orig_sets,
            fallback_weight_kg=calibrated.recommended_weight_kg,
            override_weight=True,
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
                final_equipment=normalize_equipment(best_backup.equipment),
                rest_seconds=rest_seconds,
                sets=new_sets,
                calibrated_swap=calibrated,
                note=swap_note,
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

    suffix = ", ".join(sorted(e.replace("_", " ").title() for e in blocked))
    final_title = (
        custom_title.strip()
        if custom_title and custom_title.strip()
        else f"{routine_title} (No {suffix})"
    )
    payload = {
        "title": final_title,
        "notes": f"Generated by BusyGym fallback mode (blocked: {suffix}).",
        "exercises": hevy_exercises,
    }
    return final_title, items, payload


def _sanitize_sets_for_hevy(
    orig_sets: list[dict[str, Any]],
    *,
    fallback_weight_kg: float | None,
    override_weight: bool = False,
) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for s in orig_sets:
        set_type = str(s.get("type") or "normal")
        weight_kg = s.get("weight_kg")
        if override_weight:
            if set_type == "warmup" and fallback_weight_kg:
                weight_kg = round(fallback_weight_kg * 0.55, 1)
            else:
                weight_kg = fallback_weight_kg
        entry: dict[str, Any] = {
            "type": set_type,
            "weight_kg": weight_kg,
            "reps": s.get("reps"),
        }
        if isinstance(s.get("rep_range"), dict):
            entry["rep_range"] = s["rep_range"]
        result.append(entry)
    if not result:
        result.append({"type": "normal", "weight_kg": fallback_weight_kg, "reps": 10})
    return result

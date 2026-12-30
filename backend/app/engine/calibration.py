import json
import math
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

import polars as pl

from app.engine.taxonomy import ExerciseInfo, infer_effective_equipment

KG_TO_LBS = 2.20462262185
DIRECT_HISTORY_MAX_DAYS = 180
DECAY_HALF_LIFE_DAYS = 90.0
TIMED_EXERCISE_TYPES = frozenset(
    {"duration", "distance_duration", "floors_duration", "steps_duration"}
)
NON_WEIGHTED_EXERCISE_TYPES = TIMED_EXERCISE_TYPES | {"reps_only"}

# Transfer ratios in Hevy's native weight convention (combined total weight for bilateral DB).
TRANSFER_RATIOS: dict[tuple[str, str, str], float] = {
    ("horizontal_press", "barbell", "dumbbell"): 0.80,
    ("horizontal_press", "dumbbell", "barbell"): 1.22,
    ("horizontal_press", "barbell", "machine"): 0.90,
    ("horizontal_press", "machine", "barbell"): 1.08,
    ("horizontal_press", "barbell", "cable"): 0.65,
    ("horizontal_press", "dumbbell", "machine"): 1.12,
    ("horizontal_press", "machine", "dumbbell"): 0.88,
    ("incline_press", "barbell", "dumbbell"): 0.82,
    ("incline_press", "dumbbell", "barbell"): 1.20,
    ("incline_press", "barbell", "machine"): 0.92,
    ("incline_press", "machine", "barbell"): 1.06,
    ("incline_press", "dumbbell", "machine"): 1.10,
    ("incline_press", "machine", "dumbbell"): 0.88,
    ("vertical_press", "barbell", "dumbbell"): 0.78,
    ("vertical_press", "dumbbell", "barbell"): 1.24,
    ("vertical_press", "barbell", "machine"): 0.95,
    ("vertical_press", "machine", "barbell"): 1.02,
    ("vertical_press", "dumbbell", "machine"): 1.18,
    ("vertical_press", "machine", "dumbbell"): 0.82,
    ("chest_fly", "cable", "machine"): 1.65,
    ("chest_fly", "machine", "cable"): 0.58,
    ("chest_fly", "machine", "dumbbell"): 0.52,
    ("chest_fly", "dumbbell", "machine"): 1.80,
    ("chest_fly", "cable", "dumbbell"): 0.90,
    ("chest_fly", "dumbbell", "cable"): 1.05,
    ("horizontal_row", "barbell", "dumbbell"): 0.78,
    ("horizontal_row", "dumbbell", "barbell"): 1.22,
    ("horizontal_row", "barbell", "cable"): 0.88,
    ("horizontal_row", "cable", "barbell"): 1.12,
    ("horizontal_row", "barbell", "machine"): 0.95,
    ("horizontal_row", "machine", "barbell"): 1.04,
    ("horizontal_row", "cable", "dumbbell"): 0.86,
    ("horizontal_row", "dumbbell", "cable"): 1.12,
    ("horizontal_row", "cable", "machine"): 1.04,
    ("horizontal_row", "machine", "cable"): 0.94,
    ("horizontal_row", "machine", "dumbbell"): 0.84,
    ("horizontal_row", "dumbbell", "machine"): 1.15,
    ("vertical_pull", "cable", "machine"): 1.00,
    ("vertical_pull", "machine", "cable"): 1.00,
    ("squat_compound", "barbell", "machine"): 1.45,
    ("squat_compound", "machine", "barbell"): 0.68,
    ("squat_compound", "barbell", "dumbbell"): 0.42,
    ("squat_compound", "dumbbell", "barbell"): 2.00,
    ("squat_compound", "barbell", "kettlebell"): 0.36,
    ("squat_compound", "machine", "dumbbell"): 0.30,
    ("hip_hinge", "barbell", "dumbbell"): 0.72,
    ("hip_hinge", "dumbbell", "barbell"): 1.32,
    ("hip_hinge", "barbell", "kettlebell"): 0.45,
    ("hip_hinge", "barbell", "machine"): 0.95,
    ("hip_hinge", "dumbbell", "machine"): 1.25,
    ("bicep_curl", "barbell", "dumbbell"): 0.88,
    ("bicep_curl", "dumbbell", "barbell"): 1.12,
    ("bicep_curl", "barbell", "cable"): 0.92,
    ("bicep_curl", "cable", "barbell"): 1.08,
    ("bicep_curl", "dumbbell", "cable"): 1.02,
    ("bicep_curl", "cable", "dumbbell"): 0.96,
    ("bicep_curl", "dumbbell", "machine"): 1.02,
    ("bicep_curl", "machine", "dumbbell"): 0.96,
    ("bicep_curl", "barbell", "machine"): 0.95,
    ("bicep_curl", "machine", "barbell"): 1.05,
    ("tricep_extension", "cable", "dumbbell"): 0.80,
    ("tricep_extension", "dumbbell", "cable"): 1.20,
    ("tricep_extension", "barbell", "cable"): 1.05,
    ("tricep_extension", "cable", "barbell"): 0.92,
    ("tricep_extension", "barbell", "dumbbell"): 0.82,
    ("tricep_extension", "dumbbell", "barbell"): 1.18,
    ("lateral_raise", "dumbbell", "cable"): 0.85,
    ("lateral_raise", "cable", "dumbbell"): 1.15,
    ("lateral_raise", "dumbbell", "machine"): 1.75,
    ("lateral_raise", "machine", "dumbbell"): 0.55,
    ("rear_delt", "machine", "dumbbell"): 0.55,
    ("rear_delt", "dumbbell", "machine"): 1.75,
    ("rear_delt", "machine", "cable"): 0.65,
    ("rear_delt", "cable", "machine"): 1.50,
    ("rear_delt", "cable", "dumbbell"): 0.95,
    ("rear_delt", "dumbbell", "cable"): 1.05,
}

GENERIC_EQUIPMENT_RATIOS: dict[tuple[str, str], float] = {
    ("barbell", "dumbbell"): 0.80,
    ("dumbbell", "barbell"): 1.20,
    ("barbell", "machine"): 0.95,
    ("machine", "barbell"): 1.02,
    ("barbell", "cable"): 0.88,
    ("cable", "barbell"): 1.10,
    ("dumbbell", "machine"): 1.12,
    ("machine", "dumbbell"): 0.86,
    ("dumbbell", "cable"): 1.05,
    ("cable", "dumbbell"): 0.92,
    ("cable", "machine"): 1.05,
    ("machine", "cable"): 0.92,
}


@dataclass(frozen=True)
class GymEquipmentProfile:
    max_dumbbell_kg: float | None = None
    dumbbell_step: float | None = None
    barbell_step: float | None = None
    machine_step: float | None = None
    step_unit: str = "kg"


@dataclass(frozen=True)
class ExercisePerformance:
    template_id: str
    weighted_e1rm_kg: float
    last_weight_kg: float
    last_reps: int
    days_ago: int
    session_count: int


@dataclass(frozen=True)
class CalibratedSwap:
    backup: ExerciseInfo
    tier: str  # "direct" | "estimated" | "uncalibrated" | "custom"
    recommended_weight_kg: float | None
    display_weight: float | None
    unit: str
    per_hand: bool
    rep_range_label: str
    confidence_label: str
    explanation: str
    score: float
    reasons: tuple[str, ...]
    is_pinned: bool = False
    capped_at_max: bool = False


def epley_e1rm(weight_kg: float, reps: int) -> float:
    capped_reps = max(1, min(reps, 20))
    if capped_reps == 1:
        return weight_kg
    return weight_kg * (1.0 + capped_reps / 30.0)


def project_weight_from_e1rm(e1rm_kg: float, target_reps: float) -> float:
    reps = max(1.0, min(target_reps, 20.0))
    if reps <= 1.0:
        return e1rm_kg
    return e1rm_kg / (1.0 + reps / 30.0)


def _resolve_step(
    raw_display: float,
    unit: str,
    equipment: str,
    *,
    is_bilateral_pair: bool = False,
    gym_profile: GymEquipmentProfile | None = None,
) -> float:
    eq = equipment.lower()
    if gym_profile and gym_profile.step_unit == unit:
        if eq == "dumbbell" and gym_profile.dumbbell_step and gym_profile.dumbbell_step > 0:
            return gym_profile.dumbbell_step * (2.0 if is_bilateral_pair else 1.0)
        if (
            eq in {"barbell", "plates"}
            and gym_profile.barbell_step
            and gym_profile.barbell_step > 0
        ):
            return gym_profile.barbell_step
        if eq in {"machine", "cable"} and gym_profile.machine_step and gym_profile.machine_step > 0:
            return gym_profile.machine_step

    if unit == "lbs":
        if eq == "dumbbell" and is_bilateral_pair:
            return 10.0 if raw_display >= 50 else 5.0
        if eq == "dumbbell" and raw_display < 25:
            return 2.5
        if eq in {"barbell", "machine", "cable", "dumbbell", "kettlebell", "plates"}:
            return 5.0
        return 2.5

    if eq == "kettlebell":
        return 4.0
    if eq == "dumbbell":
        # Round bilateral dumbbell combined totals to multiples of 4 kg (2 kg per dumbbell).
        return 4.0 if is_bilateral_pair else 2.0
    if eq in {"machine", "cable"} and raw_display >= 40:
        return 5.0
    return 2.5


def round_to_equipment_increment(
    weight_kg: float,
    unit: str,
    equipment: str,
    *,
    is_bilateral_pair: bool = False,
    gym_profile: GymEquipmentProfile | None = None,
    floor_cap: bool = False,
) -> tuple[float, float]:
    """Round weight to realistic gym increments in user's unit and return (display, kg)."""
    raw = weight_kg * KG_TO_LBS if unit == "lbs" else weight_kg
    step = _resolve_step(
        raw,
        unit,
        equipment,
        is_bilateral_pair=is_bilateral_pair,
        gym_profile=gym_profile,
    )
    snapped = math.floor((raw + 1e-6) / step) * step if floor_cap else round(raw / step) * step
    rounded = max(step, snapped)
    if unit == "lbs":
        return round(rounded, 2), round(rounded / KG_TO_LBS, 2)
    return round(rounded, 2), round(rounded, 2)


def _apply_dumbbell_max_cap(
    *,
    disp: float,
    kg: float,
    e1rm_kg: float,
    target_reps_lo: int,
    target_reps_hi: int,
    rep_range_label: str,
    unit: str,
    per_hand: bool,
    gym_profile: GymEquipmentProfile | None,
) -> tuple[float, float, str, bool, str]:
    """Cap dumbbell swaps at the user's heaviest dumbbell and adjust reps to match effort."""
    if not gym_profile or not gym_profile.max_dumbbell_kg or gym_profile.max_dumbbell_kg <= 0:
        return disp, kg, rep_range_label, False, ""

    max_total_kg = gym_profile.max_dumbbell_kg * (2.0 if per_hand else 1.0)
    if kg <= max_total_kg + 1e-6:
        return disp, kg, rep_range_label, False, ""

    capped_disp, capped_kg = round_to_equipment_increment(
        max_total_kg,
        unit,
        "dumbbell",
        is_bilateral_pair=per_hand,
        gym_profile=gym_profile,
        floor_cap=True,
    )
    # Never exceed the exact configured ceiling even if minimum step is larger.
    if capped_kg > max_total_kg + 1e-6:
        capped_kg = round(max_total_kg, 2)
        capped_disp = round(
            max_total_kg * KG_TO_LBS if unit == "lbs" else max_total_kg,
            1,
        )

    adjusted_reps = rep_range_label
    if capped_kg > 0 and e1rm_kg > capped_kg:
        est_reps = round(30.0 * (e1rm_kg / capped_kg - 1.0))
        if est_reps >= 20:
            adjusted_reps = "15-20+"
        else:
            hi = max(target_reps_hi + 1, min(20, est_reps))
            lo = max(target_reps_lo + 1, hi - 2) if target_reps_lo < target_reps_hi else hi
            adjusted_reps = str(hi) if lo >= hi else f"{lo}-{hi}"

    max_hand_disp = round(
        gym_profile.max_dumbbell_kg * KG_TO_LBS if unit == "lbs" else gym_profile.max_dumbbell_kg,
        1,
    )
    note = (
        f" Capped at your gym's {max_hand_disp:g} {unit}/hand dumbbell max; "
        "reps increased to match effort."
    )
    return capped_disp, capped_kg, adjusted_reps, True, note


def format_days_ago(days: int) -> str:
    if days <= 0:
        return "today"
    if days == 1:
        return "1d ago"
    if days < 14:
        return f"{days}d ago"
    weeks = max(2, round(days / 7))
    if weeks < 8:
        return f"{weeks}w ago"
    months = max(2, round(days / 30))
    return f"{months}mo ago"


def build_performance_map(
    workouts: list[dict[str, Any]],
    *,
    now: datetime | None = None,
) -> dict[str, ExercisePerformance]:
    """Compute time-decayed e1RM and recency stats per exercise using Polars."""
    ref_now = now or datetime.now(timezone.utc)
    rows: list[dict[str, Any]] = []

    for w in workouts:
        start_time = w.get("start_time")
        if isinstance(start_time, str):
            try:
                dt = datetime.fromisoformat(start_time)
            except ValueError:
                dt = ref_now
        elif isinstance(start_time, datetime):
            dt = start_time
        else:
            dt = ref_now
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)

        age_days = max(0.0, (ref_now - dt).total_seconds() / 86400.0)
        days_ago = int(age_days)
        exercises = w.get("exercises")
        if isinstance(exercises, str):
            exercises = json.loads(exercises)
        if not isinstance(exercises, list):
            continue

        for ex in exercises:
            tid = str(ex.get("exercise_template_id") or "")
            if not tid:
                continue
            for s in ex.get("sets") or []:
                set_type = str(s.get("type") or "normal").lower()
                if set_type == "warmup":
                    continue
                weight = s.get("weight_kg")
                reps = s.get("reps")
                if weight is None or reps is None:
                    continue
                try:
                    w_val = float(weight)
                    r_val = int(reps)
                except TypeError, ValueError:
                    continue
                if w_val <= 0 or r_val <= 0:
                    continue
                rows.append(
                    {
                        "workout_id": str(w.get("workout_id") or w.get("id") or ""),
                        "template_id": tid,
                        "age_days": age_days,
                        "days_ago": days_ago,
                        "weight_kg": w_val,
                        "reps": r_val,
                        "e1rm_kg": epley_e1rm(w_val, r_val),
                    }
                )

    if not rows:
        return {}

    df = pl.DataFrame(rows)

    per_session = (
        df.sort(["template_id", "age_days", "e1rm_kg"], descending=[False, False, True])
        .group_by(["template_id", "workout_id", "age_days", "days_ago"])
        .agg(
            pl.col("e1rm_kg").max().alias("session_e1rm_kg"),
            pl.col("weight_kg").first().alias("top_weight_kg"),
            pl.col("reps").first().alias("top_reps"),
        )
        .with_columns((0.5 ** (pl.col("age_days") / DECAY_HALF_LIFE_DAYS)).alias("decay_w"))
    )

    summary = (
        per_session.sort(["template_id", "age_days"])
        .group_by("template_id")
        .agg(
            ((pl.col("session_e1rm_kg") * pl.col("decay_w")).sum() / pl.col("decay_w").sum()).alias(
                "weighted_e1rm_kg"
            ),
            pl.col("top_weight_kg").first().alias("last_weight_kg"),
            pl.col("top_reps").first().alias("last_reps"),
            pl.col("days_ago").min().alias("days_ago"),
            pl.len().alias("session_count"),
        )
    )

    result: dict[str, ExercisePerformance] = {}
    for row in summary.iter_rows(named=True):
        result[row["template_id"]] = ExercisePerformance(
            template_id=row["template_id"],
            weighted_e1rm_kg=round(float(row["weighted_e1rm_kg"]), 2),
            last_weight_kg=round(float(row["last_weight_kg"]), 2),
            last_reps=int(row["last_reps"]),
            days_ago=int(row["days_ago"]),
            session_count=int(row["session_count"]),
        )
    return result


def extract_routine_rep_target(exercise_dict: dict[str, Any]) -> tuple[int, int, str]:
    """Infer target working rep range from a routine exercise's sets, ignoring outlier singles."""
    explicit_ranges: list[tuple[int, int]] = []
    single_reps: list[int] = []

    for s in exercise_dict.get("sets") or []:
        if str(s.get("type") or "normal").lower() == "warmup":
            continue
        rep_range = s.get("rep_range")
        if isinstance(rep_range, dict):
            start = rep_range.get("start")
            end = rep_range.get("end")
            if isinstance(start, int) and isinstance(end, int) and start > 0 and end > 0:
                explicit_ranges.append((min(start, end), max(start, end)))
        elif isinstance(s.get("reps"), int) and s["reps"] > 0:
            single_reps.append(int(s["reps"]))

    if explicit_ranges:
        lo, hi = Counter(explicit_ranges).most_common(1)[0][0]
        return lo, hi, str(lo) if lo == hi else f"{lo}-{hi}"

    if not single_reps:
        return 8, 10, "8-10"

    single_reps.sort()
    lo, hi = single_reps[0], single_reps[-1]
    if hi - lo > 4 and len(single_reps) >= 3:
        # Drop extreme warm-up or heavy-single outliers when most working sets cluster together.
        trimmed = single_reps[1:-1] if len(single_reps) >= 4 else single_reps[1:]
        lo, hi = min(trimmed), max(trimmed)

    if lo == hi:
        return lo, hi, str(lo)
    return lo, hi, f"{lo}-{hi}"


def _lookup_transfer_ratio(pattern: str, src: ExerciseInfo, dst: ExerciseInfo) -> float | None:
    src_eq = infer_effective_equipment(src.title, src.equipment)
    dst_eq = infer_effective_equipment(dst.title, dst.equipment)
    if dst_eq in {"none", "resistance_band", "suspension"}:
        return None
    if src.is_weighted_bodyweight or dst.is_weighted_bodyweight:
        return None
    if src_eq == dst_eq:
        return 0.95

    ratio = TRANSFER_RATIOS.get((pattern, src_eq, dst_eq))
    if ratio is None:
        ratio = GENERIC_EQUIPMENT_RATIOS.get((src_eq, dst_eq))
    if ratio is None:
        return None

    # Adjust when converting between a bilateral pair (combined weight) and a single-arm DB lift.
    src_single_db = src_eq == "dumbbell" and not src.is_per_hand
    dst_single_db = dst_eq == "dumbbell" and not dst.is_per_hand
    if dst_single_db and not src_single_db and pattern != "squat_compound":
        ratio *= 0.5
    elif src_single_db and not dst_single_db:
        ratio *= 1.8

    return ratio


def calibrate_swap(
    primary: ExerciseInfo,
    backup: ExerciseInfo,
    *,
    perf_map: dict[str, ExercisePerformance],
    catalog_by_id: dict[str, ExerciseInfo],
    target_reps_lo: int,
    target_reps_hi: int,
    rep_range_label: str,
    unit: str,
    score: float,
    reasons: list[str],
    custom_weight_kg: float | None = None,
    custom_rep_range: str | None = None,
    is_pinned: bool = False,
    gym_profile: GymEquipmentProfile | None = None,
) -> CalibratedSwap:
    """Calculate personalized working weight for a backup exercise with clear confidence tier."""
    final_rep_label = custom_rep_range or rep_range_label
    mid_reps = (target_reps_lo + target_reps_hi) / 2.0
    per_hand = backup.is_per_hand
    backup_eq = infer_effective_equipment(backup.title, backup.equipment)

    if custom_weight_kg is not None and custom_weight_kg > 0:
        disp = (
            round(custom_weight_kg * KG_TO_LBS, 1) if unit == "lbs" else round(custom_weight_kg, 1)
        )
        kg = round(custom_weight_kg, 2)
        return CalibratedSwap(
            backup=backup,
            tier="custom",
            recommended_weight_kg=kg,
            display_weight=disp,
            unit=unit,
            per_hand=per_hand,
            rep_range_label=final_rep_label,
            confidence_label="custom",
            explanation="Using your custom locked working weight.",
            score=score,
            reasons=tuple(reasons),
            is_pinned=is_pinned,
        )

    backup_type = (backup.exercise_type or "").lower()
    if backup_eq == "none" or backup_type in NON_WEIGHTED_EXERCISE_TYPES:
        is_timed = backup_type in TIMED_EXERCISE_TYPES
        return CalibratedSwap(
            backup=backup,
            tier="direct" if backup.template_id in perf_map else "uncalibrated",
            recommended_weight_kg=None,
            display_weight=None,
            unit=unit,
            per_hand=False,
            rep_range_label=final_rep_label,
            confidence_label="timed" if is_timed else "bodyweight",
            explanation=(
                "Timed movement; match duration or effort."
                if is_timed
                else "Bodyweight movement; match rep target or RPE."
            ),
            score=score,
            reasons=tuple(reasons),
            is_pinned=is_pinned,
        )

    # Tier 1: Direct recent history on the backup exercise itself.
    direct_perf = perf_map.get(backup.template_id)
    if direct_perf and direct_perf.days_ago <= DIRECT_HISTORY_MAX_DAYS:
        projected_kg = project_weight_from_e1rm(direct_perf.weighted_e1rm_kg, mid_reps)
        disp, kg = round_to_equipment_increment(
            projected_kg,
            unit,
            backup_eq,
            is_bilateral_pair=per_hand,
            gym_profile=gym_profile,
        )
        capped = False
        cap_note = ""
        tier_rep_label = final_rep_label
        if backup_eq == "dumbbell" and not custom_rep_range:
            disp, kg, tier_rep_label, capped, cap_note = _apply_dumbbell_max_cap(
                disp=disp,
                kg=kg,
                e1rm_kg=direct_perf.weighted_e1rm_kg,
                target_reps_lo=target_reps_lo,
                target_reps_hi=target_reps_hi,
                rep_range_label=final_rep_label,
                unit=unit,
                per_hand=per_hand,
                gym_profile=gym_profile,
            )
        when = format_days_ago(direct_perf.days_ago)
        last_disp = round(direct_perf.last_weight_kg * (KG_TO_LBS if unit == "lbs" else 1.0), 1)
        return CalibratedSwap(
            backup=backup,
            tier="direct",
            recommended_weight_kg=kg,
            display_weight=disp,
            unit=unit,
            per_hand=per_hand,
            rep_range_label=tier_rep_label,
            confidence_label=f"logged {when}",
            explanation=(
                f"Calibrated from {direct_perf.session_count} logged session(s) "
                f"(last: {last_disp:g} {unit} x {direct_perf.last_reps}, {when}).{cap_note}"
            ),
            score=score,
            reasons=tuple(reasons),
            is_pinned=is_pinned,
            capped_at_max=capped,
        )

    # Tier 2: Biomechanical transfer from primary lift or another logged same-pattern lift.
    source_candidates: list[tuple[ExerciseInfo, ExercisePerformance]] = []
    if primary.template_id in perf_map and not primary.is_weighted_bodyweight:
        source_candidates.append((primary, perf_map[primary.template_id]))
    for tid, perf in perf_map.items():
        if tid in {primary.template_id, backup.template_id}:
            continue
        info = catalog_by_id.get(tid)
        if (
            info
            and not info.is_weighted_bodyweight
            and info.pattern == backup.pattern
            and perf.days_ago <= DIRECT_HISTORY_MAX_DAYS
        ):
            source_candidates.append((info, perf))

    for src_info, src_perf in source_candidates:
        ratio = _lookup_transfer_ratio(backup.pattern, src_info, backup)
        if ratio is None:
            continue
        est_e1rm_kg = src_perf.weighted_e1rm_kg * ratio * 0.94
        projected_kg = project_weight_from_e1rm(est_e1rm_kg, mid_reps)
        if math.isnan(projected_kg) or projected_kg <= 0:
            continue
        disp, kg = round_to_equipment_increment(
            projected_kg,
            unit,
            backup_eq,
            is_bilateral_pair=per_hand,
            gym_profile=gym_profile,
        )
        capped = False
        cap_note = ""
        tier_rep_label = final_rep_label
        if backup_eq == "dumbbell" and not custom_rep_range:
            disp, kg, tier_rep_label, capped, cap_note = _apply_dumbbell_max_cap(
                disp=disp,
                kg=kg,
                e1rm_kg=est_e1rm_kg,
                target_reps_lo=target_reps_lo,
                target_reps_hi=target_reps_hi,
                rep_range_label=final_rep_label,
                unit=unit,
                per_hand=per_hand,
                gym_profile=gym_profile,
            )
        src_disp = round(src_perf.last_weight_kg * (KG_TO_LBS if unit == "lbs" else 1.0), 1)
        return CalibratedSwap(
            backup=backup,
            tier="estimated",
            recommended_weight_kg=kg,
            display_weight=disp,
            unit=unit,
            per_hand=per_hand,
            rep_range_label=tier_rep_label,
            confidence_label="est.",
            explanation=(
                f"Estimated from {src_info.title} ({src_disp:g} {unit} x {src_perf.last_reps}) "
                f"using a {ratio:.2f}x transfer ratio with a familiarity buffer.{cap_note}"
            ),
            score=score,
            reasons=tuple(reasons),
            is_pinned=is_pinned,
            capped_at_max=capped,
        )

    # Tier 3: Uncalibrated movement match.
    return CalibratedSwap(
        backup=backup,
        tier="uncalibrated",
        recommended_weight_kg=None,
        display_weight=None,
        unit=unit,
        per_hand=per_hand,
        rep_range_label=final_rep_label,
        confidence_label="start light",
        explanation="No recent history for this movement pattern yet; log once to auto-calibrate.",
        score=score,
        reasons=tuple(reasons),
        is_pinned=is_pinned,
    )

import json
import math
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import polars as pl

from app.engine.taxonomy import ExerciseInfo, normalize_equipment

KG_TO_LBS = 2.20462262185
DIRECT_HISTORY_MAX_DAYS = 180
DECAY_HALF_LIFE_DAYS = 90.0

# Evidence-based working-weight transfer ratios (Hevy weight convention: per-hand for bilateral DB).
TRANSFER_RATIOS: dict[tuple[str, str, str], float] = {
    ("horizontal_press", "barbell", "dumbbell"): 0.39,
    ("horizontal_press", "dumbbell", "barbell"): 2.50,
    ("horizontal_press", "barbell", "machine"): 0.88,
    ("horizontal_press", "machine", "barbell"): 1.10,
    ("horizontal_press", "barbell", "cable"): 0.32,
    ("horizontal_press", "dumbbell", "machine"): 2.20,
    ("horizontal_press", "machine", "dumbbell"): 0.44,
    ("incline_press", "barbell", "dumbbell"): 0.40,
    ("incline_press", "dumbbell", "barbell"): 2.45,
    ("incline_press", "barbell", "machine"): 0.90,
    ("incline_press", "machine", "barbell"): 1.08,
    ("incline_press", "dumbbell", "machine"): 2.20,
    ("incline_press", "machine", "dumbbell"): 0.44,
    ("vertical_press", "barbell", "dumbbell"): 0.38,
    ("vertical_press", "dumbbell", "barbell"): 2.55,
    ("vertical_press", "barbell", "machine"): 0.95,
    ("vertical_press", "machine", "barbell"): 1.02,
    ("vertical_press", "dumbbell", "machine"): 2.40,
    ("vertical_press", "machine", "dumbbell"): 0.40,
    ("chest_fly", "cable", "machine"): 1.85,
    ("chest_fly", "machine", "cable"): 0.50,
    ("chest_fly", "machine", "dumbbell"): 0.32,
    ("chest_fly", "dumbbell", "machine"): 2.90,
    ("chest_fly", "cable", "dumbbell"): 0.65,
    ("chest_fly", "dumbbell", "cable"): 1.45,
    ("horizontal_row", "barbell", "dumbbell"): 0.38,
    ("horizontal_row", "dumbbell", "barbell"): 2.55,
    ("horizontal_row", "barbell", "cable"): 0.85,
    ("horizontal_row", "cable", "barbell"): 1.15,
    ("horizontal_row", "barbell", "machine"): 0.92,
    ("horizontal_row", "machine", "barbell"): 1.05,
    ("horizontal_row", "cable", "dumbbell"): 0.44,
    ("horizontal_row", "dumbbell", "cable"): 2.20,
    ("horizontal_row", "cable", "machine"): 1.05,
    ("horizontal_row", "machine", "cable"): 0.92,
    ("horizontal_row", "machine", "dumbbell"): 0.42,
    ("horizontal_row", "dumbbell", "machine"): 2.30,
    ("vertical_pull", "cable", "machine"): 0.98,
    ("vertical_pull", "machine", "cable"): 1.00,
    ("squat_compound", "barbell", "machine"): 1.35,
    ("squat_compound", "machine", "barbell"): 0.72,
    ("squat_compound", "barbell", "dumbbell"): 0.34,
    ("squat_compound", "dumbbell", "barbell"): 2.75,
    ("squat_compound", "barbell", "kettlebell"): 0.34,
    ("squat_compound", "machine", "dumbbell"): 0.26,
    ("hip_hinge", "barbell", "dumbbell"): 0.35,
    ("hip_hinge", "dumbbell", "barbell"): 2.75,
    ("hip_hinge", "barbell", "kettlebell"): 0.36,
    ("hip_hinge", "barbell", "machine"): 0.85,
    ("bicep_curl", "barbell", "dumbbell"): 0.44,
    ("bicep_curl", "dumbbell", "barbell"): 2.20,
    ("bicep_curl", "barbell", "cable"): 0.88,
    ("bicep_curl", "cable", "barbell"): 1.10,
    ("bicep_curl", "dumbbell", "cable"): 1.95,
    ("bicep_curl", "cable", "dumbbell"): 0.50,
    ("bicep_curl", "dumbbell", "machine"): 1.95,
    ("bicep_curl", "machine", "dumbbell"): 0.50,
    ("tricep_extension", "cable", "dumbbell"): 0.42,
    ("tricep_extension", "dumbbell", "cable"): 2.30,
    ("tricep_extension", "barbell", "cable"): 1.05,
    ("tricep_extension", "cable", "barbell"): 0.92,
    ("tricep_extension", "barbell", "dumbbell"): 0.42,
    ("tricep_extension", "dumbbell", "barbell"): 2.30,
    ("lateral_raise", "dumbbell", "cable"): 0.85,
    ("lateral_raise", "cable", "dumbbell"): 1.15,
    ("lateral_raise", "dumbbell", "machine"): 2.60,
    ("lateral_raise", "machine", "dumbbell"): 0.38,
}

GENERIC_EQUIPMENT_RATIOS: dict[tuple[str, str], float] = {
    ("barbell", "dumbbell"): 0.40,
    ("dumbbell", "barbell"): 2.40,
    ("barbell", "machine"): 0.95,
    ("machine", "barbell"): 1.02,
    ("barbell", "cable"): 0.85,
    ("cable", "barbell"): 1.12,
    ("dumbbell", "machine"): 2.25,
    ("machine", "dumbbell"): 0.43,
    ("dumbbell", "cable"): 2.00,
    ("cable", "dumbbell"): 0.46,
    ("cable", "machine"): 1.05,
    ("machine", "cable"): 0.92,
}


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


def round_to_equipment_increment(
    weight_kg: float, unit: str, equipment: str
) -> tuple[float, float]:
    """Round weight to realistic gym increments in user's unit and return (display, kg)."""
    eq = normalize_equipment(equipment)
    if unit == "lbs":
        raw = weight_kg * KG_TO_LBS
        if eq == "dumbbell" and raw < 25:
            step = 2.5
        elif eq in {"barbell", "machine", "cable", "dumbbell", "kettlebell", "plates"}:
            step = 5.0
        else:
            step = 2.5
        rounded = max(step, round(raw / step) * step)
        return round(rounded, 1), round(rounded / KG_TO_LBS, 2)

    if eq == "kettlebell":
        step = 4.0
    elif eq == "dumbbell":
        step = 2.0
    elif eq in {"machine", "cable"} and weight_kg >= 40:
        step = 5.0
    else:
        step = 2.5
    rounded = max(step, round(weight_kg / step) * step)
    return round(rounded, 1), round(rounded, 2)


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
    ref_now = now or datetime.now(UTC)
    rows: list[dict[str, Any]] = []

    for w in workouts:
        start_time = w.get("start_time")
        if isinstance(start_time, str):
            try:
                dt = datetime.fromisoformat(start_time.replace("Z", "+00:00"))
            except ValueError:
                dt = ref_now
        elif isinstance(start_time, datetime):
            dt = start_time
        else:
            dt = ref_now
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=UTC)

        days_ago = max(0, int((ref_now - dt).total_seconds() // 86400))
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
                except (TypeError, ValueError):
                    continue
                if w_val <= 0 or r_val <= 0:
                    continue
                rows.append(
                    {
                        "workout_id": str(w.get("workout_id") or w.get("id") or ""),
                        "template_id": tid,
                        "days_ago": days_ago,
                        "weight_kg": w_val,
                        "reps": r_val,
                        "e1rm_kg": epley_e1rm(w_val, r_val),
                    }
                )

    if not rows:
        return {}

    df = pl.DataFrame(rows)

    # Take top working set per workout session so backoff sets don't dilute strength estimates.
    per_session = (
        df.sort(["template_id", "days_ago", "e1rm_kg"], descending=[False, False, True])
        .group_by(["template_id", "workout_id", "days_ago"])
        .agg(
            pl.col("e1rm_kg").max().alias("session_e1rm_kg"),
            pl.col("weight_kg").first().alias("top_weight_kg"),
            pl.col("reps").first().alias("top_reps"),
        )
        .with_columns(
            (0.5 ** (pl.col("days_ago").cast(pl.Float64) / DECAY_HALF_LIFE_DAYS)).alias("decay_w")
        )
    )

    summary = (
        per_session.sort(["template_id", "days_ago"])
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
    """Infer target working rep range from a routine exercise's sets."""
    reps_list: list[int] = []
    for s in exercise_dict.get("sets") or []:
        if str(s.get("type") or "normal").lower() == "warmup":
            continue
        rep_range = s.get("rep_range")
        if isinstance(rep_range, dict):
            start = rep_range.get("start")
            end = rep_range.get("end")
            if isinstance(start, int) and start > 0:
                reps_list.append(start)
            if isinstance(end, int) and end > 0:
                reps_list.append(end)
        elif isinstance(s.get("reps"), int) and s["reps"] > 0:
            reps_list.append(int(s["reps"]))

    if not reps_list:
        return 8, 10, "8-10"
    lo, hi = min(reps_list), max(reps_list)
    if lo == hi:
        return lo, hi, str(lo)
    return lo, hi, f"{lo}-{hi}"


def _lookup_transfer_ratio(pattern: str, src: ExerciseInfo, dst: ExerciseInfo) -> float | None:
    src_eq = normalize_equipment(src.equipment)
    dst_eq = normalize_equipment(dst.equipment)
    if dst_eq == "none":
        return None
    if src_eq == dst_eq:
        return 0.95
    ratio = TRANSFER_RATIOS.get((pattern, src_eq, dst_eq))
    if ratio is not None:
        return ratio
    # Adjust if a single-implement DB exercise (like Goblet Squat) is involved.
    if dst_eq == "dumbbell" and not dst.is_per_hand and src_eq == "barbell":
        return 0.35
    return GENERIC_EQUIPMENT_RATIOS.get((src_eq, dst_eq))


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
) -> CalibratedSwap:
    """Calculate personalized working weight for a backup exercise with clear confidence tier."""
    final_rep_label = custom_rep_range or rep_range_label
    mid_reps = (target_reps_lo + target_reps_hi) / 2.0
    per_hand = backup.is_per_hand

    if custom_weight_kg is not None and custom_weight_kg > 0:
        disp, kg = round_to_equipment_increment(custom_weight_kg, unit, backup.equipment)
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

    if normalize_equipment(backup.equipment) == "none":
        return CalibratedSwap(
            backup=backup,
            tier="direct" if backup.template_id in perf_map else "uncalibrated",
            recommended_weight_kg=None,
            display_weight=None,
            unit=unit,
            per_hand=False,
            rep_range_label=final_rep_label,
            confidence_label="bodyweight",
            explanation="Bodyweight movement; match rep target or RPE.",
            score=score,
            reasons=tuple(reasons),
            is_pinned=is_pinned,
        )

    # Tier 1: Direct recent history on the backup exercise itself.
    direct_perf = perf_map.get(backup.template_id)
    if direct_perf and direct_perf.days_ago <= DIRECT_HISTORY_MAX_DAYS:
        projected_kg = project_weight_from_e1rm(direct_perf.weighted_e1rm_kg, mid_reps)
        disp, kg = round_to_equipment_increment(projected_kg, unit, backup.equipment)
        when = format_days_ago(direct_perf.days_ago)
        last_disp = round(direct_perf.last_weight_kg * (KG_TO_LBS if unit == "lbs" else 1.0), 1)
        return CalibratedSwap(
            backup=backup,
            tier="direct",
            recommended_weight_kg=kg,
            display_weight=disp,
            unit=unit,
            per_hand=per_hand,
            rep_range_label=final_rep_label,
            confidence_label=f"logged {when}",
            explanation=(
                f"Calibrated from {direct_perf.session_count} logged session(s) "
                f"(last: {last_disp:g} {unit} x {direct_perf.last_reps}, {when})."
            ),
            score=score,
            reasons=tuple(reasons),
            is_pinned=is_pinned,
        )

    # Tier 2: Biomechanical transfer from primary lift or another logged same-pattern lift.
    source_candidates: list[tuple[ExerciseInfo, ExercisePerformance]] = []
    if primary.template_id in perf_map:
        source_candidates.append((primary, perf_map[primary.template_id]))
    for tid, perf in perf_map.items():
        if tid in {primary.template_id, backup.template_id}:
            continue
        info = catalog_by_id.get(tid)
        if info and info.pattern == backup.pattern and perf.days_ago <= DIRECT_HISTORY_MAX_DAYS:
            source_candidates.append((info, perf))

    for src_info, src_perf in source_candidates:
        ratio = _lookup_transfer_ratio(backup.pattern, src_info, backup)
        if ratio is None:
            continue
        # Slight conservative factor (0.94) when unfamiliar with the backup movement.
        est_e1rm_kg = src_perf.weighted_e1rm_kg * ratio * 0.94
        projected_kg = project_weight_from_e1rm(est_e1rm_kg, mid_reps)
        if math.isnan(projected_kg) or projected_kg <= 0:
            continue
        disp, kg = round_to_equipment_increment(projected_kg, unit, backup.equipment)
        src_disp = round(src_perf.last_weight_kg * (KG_TO_LBS if unit == "lbs" else 1.0), 1)
        return CalibratedSwap(
            backup=backup,
            tier="estimated",
            recommended_weight_kg=kg,
            display_weight=disp,
            unit=unit,
            per_hand=per_hand,
            rep_range_label=final_rep_label,
            confidence_label="est.",
            explanation=(
                f"Estimated from {src_info.title} ({src_disp:g} {unit} x {src_perf.last_reps}) "
                f"using a {ratio:.2f}x transfer ratio with a conservative familiarity buffer."
            ),
            score=score,
            reasons=tuple(reasons),
            is_pinned=is_pinned,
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

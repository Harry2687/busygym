from datetime import UTC, datetime, timedelta

from app.engine.calibration import (
    build_performance_map,
    calibrate_swap,
    round_to_equipment_increment,
)
from app.engine.forker import build_forked_routine
from app.engine.notes import (
    BLOCK_END,
    BLOCK_START,
    build_note_diff,
    format_swap_block,
    merge_pinned_note,
    strip_busygym_block,
)
from app.engine.taxonomy import (
    ExerciseInfo,
    classify_movement_pattern,
    is_per_hand_exercise,
    rank_backup_candidates,
)


def _sample_catalog() -> list[ExerciseInfo]:
    return [
        ExerciseInfo(
            "bb_bench", "Bench Press (Barbell)", "weight_reps", "chest", ("triceps",), "barbell"
        ),
        ExerciseInfo(
            "db_bench", "Bench Press (Dumbbell)", "weight_reps", "chest", ("triceps",), "dumbbell"
        ),
        ExerciseInfo(
            "mach_chest", "Chest Press (Machine)", "weight_reps", "chest", ("triceps",), "machine"
        ),
        ExerciseInfo("cable_fly", "Cable Fly Crossovers", "weight_reps", "chest", (), "cable"),
        ExerciseInfo(
            "bb_squat", "Squat (Barbell)", "weight_reps", "quadriceps", ("glutes",), "barbell"
        ),
        ExerciseInfo(
            "leg_ext", "Leg Extension (Machine)", "weight_reps", "quadriceps", (), "machine"
        ),
        ExerciseInfo(
            "goblet", "Goblet Squat", "weight_reps", "quadriceps", ("glutes",), "dumbbell"
        ),
    ]


def test_taxonomy_classification_and_per_hand():
    assert (
        classify_movement_pattern("Bench Press (Barbell)", "chest", "barbell") == "horizontal_press"
    )
    assert (
        classify_movement_pattern("Incline Bench Press (Dumbbell)", "chest", "dumbbell")
        == "incline_press"
    )
    assert classify_movement_pattern("Squat (Barbell)", "quadriceps", "barbell") == "squat_compound"
    assert (
        classify_movement_pattern("Leg Extension (Machine)", "quadriceps", "machine")
        == "knee_extension"
    )

    assert is_per_hand_exercise("Bench Press (Dumbbell)", "dumbbell") is True
    assert is_per_hand_exercise("Goblet Squat", "dumbbell") is False
    assert is_per_hand_exercise("Bench Press (Barbell)", "barbell") is False


def test_ranking_enforces_equipment_diversity():
    catalog = _sample_catalog()
    primary = catalog[0]
    ranked = rank_backup_candidates(
        primary,
        catalog,
        available_equipment={"barbell", "dumbbell", "machine", "cable"},
        logged_template_ids={"db_bench"},
        limit=3,
        diversify_top=2,
    )
    top_two_eq = {c.equipment for c, _, _ in ranked[:2]}
    assert "dumbbell" in top_two_eq
    assert "machine" in top_two_eq


def test_polars_calibration_tiers_and_warmup_exclusion():
    now = datetime(2026, 12, 25, 12, 0, tzinfo=UTC)
    workouts = [
        {
            "workout_id": "w1",
            "start_time": now - timedelta(days=5),
            "exercises": [
                {
                    "exercise_template_id": "bb_bench",
                    "sets": [
                        {"type": "warmup", "weight_kg": 40, "reps": 10},
                        {"type": "normal", "weight_kg": 80, "reps": 8},
                    ],
                },
                {
                    "exercise_template_id": "db_bench",
                    "sets": [{"type": "normal", "weight_kg": 30, "reps": 10}],
                },
            ],
        }
    ]
    perf = build_performance_map(workouts, now=now)
    assert perf["bb_bench"].last_weight_kg == 80.0
    assert perf["bb_bench"].days_ago == 5

    catalog = _sample_catalog()
    by_id = {c.template_id: c for c in catalog}

    direct = calibrate_swap(
        by_id["bb_bench"],
        by_id["db_bench"],
        perf_map=perf,
        catalog_by_id=by_id,
        target_reps_lo=8,
        target_reps_hi=10,
        rep_range_label="8-10",
        unit="kg",
        score=90.0,
        reasons=["Same pattern"],
    )
    assert direct.tier == "direct"
    assert direct.display_weight is not None and 28 <= direct.display_weight <= 34
    assert direct.per_hand is True

    estimated = calibrate_swap(
        by_id["bb_bench"],
        by_id["mach_chest"],
        perf_map=perf,
        catalog_by_id=by_id,
        target_reps_lo=8,
        target_reps_hi=10,
        rep_range_label="8-10",
        unit="kg",
        score=85.0,
        reasons=["Same pattern"],
    )
    assert estimated.tier == "estimated"
    assert estimated.display_weight is not None and estimated.display_weight > 50

    uncal = calibrate_swap(
        by_id["bb_squat"],
        by_id["goblet"],
        perf_map=perf,
        catalog_by_id=by_id,
        target_reps_lo=8,
        target_reps_hi=10,
        rep_range_label="8-10",
        unit="kg",
        score=80.0,
        reasons=["Same pattern"],
    )
    assert uncal.tier == "uncalibrated"
    assert uncal.display_weight is None


def test_rounding_increments():
    disp_kg, _ = round_to_equipment_increment(31.2, "kg", "dumbbell")
    assert disp_kg == 32.0
    disp_lb, _ = round_to_equipment_increment(60.0, "lbs", "barbell")
    assert disp_lb % 5.0 == 0


def test_non_destructive_pinned_notes_merge_and_strip():
    catalog = _sample_catalog()
    by_id = {c.template_id: c for c in catalog}
    swap = calibrate_swap(
        by_id["bb_bench"],
        by_id["db_bench"],
        perf_map={},
        catalog_by_id=by_id,
        target_reps_lo=8,
        target_reps_hi=10,
        rep_range_label="8-10",
        unit="kg",
        score=90.0,
        reasons=[],
        custom_weight_kg=30.0,
    )
    block = format_swap_block([swap])
    assert BLOCK_START in block and BLOCK_END in block

    personal = "Retract scapula, 1s pause on chest."
    merged = merge_pinned_note(personal, block)
    assert personal in merged
    assert block in merged

    # Idempotent re-merge keeps personal note once.
    re_merged = merge_pinned_note(merged, block)
    assert re_merged == merged

    diff = build_note_diff(
        exercise_template_id="bb_bench",
        exercise_title="Bench Press (Barbell)",
        existing_note_id="n1",
        existing_content=personal,
        proposed_content=merged,
    )
    assert diff.action == "update"
    assert diff.user_note_preserved is True

    assert strip_busygym_block(merged) == personal
    assert strip_busygym_block(block) == ""


def test_pinned_note_block_is_time_invariant_across_days():
    catalog = _sample_catalog()
    by_id = {c.template_id: c for c in catalog}
    workouts = [
        {
            "workout_id": "w1",
            "start_time": datetime(2026, 12, 20, 8, 0, tzinfo=UTC),
            "exercises": [
                {
                    "exercise_template_id": "db_bench",
                    "sets": [{"type": "normal", "weight_kg": 60, "reps": 10}],
                }
            ],
        },
        {
            "workout_id": "w2",
            "start_time": datetime(2026, 12, 24, 20, 0, tzinfo=UTC),
            "exercises": [
                {
                    "exercise_template_id": "db_bench",
                    "sets": [{"type": "normal", "weight_kg": 64, "reps": 10}],
                }
            ],
        },
    ]

    day1 = datetime(2026, 12, 25, 12, 0, tzinfo=UTC)
    day4 = datetime(2026, 12, 28, 16, 0, tzinfo=UTC)
    perf1 = build_performance_map(workouts, now=day1)
    perf4 = build_performance_map(workouts, now=day4)

    assert perf1["db_bench"].weighted_e1rm_kg == perf4["db_bench"].weighted_e1rm_kg

    swap1 = calibrate_swap(
        by_id["bb_bench"],
        by_id["db_bench"],
        perf_map=perf1,
        catalog_by_id=by_id,
        target_reps_lo=8,
        target_reps_hi=10,
        rep_range_label="8-10",
        unit="kg",
        score=90.0,
        reasons=["Same pattern"],
    )
    swap4 = calibrate_swap(
        by_id["bb_bench"],
        by_id["db_bench"],
        perf_map=perf4,
        catalog_by_id=by_id,
        target_reps_lo=8,
        target_reps_hi=10,
        rep_range_label="8-10",
        unit="kg",
        score=90.0,
        reasons=["Same pattern"],
    )

    # UI still shows relative recency, while synced pinned note stays time-invariant.
    assert swap1.confidence_label == "logged today"
    assert swap4.confidence_label == "logged 3d ago"

    block1 = format_swap_block([swap1])
    block4 = format_swap_block([swap4])
    assert "(logged)" in block1
    assert block1 == block4

    diff = build_note_diff(
        exercise_template_id="bb_bench",
        exercise_title="Bench Press (Barbell)",
        existing_note_id="n1",
        existing_content=block1,
        proposed_content=block4,
    )
    assert diff.action == "unchanged"


def test_equipment_outage_routine_forker():
    catalog = _sample_catalog()
    perf = build_performance_map(
        [
            {
                "workout_id": "w1",
                "start_time": datetime.now(UTC) - timedelta(days=3),
                "exercises": [
                    {
                        "exercise_template_id": "bb_bench",
                        "sets": [{"type": "normal", "weight_kg": 80, "reps": 8}],
                    }
                ],
            }
        ]
    )
    title, items, payload = build_forked_routine(
        routine_title="Push A",
        routine_exercises=[
            {
                "exercise_template_id": "bb_bench",
                "rest_seconds": 120,
                "sets": [{"type": "normal", "weight_kg": 80, "reps": 8}],
            },
            {
                "exercise_template_id": "cable_fly",
                "rest_seconds": 60,
                "sets": [{"type": "normal", "weight_kg": 15, "reps": 12}],
            },
        ],
        unavailable_equipment={"barbell"},
        user_available_equipment={"barbell", "dumbbell", "machine", "cable"},
        catalog=catalog,
        perf_map=perf,
        overrides_by_primary={},
        unit="kg",
    )
    assert "No Barbell" in title
    assert items[0].replaced is True
    assert items[0].final_equipment != "barbell"
    assert items[1].replaced is False
    assert len(payload["exercises"]) == 2


def test_forker_single_station_swap_keep_backup_selection_and_warmup_rounding():
    catalog = _sample_catalog()
    perf = build_performance_map(
        [
            {
                "workout_id": "w1",
                "start_time": datetime.now(UTC) - timedelta(days=3),
                "exercises": [
                    {
                        "exercise_template_id": "bb_bench",
                        "sets": [{"type": "normal", "weight_kg": 82.5, "reps": 8}],
                    }
                ],
            }
        ]
    )
    # Swap only Bench Press manually without blocking all barbells, and pick Machine Chest Press.
    title, items, payload = build_forked_routine(
        routine_title="Push A",
        routine_exercises=[
            {
                "exercise_template_id": "bb_bench",
                "rest_seconds": 120,
                "sets": [
                    {"type": "warmup", "weight_kg": 40, "reps": 10},
                    {"type": "normal", "weight_kg": 82.5, "reps": 8},
                ],
            },
            {
                "exercise_template_id": "bb_squat",
                "rest_seconds": 180,
                "sets": [{"type": "normal", "weight_kg": 100, "reps": 6}],
            },
        ],
        unavailable_equipment=set(),
        user_available_equipment={"barbell", "dumbbell", "machine", "cable"},
        catalog=catalog,
        perf_map=perf,
        overrides_by_primary={},
        unit="kg",
        swapped_template_ids={"bb_bench"},
        backup_selections={"bb_bench": "mach_chest"},
    )
    assert title == "Push A (1 Swapped)"
    assert items[0].replaced is True
    assert items[0].final_template_id == "mach_chest"
    assert items[1].replaced is False
    # Warmup set must be rounded to a realistic gym increment (multiple of 2.5 kg or 5 kg).
    warmup_weight = payload["exercises"][0]["sets"][0]["weight_kg"]
    assert warmup_weight is not None and (warmup_weight * 10) % 25 == 0

    # Forced keep overrides equipment outage block.
    _, kept_items, _ = build_forked_routine(
        routine_title="Push A",
        routine_exercises=[
            {
                "exercise_template_id": "bb_bench",
                "rest_seconds": 120,
                "sets": [{"type": "normal", "weight_kg": 82.5, "reps": 8}],
            }
        ],
        unavailable_equipment={"barbell"},
        user_available_equipment={"barbell", "dumbbell", "machine"},
        catalog=catalog,
        perf_map=perf,
        overrides_by_primary={},
        unit="kg",
        kept_template_ids={"bb_bench"},
    )
    assert kept_items[0].replaced is False

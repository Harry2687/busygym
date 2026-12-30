from datetime import UTC, datetime, timedelta

from app.engine.calibration import (
    GymEquipmentProfile,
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
    infer_effective_equipment,
    is_per_hand_exercise,
    is_same_station_conflict,
    normalize_base_exercise_name,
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


def test_same_station_and_bodyweight_bar_classification():
    # Hevy labels unassisted pull-ups and dips as 'machine'; BusyGym maps them to 'none'.
    assert infer_effective_equipment("Pull Up", "machine") == "none"
    assert infer_effective_equipment("Chin Up", "machine") == "none"
    assert infer_effective_equipment("Triceps Dip (Weighted)", "machine") == "none"
    assert infer_effective_equipment("Pull Up (Assisted)", "machine") == "machine"
    assert infer_effective_equipment("Seated Dip Machine", "machine") == "machine"

    lat_mach = ExerciseInfo(
        "lat_mach", "Lat Pulldown (Machine)", "weight_reps", "lats", ("biceps",), "machine"
    )
    lat_cable = ExerciseInfo(
        "lat_cable", "Lat Pulldown (Cable)", "weight_reps", "lats", ("biceps",), "cable"
    )
    pull_up = ExerciseInfo("pull_up", "Pull Up", "reps_only", "lats", ("biceps",), "none")
    neg_pull = ExerciseInfo(
        "neg_pull", "Negative Pull Up", "bodyweight_weighted", "lats", ("biceps",), "none"
    )
    db_row = ExerciseInfo("db_row", "Dumbbell Row", "weight_reps", "lats", ("biceps",), "dumbbell")
    assert is_same_station_conflict(lat_mach, lat_cable) is True

    ranked_lat = rank_backup_candidates(
        lat_mach,
        [lat_mach, lat_cable, pull_up, neg_pull, db_row],
        available_equipment={"barbell", "dumbbell", "machine", "cable", "none"},
        logged_template_ids={"lat_cable"},
        limit=4,
        diversify_top=2,
    )
    top_lat_titles = [c.title for c, _, _ in ranked_lat]
    assert "Lat Pulldown (Cable)" not in top_lat_titles
    assert top_lat_titles[0] == "Pull Up"
    assert top_lat_titles[1] == "Dumbbell Row"
    assert "Negative Pull Up" not in top_lat_titles[:2]

    dip_w = ExerciseInfo(
        "dip_w", "Triceps Dip (Weighted)", "bodyweight_weighted", "triceps", ("chest",), "none"
    )
    floor_dip = ExerciseInfo("floor_dip", "Floor Triceps Dip", "reps_only", "triceps", (), "none")
    dip_bw = ExerciseInfo("dip_bw", "Triceps Dip", "reps_only", "triceps", ("chest",), "none")
    dip_mach = ExerciseInfo(
        "dip_mach", "Seated Dip Machine", "weight_reps", "triceps", ("chest",), "machine"
    )
    oh_ext = ExerciseInfo(
        "oh_ext", "Overhead Triceps Extension (Cable)", "weight_reps", "triceps", (), "cable"
    )
    ranked_dip = rank_backup_candidates(
        dip_w,
        [dip_w, floor_dip, dip_bw, dip_mach, oh_ext],
        available_equipment={"barbell", "dumbbell", "machine", "cable", "none"},
        logged_template_ids={"oh_ext"},
        limit=4,
        diversify_top=2,
    )
    top_dip_titles = [c.title for c, _, _ in ranked_dip]
    assert "Floor Triceps Dip" not in top_dip_titles
    assert "Triceps Dip" not in top_dip_titles
    assert top_dip_titles[:2] == ["Seated Dip Machine", "Overhead Triceps Extension (Cable)"]


def test_routine_sibling_deduplication_in_ranking_and_forker():
    catalog = [
        ExerciseInfo(
            "bb_squat", "Squat (Barbell)", "weight_reps", "quadriceps", ("glutes",), "barbell"
        ),
        ExerciseInfo(
            "rdl_db",
            "Romanian Deadlift (Dumbbell)",
            "weight_reps",
            "hamstrings",
            ("glutes",),
            "dumbbell",
        ),
        ExerciseInfo(
            "rdl_bb",
            "Romanian Deadlift (Barbell)",
            "weight_reps",
            "hamstrings",
            ("glutes",),
            "barbell",
        ),
        ExerciseInfo(
            "leg_ext", "Leg Extension (Machine)", "weight_reps", "quadriceps", (), "machine"
        ),
        ExerciseInfo(
            "single_leg_ext", "Single Leg Extensions", "weight_reps", "quadriceps", (), "machine"
        ),
        ExerciseInfo(
            "bss_db",
            "Bulgarian Split Squat (Dumbbell)",
            "weight_reps",
            "quadriceps",
            ("glutes",),
            "dumbbell",
        ),
        ExerciseInfo(
            "seated_curl", "Seated Leg Curl (Machine)", "weight_reps", "hamstrings", (), "machine"
        ),
        ExerciseInfo(
            "lying_curl", "Lying Leg Curl (Machine)", "weight_reps", "hamstrings", (), "machine"
        ),
        ExerciseInfo(
            "standing_curl", "Standing Leg Curls", "weight_reps", "hamstrings", (), "machine"
        ),
    ]
    by_id = {c.template_id: c for c in catalog}

    # Lower A has Squat (Barbell), RDL (Dumbbell), Leg Extension, Seated Leg Curl.
    ext_siblings = {"bb_squat", "rdl_db", "seated_curl"}
    ranked_ext = rank_backup_candidates(
        by_id["leg_ext"],
        catalog,
        available_equipment={"barbell", "dumbbell", "machine", "cable", "none"},
        logged_template_ids={"bb_squat"},
        routine_sibling_ids=ext_siblings,
        routine_sibling_base_names={
            normalize_base_exercise_name(by_id[s].title) for s in ext_siblings
        },
        routine_sibling_patterns={by_id[s].pattern for s in ext_siblings},
        limit=4,
    )
    ext_titles = [c.title for c, _, _ in ranked_ext]
    assert "Squat (Barbell)" not in ext_titles
    assert "Single Leg Extensions" not in ext_titles
    assert ext_titles[0] == "Bulgarian Split Squat (Dumbbell)"

    curl_siblings = {"bb_squat", "rdl_db", "leg_ext"}
    ranked_curl = rank_backup_candidates(
        by_id["seated_curl"],
        catalog,
        available_equipment={"barbell", "dumbbell", "machine", "cable", "none"},
        logged_template_ids={"rdl_db", "lying_curl"},
        routine_sibling_ids=curl_siblings,
        routine_sibling_base_names={
            normalize_base_exercise_name(by_id[s].title) for s in curl_siblings
        },
        routine_sibling_patterns={by_id[s].pattern for s in curl_siblings},
        limit=4,
    )
    curl_titles = [c.title for c, _, _ in ranked_curl]
    assert "Romanian Deadlift (Dumbbell)" not in curl_titles
    assert curl_titles[:2] == ["Lying Leg Curl (Machine)", "Standing Leg Curls"]

    # Adapt Routine manual single-station swap avoids routine duplicates and picks Lying Leg Curl.
    _, items, _ = build_forked_routine(
        routine_title="Lower A",
        routine_exercises=[
            {
                "exercise_template_id": "bb_squat",
                "rest_seconds": 180,
                "sets": [{"type": "normal", "reps": 6}],
            },
            {
                "exercise_template_id": "rdl_db",
                "rest_seconds": 120,
                "sets": [{"type": "normal", "reps": 10}],
            },
            {
                "exercise_template_id": "leg_ext",
                "rest_seconds": 75,
                "sets": [{"type": "normal", "reps": 12}],
            },
            {
                "exercise_template_id": "seated_curl",
                "rest_seconds": 75,
                "sets": [{"type": "normal", "reps": 12}],
            },
        ],
        unavailable_equipment=set(),
        user_available_equipment={"barbell", "dumbbell", "machine", "cable", "none"},
        catalog=catalog,
        perf_map={},
        overrides_by_primary={},
        unit="kg",
        swapped_template_ids={"leg_ext", "seated_curl"},
    )
    final_ids = [i.final_template_id for i in items]
    assert len(final_ids) == len(set(final_ids))
    assert items[2].final_template_id == "bss_db"
    assert items[3].final_template_id == "lying_curl"


def test_custom_weight_exact_roundtrip_non_weighted_backups_and_station_diversity():
    catalog = _sample_catalog()
    by_id = {c.template_id: c for c in catalog}

    # Explicit custom weights in lbs and kg must not be distorted by equipment increment snapping.
    lbs_kg = round(55.0 / 2.20462262185, 4)
    swap_lbs = calibrate_swap(
        by_id["bb_bench"],
        by_id["db_bench"],
        perf_map={},
        catalog_by_id=by_id,
        target_reps_lo=8,
        target_reps_hi=10,
        rep_range_label="8-10",
        unit="lbs",
        score=90.0,
        reasons=[],
        custom_weight_kg=lbs_kg,
    )
    assert swap_lbs.display_weight == 55.0

    swap_kg = calibrate_swap(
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
    assert swap_kg.display_weight == 30.0

    # reps_only exercises with equipment='machine' (like Glute Ham Raise) must not get bogus loads.
    lying_curl = ExerciseInfo(
        "lying_curl", "Lying Leg Curl (Machine)", "weight_reps", "hamstrings", (), "machine"
    )
    ghr = ExerciseInfo("ghr", "Glute Ham Raise", "reps_only", "hamstrings", ("glutes",), "machine")
    perf = build_performance_map(
        [
            {
                "workout_id": "w1",
                "start_time": datetime.now(UTC) - timedelta(days=2),
                "exercises": [
                    {
                        "exercise_template_id": "lying_curl",
                        "sets": [{"type": "normal", "weight_kg": 60, "reps": 10}],
                    }
                ],
            }
        ]
    )
    ghr_swap = calibrate_swap(
        lying_curl,
        ghr,
        perf_map=perf,
        catalog_by_id={"lying_curl": lying_curl, "ghr": ghr},
        target_reps_lo=8,
        target_reps_hi=10,
        rep_range_label="8-10",
        unit="lbs",
        score=80.0,
        reasons=[],
    )
    assert ghr_swap.display_weight is None
    assert ghr_swap.confidence_label == "bodyweight"

    # Pull Up should not get both Lat Pulldown (Cable) and Lat Pulldown (Machine) in top 2.
    pull_up = ExerciseInfo("pull_up", "Pull Up", "reps_only", "lats", ("biceps",), "none")
    lat_cable = ExerciseInfo(
        "lat_cable", "Lat Pulldown (Cable)", "weight_reps", "lats", ("biceps",), "cable"
    )
    lat_mach = ExerciseInfo(
        "lat_mach", "Lat Pulldown (Machine)", "weight_reps", "lats", ("biceps",), "machine"
    )
    db_row = ExerciseInfo("db_row", "Dumbbell Row", "weight_reps", "lats", ("biceps",), "dumbbell")
    ranked = rank_backup_candidates(
        pull_up,
        [pull_up, lat_cable, lat_mach, db_row],
        available_equipment={"cable", "machine", "dumbbell", "none"},
        logged_template_ids=set(),
        limit=3,
        diversify_top=2,
    )
    top_two = [c.title for c, _, _ in ranked[:2]]
    assert not ("Lat Pulldown (Cable)" in top_two and "Lat Pulldown (Machine)" in top_two)


def test_forker_preserves_unknown_custom_exercises_and_duration_sets():
    catalog = _sample_catalog()
    _, items, payload = build_forked_routine(
        routine_title="Mixed Day",
        routine_exercises=[
            {
                "exercise_template_id": "bb_bench",
                "rest_seconds": 120,
                "sets": [{"type": "normal", "weight_kg": 80, "reps": 8}],
            },
            {
                "exercise_template_id": "custom_unindexed_id",
                "title": "My Custom Carry",
                "rest_seconds": 60,
                "sets": [{"type": "normal", "duration_seconds": 45, "distance_meters": 30}],
            },
        ],
        unavailable_equipment={"barbell"},
        user_available_equipment={"barbell", "dumbbell", "machine"},
        catalog=catalog,
        perf_map={},
        overrides_by_primary={},
        unit="kg",
    )
    assert len(items) == 2
    assert len(payload["exercises"]) == 2
    assert items[1].final_template_id == "custom_unindexed_id"
    assert payload["exercises"][1]["sets"][0]["duration_seconds"] == 45
    assert payload["exercises"][1]["sets"][0]["distance_meters"] == 30


def test_gym_equipment_profile_custom_increments_and_dumbbell_cap():
    profile = GymEquipmentProfile(
        max_dumbbell_kg=24.0,
        dumbbell_step=1.0,
        barbell_step=1.25,
        machine_step=2.5,
        step_unit="kg",
    )

    # Custom increments: 1 kg/hand bilateral DB rounds to 2 kg total, 1.25 kg barbell, 2.5 kg stack.
    disp_db, _ = round_to_equipment_increment(
        33.4, "kg", "dumbbell", is_bilateral_pair=True, gym_profile=profile
    )
    assert disp_db == 34.0
    disp_bb, _ = round_to_equipment_increment(81.1, "kg", "barbell", gym_profile=profile)
    assert disp_bb == 81.25
    disp_mach, _ = round_to_equipment_increment(62.8, "kg", "machine", gym_profile=profile)
    assert disp_mach == 62.5

    # Dumbbell bench normally projects to ~64 kg (32/ea) for 8 reps, exceeding 24 kg/hand max (48 kg).
    catalog = _sample_catalog()
    by_id = {c.template_id: c for c in catalog}
    now = datetime(2026, 12, 25, 12, 0, tzinfo=UTC)
    perf = build_performance_map(
        [
            {
                "workout_id": "w1",
                "start_time": now - timedelta(days=3),
                "exercises": [
                    {
                        "exercise_template_id": "db_bench",
                        "sets": [{"type": "normal", "weight_kg": 64.0, "reps": 8}],
                    }
                ],
            }
        ],
        now=now,
    )
    capped_swap = calibrate_swap(
        by_id["bb_bench"],
        by_id["db_bench"],
        perf_map=perf,
        catalog_by_id=by_id,
        target_reps_lo=8,
        target_reps_hi=8,
        rep_range_label="8",
        unit="kg",
        score=90.0,
        reasons=["Same pattern"],
        gym_profile=profile,
    )
    assert capped_swap.capped_at_max is True
    assert capped_swap.display_weight == 48.0
    assert capped_swap.rep_range_label != "8"
    assert "24 kg/hand" in capped_swap.explanation

    block = format_swap_block([capped_swap])
    assert "(logged, DB max)" in block

    # Verify lbs max dumbbell ceilings (including legacy 2-decimal kg values) do not floor down a full step.
    for hand_lbs, stored_kg in [(35.0, 15.88), (45.0, 20.41), (45.0, 20.4117), (65.0, 29.48)]:
        lbs_profile = GymEquipmentProfile(max_dumbbell_kg=stored_kg, step_unit="lbs")
        heavy_perf = build_performance_map(
            [
                {
                    "workout_id": "w_heavy",
                    "start_time": now - timedelta(days=2),
                    "exercises": [
                        {
                            "exercise_template_id": "db_bench",
                            "sets": [{"type": "normal", "weight_kg": 80.0, "reps": 8}],
                        }
                    ],
                }
            ],
            now=now,
        )
        capped_lbs = calibrate_swap(
            by_id["bb_bench"],
            by_id["db_bench"],
            perf_map=heavy_perf,
            catalog_by_id=by_id,
            target_reps_lo=8,
            target_reps_hi=8,
            rep_range_label="8",
            unit="lbs",
            score=90.0,
            reasons=["Same pattern"],
            gym_profile=lbs_profile,
        )
        assert capped_lbs.capped_at_max is True
        assert capped_lbs.display_weight == hand_lbs * 2.0

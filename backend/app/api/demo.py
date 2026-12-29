import json
import uuid
from datetime import timedelta, timezone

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

DEMO_MAX_USERS = 40
DEMO_TTL_HOURS = 24

DEMO_TEMPLATES = [
    ("tpl_bench_bb", "Bench Press (Barbell)", "chest", ["triceps", "shoulders"], "barbell"),
    ("tpl_bench_db", "Bench Press (Dumbbell)", "chest", ["triceps", "shoulders"], "dumbbell"),
    ("tpl_chest_press_mach", "Chest Press (Machine)", "chest", ["triceps", "shoulders"], "machine"),
    (
        "tpl_incline_bb",
        "Incline Bench Press (Barbell)",
        "chest",
        ["shoulders", "triceps"],
        "barbell",
    ),
    (
        "tpl_incline_db",
        "Incline Bench Press (Dumbbell)",
        "chest",
        ["shoulders", "triceps"],
        "dumbbell",
    ),
    (
        "tpl_incline_mach",
        "Incline Chest Press (Machine)",
        "chest",
        ["shoulders", "triceps"],
        "machine",
    ),
    ("tpl_cable_fly", "Cable Fly Crossovers", "chest", ["shoulders"], "cable"),
    ("tpl_pec_deck", "Butterfly (Pec Deck)", "chest", ["shoulders"], "machine"),
    ("tpl_db_fly", "Chest Fly (Dumbbell)", "chest", ["shoulders"], "dumbbell"),
    ("tpl_ohp_bb", "Overhead Press (Barbell)", "shoulders", ["triceps"], "barbell"),
    ("tpl_ohp_db", "Seated Shoulder Press (Dumbbell)", "shoulders", ["triceps"], "dumbbell"),
    ("tpl_ohp_mach", "Shoulder Press (Machine)", "shoulders", ["triceps"], "machine"),
    ("tpl_lat_raise_cable", "Lateral Raise (Cable)", "shoulders", [], "cable"),
    ("tpl_lat_raise_db", "Lateral Raise (Dumbbell)", "shoulders", [], "dumbbell"),
    ("tpl_lat_raise_mach", "Lateral Raise (Machine)", "shoulders", [], "machine"),
    ("tpl_tricep_pushdown", "Triceps Rope Pushdown", "triceps", [], "cable"),
    ("tpl_tricep_oh_db", "Seated Triceps Extension (Dumbbell)", "triceps", [], "dumbbell"),
    ("tpl_skullcrusher_bb", "Skullcrusher (Barbell)", "triceps", [], "barbell"),
    ("tpl_lat_pulldown", "Lat Pulldown (Cable)", "lats", ["biceps", "upper_back"], "cable"),
    ("tpl_pullup_bw", "Pull Up", "lats", ["biceps", "upper_back"], "none"),
    (
        "tpl_pulldown_mach",
        "Iso-Lateral High Row (Machine)",
        "lats",
        ["biceps", "upper_back"],
        "machine",
    ),
    ("tpl_bb_row", "Bent Over Row (Barbell)", "upper_back", ["lats", "biceps"], "barbell"),
    ("tpl_db_row", "Dumbbell Row", "upper_back", ["lats", "biceps"], "dumbbell"),
    ("tpl_cable_row", "Seated Cable Row - V Grip", "upper_back", ["lats", "biceps"], "cable"),
    ("tpl_chest_sup_row", "Seated Row (Machine)", "upper_back", ["lats", "biceps"], "machine"),
    ("tpl_face_pull", "Face Pull", "shoulders", ["upper_back"], "cable"),
    (
        "tpl_rear_delt_db",
        "Rear Delt Reverse Fly (Dumbbell)",
        "shoulders",
        ["upper_back"],
        "dumbbell",
    ),
    (
        "tpl_rear_delt_mach",
        "Rear Delt Reverse Fly (Machine)",
        "shoulders",
        ["upper_back"],
        "machine",
    ),
    ("tpl_bb_curl", "Bicep Curl (Barbell)", "biceps", ["forearms"], "barbell"),
    ("tpl_db_curl", "Bicep Curl (Dumbbell)", "biceps", ["forearms"], "dumbbell"),
    ("tpl_cable_curl", "Bicep Curl (Cable)", "biceps", ["forearms"], "cable"),
    ("tpl_squat_bb", "Squat (Barbell)", "quadriceps", ["glutes", "hamstrings"], "barbell"),
    ("tpl_hack_squat", "Hack Squat (Machine)", "quadriceps", ["glutes"], "machine"),
    ("tpl_leg_press", "Leg Press (Machine)", "quadriceps", ["glutes", "hamstrings"], "machine"),
    ("tpl_goblet_squat", "Goblet Squat", "quadriceps", ["glutes"], "dumbbell"),
    ("tpl_bss_db", "Bulgarian Split Squat (Dumbbell)", "quadriceps", ["glutes"], "dumbbell"),
    (
        "tpl_rdl_bb",
        "Romanian Deadlift (Barbell)",
        "hamstrings",
        ["glutes", "lower_back"],
        "barbell",
    ),
    (
        "tpl_rdl_db",
        "Romanian Deadlift (Dumbbell)",
        "hamstrings",
        ["glutes", "lower_back"],
        "dumbbell",
    ),
    ("tpl_leg_curl", "Lying Leg Curl (Machine)", "hamstrings", [], "machine"),
    ("tpl_seated_leg_curl", "Seated Leg Curl (Machine)", "hamstrings", [], "machine"),
    ("tpl_leg_ext", "Leg Extension (Machine)", "quadriceps", [], "machine"),
    ("tpl_calf_mach", "Standing Calf Raise (Machine)", "calves", [], "machine"),
    ("tpl_calf_db", "Standing Calf Raise (Dumbbell)", "calves", [], "dumbbell"),
]


def _delete_demo_user(session: Session, demo_id: str) -> None:
    for model in (
        RoutineSnapshot,
        WebhookEventLog,
        SwapOverride,
        CachedPinnedNote,
        CachedWorkout,
        UserRoutine,
        ExerciseTemplateRecord,
    ):
        rows = session.exec(select(model).where(model.user_id == demo_id)).all()
        for r in rows:
            session.delete(r)
    existing = session.get(User, demo_id)
    if existing:
        session.delete(existing)


def prune_demo_users(session: Session) -> None:
    """Delete expired demo sessions and cap active sandboxes to prevent DB growth."""
    now = utcnow()
    cutoff = now - timedelta(hours=DEMO_TTL_HOURS)
    demo_users = session.exec(
        select(User).where(User.is_demo == True).order_by(col(User.created_at).asc())  # noqa: E712
    ).all()

    remaining: list[User] = []
    for du in demo_users:
        created = du.created_at
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        if created < cutoff:
            _delete_demo_user(session, du.id)
        else:
            remaining.append(du)

    while len(remaining) >= DEMO_MAX_USERS:
        oldest = remaining.pop(0)
        _delete_demo_user(session, oldest.id)


def seed_demo_user(session: Session, user_id: str | None = None) -> User:
    """Create an isolated synthetic Hevy account for Demo Mode."""
    now = utcnow()
    if user_id is None:
        prune_demo_users(session)
        demo_id = f"demo_{uuid.uuid4().hex[:10]}"
    else:
        demo_id = user_id
        existing = session.get(User, demo_id)
        if existing:
            return existing

    user = User(
        id=demo_id,
        username="alex_lifts (Demo)",
        profile_pic=None,
        weight_unit="kg",
        auto_sync_webhook=True,
        available_equipment_json=json.dumps(DEFAULT_EQUIPMENT),
        max_swaps_per_exercise=2,
        last_synced_at=now - timedelta(minutes=12),
        is_demo=True,
    )
    session.add(user)
    session.flush()

    for tid, title, primary, secondary, eq in DEMO_TEMPLATES:
        session.add(
            ExerciseTemplateRecord(
                user_id=demo_id,
                template_id=tid,
                title=title,
                exercise_type="weight_reps",
                primary_muscle_group=primary,
                secondary_muscle_groups_json=json.dumps(secondary),
                equipment=eq,
                is_custom=False,
            )
        )

    routines = [
        (
            "demo_routine_push",
            "Push Day A (Chest & Shoulders)",
            [
                {
                    "exercise_template_id": "tpl_bench_bb",
                    "title": "Bench Press (Barbell)",
                    "rest_seconds": 150,
                    "sets": [
                        {"type": "warmup", "weight_kg": 40, "reps": 10},
                        {"type": "normal", "weight_kg": 82.5, "reps": 8},
                        {"type": "normal", "weight_kg": 82.5, "reps": 8},
                        {"type": "normal", "weight_kg": 82.5, "reps": 8},
                    ],
                },
                {
                    "exercise_template_id": "tpl_incline_bb",
                    "title": "Incline Bench Press (Barbell)",
                    "rest_seconds": 120,
                    "sets": [
                        {"type": "normal", "weight_kg": 65, "rep_range": {"start": 8, "end": 10}},
                        {"type": "normal", "weight_kg": 65, "rep_range": {"start": 8, "end": 10}},
                        {"type": "normal", "weight_kg": 65, "rep_range": {"start": 8, "end": 10}},
                    ],
                },
                {
                    "exercise_template_id": "tpl_cable_fly",
                    "title": "Cable Fly Crossovers",
                    "rest_seconds": 75,
                    "sets": [
                        {"type": "normal", "weight_kg": 15, "rep_range": {"start": 12, "end": 15}},
                        {"type": "normal", "weight_kg": 15, "rep_range": {"start": 12, "end": 15}},
                        {"type": "normal", "weight_kg": 15, "rep_range": {"start": 12, "end": 15}},
                    ],
                },
                {
                    "exercise_template_id": "tpl_lat_raise_cable",
                    "title": "Lateral Raise (Cable)",
                    "rest_seconds": 60,
                    "sets": [
                        {"type": "normal", "weight_kg": 10, "rep_range": {"start": 12, "end": 15}},
                        {"type": "normal", "weight_kg": 10, "rep_range": {"start": 12, "end": 15}},
                        {"type": "normal", "weight_kg": 10, "rep_range": {"start": 12, "end": 15}},
                    ],
                },
                {
                    "exercise_template_id": "tpl_tricep_pushdown",
                    "title": "Triceps Rope Pushdown",
                    "rest_seconds": 60,
                    "sets": [
                        {
                            "type": "normal",
                            "weight_kg": 27.5,
                            "rep_range": {"start": 10, "end": 12},
                        },
                        {
                            "type": "normal",
                            "weight_kg": 27.5,
                            "rep_range": {"start": 10, "end": 12},
                        },
                        {
                            "type": "normal",
                            "weight_kg": 27.5,
                            "rep_range": {"start": 10, "end": 12},
                        },
                    ],
                },
            ],
        ),
        (
            "demo_routine_pull",
            "Pull Day A (Back & Biceps)",
            [
                {
                    "exercise_template_id": "tpl_lat_pulldown",
                    "title": "Lat Pulldown (Cable)",
                    "rest_seconds": 120,
                    "sets": [
                        {"type": "normal", "weight_kg": 70, "rep_range": {"start": 8, "end": 10}},
                        {"type": "normal", "weight_kg": 70, "rep_range": {"start": 8, "end": 10}},
                        {"type": "normal", "weight_kg": 70, "rep_range": {"start": 8, "end": 10}},
                    ],
                },
                {
                    "exercise_template_id": "tpl_bb_row",
                    "title": "Bent Over Row (Barbell)",
                    "rest_seconds": 120,
                    "sets": [
                        {"type": "normal", "weight_kg": 75, "reps": 8},
                        {"type": "normal", "weight_kg": 75, "reps": 8},
                        {"type": "normal", "weight_kg": 75, "reps": 8},
                    ],
                },
                {
                    "exercise_template_id": "tpl_cable_row",
                    "title": "Seated Cable Row - V Grip",
                    "rest_seconds": 90,
                    "sets": [
                        {
                            "type": "normal",
                            "weight_kg": 62.5,
                            "rep_range": {"start": 10, "end": 12},
                        },
                        {
                            "type": "normal",
                            "weight_kg": 62.5,
                            "rep_range": {"start": 10, "end": 12},
                        },
                        {
                            "type": "normal",
                            "weight_kg": 62.5,
                            "rep_range": {"start": 10, "end": 12},
                        },
                    ],
                },
                {
                    "exercise_template_id": "tpl_face_pull",
                    "title": "Face Pull",
                    "rest_seconds": 60,
                    "sets": [
                        {
                            "type": "normal",
                            "weight_kg": 22.5,
                            "rep_range": {"start": 12, "end": 15},
                        },
                        {
                            "type": "normal",
                            "weight_kg": 22.5,
                            "rep_range": {"start": 12, "end": 15},
                        },
                    ],
                },
                {
                    "exercise_template_id": "tpl_bb_curl",
                    "title": "Bicep Curl (Barbell)",
                    "rest_seconds": 60,
                    "sets": [
                        {"type": "normal", "weight_kg": 32.5, "rep_range": {"start": 8, "end": 12}},
                        {"type": "normal", "weight_kg": 32.5, "rep_range": {"start": 8, "end": 12}},
                        {"type": "normal", "weight_kg": 32.5, "rep_range": {"start": 8, "end": 12}},
                    ],
                },
            ],
        ),
        (
            "demo_routine_legs",
            "Lower Body A (Squat Focus)",
            [
                {
                    "exercise_template_id": "tpl_squat_bb",
                    "title": "Squat (Barbell)",
                    "rest_seconds": 180,
                    "sets": [
                        {"type": "warmup", "weight_kg": 60, "reps": 8},
                        {"type": "normal", "weight_kg": 115, "reps": 6},
                        {"type": "normal", "weight_kg": 115, "reps": 6},
                        {"type": "normal", "weight_kg": 115, "reps": 6},
                    ],
                },
                {
                    "exercise_template_id": "tpl_rdl_bb",
                    "title": "Romanian Deadlift (Barbell)",
                    "rest_seconds": 120,
                    "sets": [
                        {"type": "normal", "weight_kg": 95, "rep_range": {"start": 8, "end": 10}},
                        {"type": "normal", "weight_kg": 95, "rep_range": {"start": 8, "end": 10}},
                        {"type": "normal", "weight_kg": 95, "rep_range": {"start": 8, "end": 10}},
                    ],
                },
                {
                    "exercise_template_id": "tpl_leg_ext",
                    "title": "Leg Extension (Machine)",
                    "rest_seconds": 75,
                    "sets": [
                        {"type": "normal", "weight_kg": 65, "rep_range": {"start": 10, "end": 12}},
                        {"type": "normal", "weight_kg": 65, "rep_range": {"start": 10, "end": 12}},
                    ],
                },
                {
                    "exercise_template_id": "tpl_calf_mach",
                    "title": "Standing Calf Raise (Machine)",
                    "rest_seconds": 60,
                    "sets": [
                        {"type": "normal", "weight_kg": 80, "rep_range": {"start": 12, "end": 15}},
                        {"type": "normal", "weight_kg": 80, "rep_range": {"start": 12, "end": 15}},
                    ],
                },
            ],
        ),
    ]

    for rid, title, exs in routines:
        session.add(
            UserRoutine(
                user_id=demo_id,
                routine_id=rid,
                title=title,
                exercises_json=json.dumps(exs),
            )
        )

    # Seed realistic workout history covering direct history + transfer estimates.
    workouts = [
        (
            "demo_w1",
            "Push Day A",
            now - timedelta(days=3),
            [
                {
                    "exercise_template_id": "tpl_bench_bb",
                    "sets": [
                        {"type": "warmup", "weight_kg": 40, "reps": 10},
                        {"type": "normal", "weight_kg": 82.5, "reps": 8},
                        {"type": "normal", "weight_kg": 82.5, "reps": 7},
                    ],
                },
                {
                    "exercise_template_id": "tpl_incline_bb",
                    "sets": [
                        {"type": "normal", "weight_kg": 65, "reps": 9},
                        {"type": "normal", "weight_kg": 65, "reps": 8},
                    ],
                },
                {
                    "exercise_template_id": "tpl_cable_fly",
                    "sets": [{"type": "normal", "weight_kg": 15, "reps": 14}],
                },
                {
                    "exercise_template_id": "tpl_lat_raise_cable",
                    "sets": [{"type": "normal", "weight_kg": 10, "reps": 14}],
                },
                {
                    "exercise_template_id": "tpl_tricep_pushdown",
                    "sets": [{"type": "normal", "weight_kg": 27.5, "reps": 11}],
                },
            ],
        ),
        (
            "demo_w2",
            "Push Day (Crowded Bench)",
            now - timedelta(days=11),
            [
                {
                    "exercise_template_id": "tpl_bench_db",
                    "sets": [
                        {"type": "normal", "weight_kg": 64, "reps": 9},
                        {"type": "normal", "weight_kg": 64, "reps": 8},
                    ],
                },
                {
                    "exercise_template_id": "tpl_incline_db",
                    "sets": [
                        {"type": "normal", "weight_kg": 52, "reps": 10},
                        {"type": "normal", "weight_kg": 52, "reps": 9},
                    ],
                },
                {
                    "exercise_template_id": "tpl_lat_raise_db",
                    "sets": [{"type": "normal", "weight_kg": 20, "reps": 14}],
                },
            ],
        ),
        (
            "demo_w3",
            "Pull Day A",
            now - timedelta(days=5),
            [
                {
                    "exercise_template_id": "tpl_lat_pulldown",
                    "sets": [
                        {"type": "normal", "weight_kg": 70, "reps": 9},
                        {"type": "normal", "weight_kg": 70, "reps": 8},
                    ],
                },
                {
                    "exercise_template_id": "tpl_bb_row",
                    "sets": [
                        {"type": "normal", "weight_kg": 75, "reps": 8},
                        {"type": "normal", "weight_kg": 75, "reps": 8},
                    ],
                },
                {
                    "exercise_template_id": "tpl_cable_row",
                    "sets": [{"type": "normal", "weight_kg": 62.5, "reps": 11}],
                },
                {
                    "exercise_template_id": "tpl_bb_curl",
                    "sets": [{"type": "normal", "weight_kg": 32.5, "reps": 10}],
                },
            ],
        ),
        (
            "demo_w4",
            "Pull Day B",
            now - timedelta(days=16),
            [
                {
                    "exercise_template_id": "tpl_db_row",
                    "sets": [
                        {"type": "normal", "weight_kg": 30, "reps": 10},
                        {"type": "normal", "weight_kg": 30, "reps": 9},
                    ],
                },
                {
                    "exercise_template_id": "tpl_db_curl",
                    "sets": [{"type": "normal", "weight_kg": 28, "reps": 10}],
                },
            ],
        ),
        (
            "demo_w5",
            "Lower Body A",
            now - timedelta(days=2),
            [
                {
                    "exercise_template_id": "tpl_squat_bb",
                    "sets": [
                        {"type": "warmup", "weight_kg": 60, "reps": 8},
                        {"type": "normal", "weight_kg": 115, "reps": 6},
                        {"type": "normal", "weight_kg": 115, "reps": 6},
                    ],
                },
                {
                    "exercise_template_id": "tpl_rdl_bb",
                    "sets": [
                        {"type": "normal", "weight_kg": 95, "reps": 9},
                        {"type": "normal", "weight_kg": 95, "reps": 8},
                    ],
                },
                {
                    "exercise_template_id": "tpl_leg_ext",
                    "sets": [{"type": "normal", "weight_kg": 65, "reps": 11}],
                },
            ],
        ),
        (
            "demo_w6",
            "Lower Body B",
            now - timedelta(days=9),
            [
                {
                    "exercise_template_id": "tpl_leg_press",
                    "sets": [
                        {"type": "normal", "weight_kg": 180, "reps": 10},
                        {"type": "normal", "weight_kg": 180, "reps": 9},
                    ],
                },
                {
                    "exercise_template_id": "tpl_rdl_db",
                    "sets": [{"type": "normal", "weight_kg": 64, "reps": 10}],
                },
            ],
        ),
    ]

    for wid, title, st, exs in workouts:
        session.add(
            CachedWorkout(
                user_id=demo_id,
                workout_id=wid,
                title=title,
                start_time=st,
                end_time=st + timedelta(minutes=55),
                exercises_json=json.dumps(exs),
            )
        )

    # Seed two pre-existing personal pinned notes to prove non-destructive merging.
    session.add(
        CachedPinnedNote(
            user_id=demo_id,
            note_id="demo_note_bench",
            exercise_template_id="tpl_bench_bb",
            content="Retract scapula, 1s pause on chest. Pinky on inner ring.",
        )
    )
    session.add(
        CachedPinnedNote(
            user_id=demo_id,
            note_id="demo_note_squat",
            exercise_template_id="tpl_squat_bb",
            content="Brace hard before descent. Safety pins on hole 6.",
        )
    )

    session.add(
        WebhookEventLog(
            user_id=demo_id,
            workout_id="demo_w5",
            event_type="workout.created",
            status="processed",
            detail="Recalibrated 3 exercises after Lower Body A",
            received_at=now - timedelta(days=2),
        )
    )

    session.commit()
    return user


def reset_demo_user(session: Session, demo_id: str) -> User:
    _delete_demo_user(session, demo_id)
    session.commit()
    return seed_demo_user(session, user_id=demo_id)

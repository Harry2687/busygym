from datetime import UTC, datetime

from sqlalchemy import UniqueConstraint
from sqlmodel import Field, SQLModel

DEFAULT_EQUIPMENT = [
    "barbell",
    "dumbbell",
    "machine",
    "cable",
    "kettlebell",
    "plates",
    "resistance_band",
    "suspension",
    "none",
    "other",
]


def utcnow() -> datetime:
    return datetime.now(UTC)


class User(SQLModel, table=True):
    id: str = Field(primary_key=True)
    username: str = Field(default="lifter")
    profile_pic: str | None = Field(default=None)
    weight_unit: str = Field(default="kg")
    weight_unit_locked: bool = Field(default=False)
    is_pro: bool = Field(default=False)
    auto_sync_webhook: bool = Field(default=False)
    available_equipment_json: str = Field(default="[]")
    gym_profile_json: str = Field(default="{}")
    max_swaps_per_exercise: int = Field(default=2)
    last_synced_at: datetime | None = Field(default=None)
    last_events_since: str | None = Field(default=None)
    is_demo: bool = Field(default=False)
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class OAuthToken(SQLModel, table=True):
    user_id: str = Field(primary_key=True, foreign_key="user.id", ondelete="CASCADE")
    access_token: str
    refresh_token: str
    expires_at: datetime
    updated_at: datetime = Field(default_factory=utcnow)


class ExerciseTemplateRecord(SQLModel, table=True):
    __table_args__ = (UniqueConstraint("user_id", "template_id", name="uq_user_template"),)

    id: int | None = Field(default=None, primary_key=True)
    user_id: str = Field(index=True, foreign_key="user.id", ondelete="CASCADE")
    template_id: str = Field(index=True)
    title: str
    exercise_type: str = Field(default="weight_reps")
    primary_muscle_group: str = Field(default="other")
    secondary_muscle_groups_json: str = Field(default="[]")
    equipment: str = Field(default="other")
    is_custom: bool = Field(default=False)


class UserRoutine(SQLModel, table=True):
    __table_args__ = (UniqueConstraint("user_id", "routine_id", name="uq_user_routine"),)

    id: int | None = Field(default=None, primary_key=True)
    user_id: str = Field(index=True, foreign_key="user.id", ondelete="CASCADE")
    routine_id: str = Field(index=True)
    folder_id: int | None = Field(default=None)
    title: str
    notes: str = Field(default="")
    exercises_json: str = Field(default="[]")
    updated_at: datetime = Field(default_factory=utcnow)


class CachedWorkout(SQLModel, table=True):
    __table_args__ = (UniqueConstraint("user_id", "workout_id", name="uq_user_workout"),)

    id: int | None = Field(default=None, primary_key=True)
    user_id: str = Field(index=True, foreign_key="user.id", ondelete="CASCADE")
    workout_id: str = Field(index=True)
    title: str = Field(default="")
    start_time: datetime | None = Field(default=None, index=True)
    end_time: datetime | None = Field(default=None)
    exercises_json: str = Field(default="[]")
    updated_at: datetime = Field(default_factory=utcnow)


class CachedPinnedNote(SQLModel, table=True):
    __table_args__ = (UniqueConstraint("user_id", "note_id", name="uq_user_pinned_note"),)

    id: int | None = Field(default=None, primary_key=True)
    user_id: str = Field(index=True, foreign_key="user.id", ondelete="CASCADE")
    note_id: str = Field(index=True)
    exercise_template_id: str = Field(index=True)
    content: str = Field(default="")
    updated_at: datetime = Field(default_factory=utcnow)


class SwapOverride(SQLModel, table=True):
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "primary_template_id",
            "backup_template_id",
            name="uq_user_swap_override",
        ),
    )

    id: int | None = Field(default=None, primary_key=True)
    user_id: str = Field(index=True, foreign_key="user.id", ondelete="CASCADE")
    primary_template_id: str = Field(index=True)
    backup_template_id: str = Field(index=True)
    custom_weight_kg: float | None = Field(default=None)
    custom_rep_range: str | None = Field(default=None)
    priority: int = Field(default=1)
    is_excluded: bool = Field(default=False)
    updated_at: datetime = Field(default_factory=utcnow)


class WebhookEventLog(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    user_id: str = Field(index=True)
    workout_id: str = Field(default="")
    event_type: str = Field(default="workout.created")
    status: str = Field(default="queued")
    detail: str = Field(default="")
    received_at: datetime = Field(default_factory=utcnow)


class RoutineSnapshot(SQLModel, table=True):
    __table_args__ = (UniqueConstraint("user_id", "routine_id", name="uq_user_routine_snapshot"),)

    id: int | None = Field(default=None, primary_key=True)
    user_id: str = Field(index=True, foreign_key="user.id", ondelete="CASCADE")
    routine_id: str = Field(index=True)
    original_title: str
    original_notes: str = Field(default="")
    original_exercises_json: str = Field(default="[]")
    applied_title: str
    blocked_equipment_json: str = Field(default="[]")
    auto_restore_on_workout: bool = Field(default=True)
    created_at: datetime = Field(default_factory=utcnow)

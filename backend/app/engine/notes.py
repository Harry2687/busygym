import re
from dataclasses import dataclass

from app.engine.calibration import CalibratedSwap

BLOCK_START = "--- BusyGym Swaps ---"
BLOCK_END = "--- /BusyGym ---"

_BLOCK_PATTERN = re.compile(
    rf"\n*{re.escape(BLOCK_START)}.*?{re.escape(BLOCK_END)}\n*",
    re.DOTALL,
)


@dataclass(frozen=True)
class NoteDiff:
    exercise_template_id: str
    exercise_title: str
    existing_note_id: str | None
    before: str
    after: str
    action: str  # "create" | "update" | "unchanged" | "delete"
    user_note_preserved: bool


def format_weight_token(swap: CalibratedSwap) -> str:
    if swap.display_weight is None:
        return "BW" if swap.confidence_label == "bodyweight" else "start light"
    val = f"{swap.display_weight:g}"
    if swap.per_hand:
        each = f"{swap.display_weight / 2:g}"
        return f"~{val} {swap.unit} ({each}/ea)"
    return f"~{val} {swap.unit}"


def _note_confidence_tag(swap: CalibratedSwap) -> str:
    """Return a time-invariant confidence tag for Hevy pinned notes."""
    base = (
        "logged"
        if (swap.tier == "direct" and swap.display_weight is not None)
        else swap.confidence_label
    )
    if swap.capped_at_max:
        return f"{base}, DB max"
    return base


def format_swap_block(swaps: list[CalibratedSwap]) -> str:
    """Format compact, phone-scannable swap lines inside BusyGym delimiters."""
    if not swaps:
        return ""
    lines = [BLOCK_START]
    for swap in swaps:
        weight_str = format_weight_token(swap)
        tag = _note_confidence_tag(swap)
        if swap.display_weight is None and tag == "start light":
            lines.append(f"- {swap.backup.title}: {swap.rep_range_label} reps (start light)")
        else:
            lines.append(f"- {swap.backup.title}: {weight_str} x {swap.rep_range_label} ({tag})")
    lines.append(BLOCK_END)
    return "\n".join(lines)


def strip_busygym_block(existing_content: str) -> str:
    """Remove only the BusyGym block while preserving user-written notes verbatim."""
    if not existing_content:
        return ""
    cleaned = _BLOCK_PATTERN.sub("\n\n", existing_content)
    return cleaned.strip()


def merge_pinned_note(existing_content: str, swap_block: str) -> str:
    """Insert or replace the BusyGym block without altering any user-written note text."""
    user_text = strip_busygym_block(existing_content)
    if not swap_block:
        return user_text
    if not user_text:
        return swap_block
    return f"{user_text}\n\n{swap_block}"


def build_note_diff(
    *,
    exercise_template_id: str,
    exercise_title: str,
    existing_note_id: str | None,
    existing_content: str,
    proposed_content: str,
) -> NoteDiff:
    before = (existing_content or "").strip()
    after = (proposed_content or "").strip()
    user_text = strip_busygym_block(before)
    preserved = (user_text in after) if user_text else True

    if before == after:
        action = "unchanged"
    elif not existing_note_id and after:
        action = "create"
    elif existing_note_id and not after:
        action = "delete"
    else:
        action = "update"

    return NoteDiff(
        exercise_template_id=exercise_template_id,
        exercise_title=exercise_title,
        existing_note_id=existing_note_id,
        before=before,
        after=after,
        action=action,
        user_note_preserved=preserved,
    )

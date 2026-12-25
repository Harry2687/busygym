from dataclasses import dataclass

PATTERN_COMPATIBILITY: dict[str, set[str]] = {
    "horizontal_press": {"incline_press", "decline_press", "dip"},
    "incline_press": {"horizontal_press", "vertical_press"},
    "decline_press": {"horizontal_press", "dip"},
    "dip": {"decline_press", "horizontal_press", "tricep_extension"},
    "chest_fly": {"horizontal_press", "incline_press"},
    "vertical_press": {"incline_press"},
    "horizontal_row": {"vertical_pull", "rear_delt"},
    "vertical_pull": {"horizontal_row", "pullover"},
    "pullover": {"vertical_pull", "horizontal_row"},
    "squat_compound": {"unilateral_leg", "knee_extension"},
    "unilateral_leg": {"squat_compound", "glute_thrust"},
    "hip_hinge": {"glute_thrust", "knee_flexion"},
    "glute_thrust": {"hip_hinge", "unilateral_leg"},
    "knee_extension": {"squat_compound", "unilateral_leg"},
    "knee_flexion": {"hip_hinge"},
    "rear_delt": {"horizontal_row"},
}

SINGLE_IMPLEMENT_KEYWORDS = (
    "goblet",
    "pullover",
    "sumo squat",
    "woodchop",
    "russian twist",
    "swing",
)


@dataclass(frozen=True)
class ExerciseInfo:
    template_id: str
    title: str
    exercise_type: str
    primary_muscle: str
    secondary_muscles: tuple[str, ...]
    equipment: str
    is_custom: bool = False

    @property
    def pattern(self) -> str:
        return classify_movement_pattern(self.title, self.primary_muscle, self.equipment)

    @property
    def is_per_hand(self) -> bool:
        return is_per_hand_exercise(self.title, self.equipment)


def normalize_equipment(equipment: str) -> str:
    eq = (equipment or "other").strip().lower().replace(" ", "_")
    aliases = {
        "bodyweight": "none",
        "body_weight": "none",
        "plate": "plates",
        "band": "resistance_band",
        "bands": "resistance_band",
        "trx": "suspension",
    }
    return aliases.get(eq, eq)


def is_per_hand_exercise(title: str, equipment: str) -> bool:
    eq = normalize_equipment(equipment)
    if eq not in {"dumbbell", "kettlebell"}:
        return False
    low = title.lower()
    return not any(k in low for k in SINGLE_IMPLEMENT_KEYWORDS)


def classify_movement_pattern(title: str, primary_muscle: str, equipment: str) -> str:
    """Map an exercise template to a biomechanical movement pattern."""
    low = title.lower()
    muscle = (primary_muscle or "other").lower()

    if any(k in low for k in ("fly", "pec deck", "crossover", "cross over")) and (
        muscle in {"chest", "other"} or "chest" in low or "pec" in low
    ):
        return "chest_fly"
    if "reverse fly" in low or "rear delt" in low or "face pull" in low:
        return "rear_delt"
    if "dip" in low and ("chest" in low or "tricep" in low or muscle in {"chest", "triceps"}):
        return "dip"
    if "pullover" in low:
        return "pullover"
    if "incline" in low and any(k in low for k in ("press", "bench")):
        return "incline_press"
    if "decline" in low and any(k in low for k in ("press", "bench")):
        return "decline_press"
    if any(
        k in low
        for k in (
            "overhead press",
            "shoulder press",
            "military press",
            "arnold press",
            "push press",
            "landmine press",
            "pike push",
        )
    ):
        return "vertical_press"
    if any(
        k in low
        for k in ("bench press", "chest press", "floor press", "push up", "push-up", "pushup")
    ):
        return "horizontal_press"
    if any(
        k in low
        for k in (
            "lat pulldown",
            "pull up",
            "pull-up",
            "pullup",
            "chin up",
            "chin-up",
            "chinup",
            "pulldown",
            "assisted pull",
        )
    ):
        return "vertical_pull"
    if any(k in low for k in ("row", "t-bar", "seal row", "inverted row")):
        return "horizontal_row"
    if "shrug" in low:
        return "shrug"
    if any(k in low for k in ("lateral raise", "side raise", "upright row")):
        return "lateral_raise"
    if any(k in low for k in ("front raise",)):
        return "vertical_press"
    if any(k in low for k in ("leg extension", "sissy squat")):
        return "knee_extension"
    if any(k in low for k in ("leg curl", "hamstring curl", "nordic")):
        return "knee_flexion"
    if any(k in low for k in ("hip thrust", "glute bridge", "kickback", "abduction")):
        return "glute_thrust"
    if any(
        k in low
        for k in (
            "bulgarian",
            "split squat",
            "lunge",
            "step up",
            "step-up",
            "single leg press",
            "pistol",
        )
    ):
        return "unilateral_leg"
    if any(
        k in low
        for k in (
            "deadlift",
            "rdl",
            "romanian",
            "good morning",
            "back extension",
            "hyperextension",
            "rack pull",
            "kettlebell swing",
        )
    ):
        return "hip_hinge"
    if any(
        k in low for k in ("squat", "leg press", "hack squat", "pendulum", "belt squat", "thruster")
    ):
        return "squat_compound"
    if any(k in low for k in ("calf", "calves")):
        return "calf"
    if any(
        k in low
        for k in (
            "tricep",
            "skullcrusher",
            "skull crusher",
            "pushdown",
            "push down",
            "french press",
            "jm press",
            "overhead extension",
        )
    ):
        return "tricep_extension"
    if any(k in low for k in ("curl", "hammer", "preacher", "bayesian", "concentration")):
        return "bicep_curl"
    if any(
        k in low for k in ("plank", "pallof", "ab wheel", "dead bug", "bird dog", "carry", "farmer")
    ):
        return "core_stability"
    if any(
        k in low
        for k in (
            "crunch",
            "sit up",
            "sit-up",
            "leg raise",
            "knee raise",
            "v-up",
            "russian twist",
            "woodchop",
        )
    ):
        return "core_flexion"

    muscle_fallbacks = {
        "chest": "horizontal_press",
        "lats": "vertical_pull",
        "upper_back": "horizontal_row",
        "lower_back": "hip_hinge",
        "shoulders": "vertical_press",
        "quadriceps": "squat_compound",
        "hamstrings": "hip_hinge",
        "glutes": "glute_thrust",
        "calves": "calf",
        "biceps": "bicep_curl",
        "triceps": "tricep_extension",
        "abdominals": "core_flexion",
        "traps": "shrug",
        "forearms": "bicep_curl",
    }
    return muscle_fallbacks.get(muscle, f"muscle_{muscle}_{normalize_equipment(equipment)}")


def score_backup_candidate(
    primary: ExerciseInfo,
    candidate: ExerciseInfo,
    *,
    logged_template_ids: set[str],
    prefer_different_equipment: bool = True,
) -> tuple[float, list[str]]:
    """Score a candidate backup against the primary exercise and explain why."""
    if candidate.template_id == primary.template_id:
        return -1.0, []
    if (
        candidate.exercise_type in {"duration", "distance_duration"}
        and primary.exercise_type == "weight_reps"
    ):
        return -1.0, []

    score = 0.0
    reasons: list[str] = []

    p_pat = primary.pattern
    c_pat = candidate.pattern
    if c_pat == p_pat:
        score += 65.0
        reasons.append(f"Same pattern ({p_pat.replace('_', ' ')})")
    elif c_pat in PATTERN_COMPATIBILITY.get(p_pat, set()):
        score += 30.0
        reasons.append(f"Close pattern ({c_pat.replace('_', ' ')})")
    elif candidate.primary_muscle == primary.primary_muscle and primary.primary_muscle != "other":
        score += 12.0
        reasons.append(f"Same target muscle ({primary.primary_muscle})")
    else:
        return -1.0, []

    if candidate.primary_muscle == primary.primary_muscle and primary.primary_muscle != "other":
        score += 18.0

    p_sec = set(primary.secondary_muscles)
    c_sec = set(candidate.secondary_muscles)
    if p_sec and c_sec:
        overlap = len(p_sec & c_sec) / max(len(p_sec | c_sec), 1)
        score += overlap * 10.0

    p_eq = normalize_equipment(primary.equipment)
    c_eq = normalize_equipment(candidate.equipment)
    if prefer_different_equipment and c_eq != p_eq:
        score += 22.0
        reasons.append(f"Different gear ({c_eq.replace('_', ' ')})")
    elif c_eq == p_eq:
        score -= 6.0

    if candidate.template_id in logged_template_ids:
        score += 14.0
        reasons.append("Logged in your history")

    if c_eq == "none" and p_eq not in {"none", "other"}:
        score -= 8.0

    return score, reasons


def rank_backup_candidates(
    primary: ExerciseInfo,
    catalog: list[ExerciseInfo],
    *,
    available_equipment: set[str],
    logged_template_ids: set[str],
    excluded_ids: set[str] | None = None,
    pinned_ids: list[str] | None = None,
    limit: int = 6,
    diversify_top: int = 2,
) -> list[tuple[ExerciseInfo, float, list[str]]]:
    """Rank backup exercises while enforcing equipment diversity in the top picks."""
    excluded = excluded_ids or set()
    pinned = pinned_ids or []
    catalog_by_id = {c.template_id: c for c in catalog}

    scored: list[tuple[ExerciseInfo, float, list[str]]] = []
    for cand in catalog:
        if cand.template_id == primary.template_id or cand.template_id in excluded:
            continue
        if available_equipment and normalize_equipment(cand.equipment) not in available_equipment:
            continue
        sc, reasons = score_backup_candidate(
            primary,
            cand,
            logged_template_ids=logged_template_ids,
        )
        if sc > 0:
            scored.append((cand, sc, reasons))

    scored.sort(key=lambda item: (-item[1], item[0].title))

    selected: list[tuple[ExerciseInfo, float, list[str]]] = []
    selected_ids: set[str] = set()
    used_equipment: set[str] = set()

    for pid in pinned:
        if pid in catalog_by_id and pid != primary.template_id and pid not in excluded:
            cand = catalog_by_id[pid]
            if (
                not available_equipment
                or normalize_equipment(cand.equipment) in available_equipment
            ):
                sc, reasons = score_backup_candidate(
                    primary, cand, logged_template_ids=logged_template_ids
                )
                selected.append((cand, max(sc, 100.0), ["Pinned backup", *reasons]))
                selected_ids.add(pid)
                used_equipment.add(normalize_equipment(cand.equipment))

    # Fill the top `diversify_top` slots preferring distinct equipment types first.
    for cand, sc, reasons in scored:
        if len(selected) >= diversify_top:
            break
        if cand.template_id in selected_ids:
            continue
        eq = normalize_equipment(cand.equipment)
        if eq not in used_equipment:
            selected.append((cand, sc, reasons))
            selected_ids.add(cand.template_id)
            used_equipment.add(eq)

    for cand, sc, reasons in scored:
        if len(selected) >= limit:
            break
        if cand.template_id in selected_ids:
            continue
        selected.append((cand, sc, reasons))
        selected_ids.add(cand.template_id)

    return selected[:limit]

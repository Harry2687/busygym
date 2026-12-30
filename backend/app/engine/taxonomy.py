import re
from dataclasses import dataclass

PATTERN_COMPATIBILITY: dict[str, set[str]] = {
    "horizontal_press": {"incline_press", "decline_press", "dip"},
    "incline_press": {"horizontal_press", "vertical_press"},
    "decline_press": {"horizontal_press", "dip"},
    "dip": {"tricep_extension", "decline_press", "horizontal_press"},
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
    "single arm",
    "one arm",
    "unilateral",
    "concentration",
    "dumbbell row",
    "single leg",
)

CABLE_TITLE_KEYWORDS = (
    "(cable)",
    "cable ",
    " cable",
    "face pull",
    "rope pushdown",
    "triceps pushdown",
    "triceps pressdown",
    "triceps rope",
    "bayesian",
    "straight arm lat pulldown",
    "rope straight arm",
    "single arm lat pulldown",
    "lat pulldown (cable)",
    "seated cable",
)

BODYWEIGHT_BAR_KEYWORDS = (
    "pull up",
    "chin up",
    "chest dip",
    "triceps dip",
    "inverted row",
    "parallel bars",
    "muscle up",
)

COMMERCIAL_STAPLE_TITLES: frozenset[str] = frozenset(
    {
        "bench press (dumbbell)",
        "bench press (barbell)",
        "bench press - close grip (barbell)",
        "incline bench press (dumbbell)",
        "incline bench press (barbell)",
        "incline chest press (machine)",
        "chest press (machine)",
        "butterfly (pec deck)",
        "chest fly (machine)",
        "chest fly (dumbbell)",
        "cable fly crossovers",
        "low cable fly crossovers",
        "shoulder press (dumbbell)",
        "seated shoulder press (dumbbell)",
        "seated shoulder press (machine)",
        "shoulder press (machine)",
        "overhead press (barbell)",
        "overhead press (dumbbell)",
        "seated overhead press (barbell)",
        "lateral raise (dumbbell)",
        "lateral raise (cable)",
        "lateral raise (machine)",
        "rear delt reverse fly (dumbbell)",
        "rear delt reverse fly (cable)",
        "rear delt reverse fly (machine)",
        "face pull",
        "lat pulldown (cable)",
        "lat pulldown (machine)",
        "pull up",
        "chin up",
        "pullover (dumbbell)",
        "seated cable row - v grip",
        "seated cable row - v grip (cable)",
        "seated cable row - bar grip",
        "seated cable row - bar wide grip",
        "dumbbell row",
        "bent over row (barbell)",
        "bent over row (dumbbell)",
        "seated row (machine)",
        "chest supported incline row (dumbbell)",
        "chest supported t bar row",
        "t bar row",
        "iso-lateral high row (machine)",
        "leg press (machine)",
        "hack squat (machine)",
        "squat (barbell)",
        "front squat",
        "goblet squat",
        "bulgarian split squat (dumbbell)",
        "lunge (dumbbell)",
        "reverse lunge (dumbbell)",
        "romanian deadlift (barbell)",
        "romanian deadlift (dumbbell)",
        "lying leg curl (machine)",
        "seated leg curl (machine)",
        "standing leg curls",
        "glute ham raise",
        "leg extension (machine)",
        "standing calf raise (machine)",
        "standing calf raise (dumbbell)",
        "standing calf raise (barbell)",
        "seated calf raise",
        "seated dip machine",
        "triceps rope pushdown",
        "triceps pushdown",
        "overhead triceps extension (cable)",
        "seated triceps extension (dumbbell)",
        "triceps extension (dumbbell)",
        "triceps extension (cable)",
        "triceps extension (barbell)",
        "skullcrusher (barbell)",
        "skullcrusher (dumbbell)",
        "bicep curl (dumbbell)",
        "bicep curl (barbell)",
        "bicep curl (cable)",
        "ez bar biceps curl",
        "hammer curl (dumbbell)",
        "hammer curl (cable)",
        "preacher curl (machine)",
        "preacher curl (dumbbell)",
        "preacher curl (barbell)",
        "seated incline curl (dumbbell)",
        "cable crunch",
        "crunch (machine)",
    }
)

NICHE_FALLBACK_KEYWORDS = (
    "belt squat",
    "sissy squat",
    "nordic",
    "jm press",
    "good morning",
    "single leg standing calf",
    "behind the back",
    "zottman",
    "21s",
    "ring ",
    "floor triceps",
    "on floor",
    "bench dip",
    "deficit",
    "pause ",
    "box squat",
    "zercher",
    "jefferson",
    "guillotine",
    "svend",
    "hex press",
    "jack knife",
    "ball ",
    "negative ",
    "kipping ",
    "sternum ",
    "scapular ",
    "clap ",
    "kneeling ",
    "pistol",
    "jump ",
    "jumping ",
    "frog ",
    "curtsy ",
)

CORE_GYM_EQUIPMENT = {"barbell", "dumbbell", "machine", "cable"}
LOW_PRIORITY_EQUIPMENT_PENALTY: dict[str, float] = {
    "resistance_band": -38.0,
    "suspension": -34.0,
    "other": -26.0,
    "plates": -18.0,
    "kettlebell": -14.0,
}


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
        return is_bilateral_dumbbell_pair(self.title, self.equipment)

    @property
    def is_weighted_bodyweight(self) -> bool:
        low_type = (self.exercise_type or "").lower()
        low_title = self.title.lower()
        return (
            "bodyweight" in low_type
            or "assisted" in low_type
            or "(weighted)" in low_title
            or "(assisted)" in low_title
        )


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


def infer_effective_equipment(title: str, raw_equipment: str) -> str:
    """Fix Hevy API equipment labels for cable stations and unassisted bar/dip movements."""
    eq = normalize_equipment(raw_equipment)
    low = (title or "").lower()
    if "(band)" in low or "resistance band" in low:
        return "resistance_band"
    if eq in {"machine", "other"} and any(k in low for k in CABLE_TITLE_KEYWORDS):
        return "cable"
    if (
        eq == "machine"
        and "(assisted)" not in low
        and "machine" not in low
        and any(k in low for k in BODYWEIGHT_BAR_KEYWORDS)
    ):
        return "none"
    return eq


def normalize_base_exercise_name(title: str) -> str:
    """Strip parenthetical equipment/variant tags to identify the core exercise name."""
    stripped = re.sub(r"\s*\([^)]*\)\s*", " ", (title or "").lower())
    return " ".join(stripped.split())


def _core_station_names(title: str) -> set[str]:
    """Return normalized station names to detect unilateral/grip variants on the same station."""
    base = normalize_base_exercise_name(title)
    base = re.sub(r"\s*-\s*(close grip|wide grip|v grip|bar grip|bar wide grip)\b", "", base)
    for token in ("reverse grip ", "close grip ", "wide grip "):
        base = base.replace(token, " ")

    variants = {base}
    for token in (
        "single arm ",
        "one arm ",
        "unilateral ",
        " single arm",
        " single leg",
        "single leg ",
        "single ",
    ):
        for v in list(variants):
            if token in v:
                variants.add(v.replace(token, " "))

    return {" ".join(v.split()).rstrip("s") for v in variants if v.strip()}


def _is_overhead_lat_pulldown(info: ExerciseInfo) -> bool:
    low = info.title.lower()
    eff_eq = infer_effective_equipment(info.title, info.equipment)
    return "lat pulldown" in low and "straight arm" not in low and eff_eq != "resistance_band"


def is_same_station_conflict(primary: ExerciseInfo, candidate: ExerciseInfo) -> bool:
    """Return True when primary and candidate share the same physical gym station."""
    if _is_overhead_lat_pulldown(primary) and _is_overhead_lat_pulldown(candidate):
        return True

    p_eq = infer_effective_equipment(primary.title, primary.equipment)
    c_eq = infer_effective_equipment(candidate.title, candidate.equipment)

    # Parallel-bar dips (weighted or unweighted) share the same dip station.
    if (
        primary.pattern == "dip"
        and candidate.pattern == "dip"
        and p_eq == "none"
        and c_eq == "none"
    ):
        return True

    if p_eq == c_eq and p_eq in {"machine", "cable", "barbell"}:
        if _core_station_names(primary.title) & _core_station_names(candidate.title):
            return True

    return False


def is_bilateral_dumbbell_pair(title: str, equipment: str) -> bool:
    """Return True when a dumbbell/kettlebell exercise uses two implements logged as combined load."""
    eq = normalize_equipment(equipment)
    if eq not in {"dumbbell", "kettlebell"}:
        return False
    low = title.lower()
    return not any(k in low for k in SINGLE_IMPLEMENT_KEYWORDS)


def is_per_hand_exercise(title: str, equipment: str) -> bool:
    return is_bilateral_dumbbell_pair(title, equipment)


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
    if "pullover" in low or ("straight arm" in low and "pulldown" in low):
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
    if any(k in low for k in ("row", "t-bar", "t bar", "seal row", "inverted row")):
        return "horizontal_row"
    if "shrug" in low:
        return "shrug"
    if any(k in low for k in ("lateral raise", "side raise", "upright row")):
        return "lateral_raise"
    if any(k in low for k in ("front raise",)):
        return "vertical_press"
    if any(k in low for k in ("leg extension", "sissy squat")):
        return "knee_extension"
    if any(k in low for k in ("leg curl", "hamstring curl", "nordic", "glute ham raise")):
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
    routine_sibling_base_names: set[str] | None = None,
    routine_sibling_patterns: set[str] | None = None,
) -> tuple[float, list[str]]:
    """Score a candidate backup against the primary exercise and explain why."""
    if candidate.template_id == primary.template_id:
        return -1.0, []
    if candidate.title.strip().lower() == primary.title.strip().lower():
        return -1.0, []
    if (
        candidate.exercise_type
        in {"duration", "distance_duration", "floors_duration", "steps_duration"}
        and primary.exercise_type == "weight_reps"
    ):
        return -1.0, []
    if is_same_station_conflict(primary, candidate):
        return -1.0, []

    score = 0.0
    reasons: list[str] = []

    p_pat = primary.pattern
    c_pat = candidate.pattern
    if c_pat == p_pat:
        score += 65.0
        reasons.append(f"Same pattern ({p_pat.replace('_', ' ')})")
    elif c_pat in PATTERN_COMPATIBILITY.get(p_pat, set()):
        score += 32.0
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

    p_eq = infer_effective_equipment(primary.title, primary.equipment)
    c_eq = infer_effective_equipment(candidate.title, candidate.equipment)
    if prefer_different_equipment and c_eq != p_eq:
        score += 22.0
        reasons.append(f"Different gear ({c_eq.replace('_', ' ')})")
    elif c_eq == p_eq:
        score -= 6.0

    is_logged = candidate.template_id in logged_template_ids
    if is_logged:
        score += 18.0
        reasons.append("Logged in your history")

    # Prefer loaded commercial-gym gear over bands/suspension/obscure variations unless logged.
    if p_eq in CORE_GYM_EQUIPMENT and c_eq in LOW_PRIORITY_EQUIPMENT_PENALTY and not is_logged:
        score += LOW_PRIORITY_EQUIPMENT_PENALTY[c_eq]

    if (
        c_eq == "none"
        and p_eq in CORE_GYM_EQUIPMENT
        and c_pat not in {"vertical_pull", "dip", "core_flexion", "core_stability"}
    ):
        score -= 22.0

    c_low = candidate.title.lower()
    if c_low in COMMERCIAL_STAPLE_TITLES:
        score += 14.0
    if not is_logged and any(k in c_low for k in NICHE_FALLBACK_KEYWORDS):
        score -= 36.0

    # Match pronated/supinated vertical pulls so standard lat pulldowns prefer Pull Up over Chin Up.
    if p_pat == "vertical_pull" and c_pat == "vertical_pull":
        p_supinated = "reverse grip" in primary.title.lower() or "chin up" in primary.title.lower()
        if p_supinated and c_low == "chin up":
            score += 2.0
        elif not p_supinated and c_low == "pull up":
            score += 2.0

    # Avoid suggesting variants of movements already performed elsewhere in the same routine.
    if routine_sibling_base_names:
        c_base = normalize_base_exercise_name(candidate.title)
        if c_base in routine_sibling_base_names:
            score -= 45.0
    if routine_sibling_patterns and c_pat != p_pat and c_pat in routine_sibling_patterns:
        score -= 18.0

    return score, reasons


def rank_backup_candidates(
    primary: ExerciseInfo,
    catalog: list[ExerciseInfo],
    *,
    available_equipment: set[str],
    logged_template_ids: set[str],
    excluded_ids: set[str] | None = None,
    pinned_ids: list[str] | None = None,
    routine_sibling_ids: set[str] | None = None,
    routine_sibling_base_names: set[str] | None = None,
    routine_sibling_patterns: set[str] | None = None,
    limit: int = 6,
    diversify_top: int = 2,
) -> list[tuple[ExerciseInfo, float, list[str]]]:
    """Rank backup exercises while enforcing equipment diversity and routine deduplication."""
    excluded = excluded_ids or set()
    pinned = pinned_ids or []
    pinned_set = set(pinned)
    siblings = (routine_sibling_ids or set()) - pinned_set
    catalog_by_id = {c.template_id: c for c in catalog}

    def _collect(skip_siblings: bool) -> list[tuple[ExerciseInfo, float, list[str]]]:
        items: list[tuple[ExerciseInfo, float, list[str]]] = []
        for cand in catalog:
            if cand.template_id == primary.template_id or cand.template_id in excluded:
                continue
            if skip_siblings and cand.template_id in siblings:
                continue
            eff_eq = infer_effective_equipment(cand.title, cand.equipment)
            if available_equipment and eff_eq not in available_equipment:
                continue
            sc, reasons = score_backup_candidate(
                primary,
                cand,
                logged_template_ids=logged_template_ids,
                routine_sibling_base_names=routine_sibling_base_names,
                routine_sibling_patterns=routine_sibling_patterns,
            )
            if sc > 0:
                items.append((cand, sc, reasons))
        items.sort(key=lambda item: (-item[1], item[0].title))
        return items

    scored = _collect(skip_siblings=True)
    if not scored and siblings:
        scored = _collect(skip_siblings=False)

    selected: list[tuple[ExerciseInfo, float, list[str]]] = []
    selected_ids: set[str] = set()
    selected_infos: list[ExerciseInfo] = []
    used_equipment: set[str] = set()

    for pid in pinned:
        if pid in catalog_by_id and pid != primary.template_id and pid not in excluded:
            cand = catalog_by_id[pid]
            eff_eq = infer_effective_equipment(cand.title, cand.equipment)
            if not available_equipment or eff_eq in available_equipment:
                sc, reasons = score_backup_candidate(
                    primary, cand, logged_template_ids=logged_template_ids
                )
                selected.append((cand, max(sc, 100.0), ["Pinned backup", *reasons]))
                selected_ids.add(pid)
                selected_infos.append(cand)
                used_equipment.add(eff_eq)

    # Fill the top `diversify_top` slots preferring distinct equipment and distinct stations.
    while len(selected) < diversify_top:
        remaining = [item for item in scored if item[0].template_id not in selected_ids]
        if not remaining:
            break
        best_score = remaining[0][1]
        pick = next(
            (
                item
                for item in remaining
                if infer_effective_equipment(item[0].title, item[0].equipment) not in used_equipment
                and not any(is_same_station_conflict(prev, item[0]) for prev in selected_infos)
                and item[1] >= best_score - 35.0
            ),
            None,
        )
        if pick is None:
            pick = next(
                (
                    item
                    for item in remaining
                    if not any(is_same_station_conflict(prev, item[0]) for prev in selected_infos)
                    and item[1] >= best_score - 35.0
                ),
                remaining[0],
            )
        cand, sc, reasons = pick
        selected.append((cand, sc, reasons))
        selected_ids.add(cand.template_id)
        selected_infos.append(cand)
        used_equipment.add(infer_effective_equipment(cand.title, cand.equipment))

    for cand, sc, reasons in scored:
        if len(selected) >= limit:
            break
        if cand.template_id in selected_ids:
            continue
        selected.append((cand, sc, reasons))
        selected_ids.add(cand.template_id)

    return selected[:limit]

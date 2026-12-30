export interface GymEquipmentProfile {
  max_dumbbell_kg: number | null;
  dumbbell_step: number | null;
  barbell_step: number | null;
  machine_step: number | null;
  step_unit: "kg" | "lbs";
}

export interface UserProfile {
  id: string;
  username: string;
  profile_pic: string | null;
  weight_unit: "kg" | "lbs";
  is_pro: boolean;
  auto_sync_webhook: boolean;
  available_equipment: string[];
  gym_profile: GymEquipmentProfile;
  max_swaps_per_exercise: number;
  last_synced_at: string | null;
  is_demo: boolean;
}

export interface MeResponse {
  authenticated: boolean;
  oauth_configured: boolean;
  user: UserProfile | null;
}

export interface BootstrapResponse extends MeResponse {
  dashboard: DashboardResponse | null;
}

export interface CalibratedSwap {
  backup_template_id: string;
  backup_title: string;
  backup_equipment: string;
  backup_pattern: string;
  tier: "direct" | "estimated" | "uncalibrated" | "custom";
  recommended_weight_kg: number | null;
  display_weight: number | null;
  unit: string;
  per_hand: boolean;
  rep_range_label: string;
  confidence_label: string;
  explanation: string;
  score: number;
  reasons: string[];
  is_pinned: boolean;
  capped_at_max: boolean;
}

export interface NoteDiff {
  exercise_template_id: string;
  exercise_title: string;
  existing_note_id: string | null;
  before: string;
  after: string;
  action: "create" | "update" | "unchanged" | "delete";
  user_note_preserved: boolean;
}

export interface RoutineExerciseItem {
  exercise_template_id: string;
  title: string;
  equipment: string;
  primary_muscle: string;
  pattern: string;
  rep_range_label: string;
  set_count: number;
  primary_last_logged: {
    weight_kg: number;
    reps: number;
    days_ago: number;
  } | null;
  swaps: CalibratedSwap[];
  alternatives: CalibratedSwap[];
  excluded_ids: string[];
  note_diff: NoteDiff;
}

export interface RoutineSummary {
  routine_id: string;
  folder_id: number | null;
  title: string;
  exercises: RoutineExerciseItem[];
}

export interface OutagePreset {
  label: string;
  description: string;
  unavailable: string[];
}

export interface ActiveSnapshot {
  routine_id: string;
  original_title: string;
  applied_title: string;
  blocked_equipment: string[];
  auto_restore_on_workout: boolean;
  created_at: string;
  original_exercises_summary: string[];
}

export interface WebhookStatusSummary {
  enabled: boolean;
  processed_count: number;
  last_event: WebhookLogItem | null;
}

export interface DashboardResponse {
  routines: RoutineSummary[];
  note_diffs: NoteDiff[];
  pending_note_changes: number;
  active_snapshots: ActiveSnapshot[];
  routine_limit_reached: boolean;
  free_routine_limit: number;
  webhook_status: WebhookStatusSummary;
  stats: {
    routine_count: number;
    tracked_exercises: number;
    catalog_size: number;
    pinned_notes_count: number;
  };
  outage_presets: Record<string, OutagePreset>;
  all_equipment: string[];
}

export interface CatalogExercise {
  template_id: string;
  title: string;
  equipment: string;
  primary_muscle: string;
  logged: boolean;
}

export interface SwapLookupResponse {
  exercise: {
    template_id: string;
    title: string;
    equipment: string;
    primary_muscle: string;
    pattern: string;
    last_logged: {
      weight_kg: number;
      reps: number;
      days_ago: number;
    } | null;
  };
  target_reps: number;
  swaps: CalibratedSwap[];
  pinned_note_block: string;
}

export interface ForkPreviewItem {
  original_template_id: string;
  original_title: string;
  original_equipment: string;
  replaced: boolean;
  final_template_id: string;
  final_title: string;
  final_equipment: string;
  rest_seconds: number;
  sets: Array<{ type: string; weight_kg: number | null; reps: number | null }>;
  swap: CalibratedSwap | null;
  alternatives: CalibratedSwap[];
  note: string;
}

export interface ForkPreviewResponse {
  title: string;
  replaced_count: number;
  total_count: number;
  has_active_snapshot: boolean;
  items: ForkPreviewItem[];
}

export interface WebhookLogItem {
  id: number;
  workout_id: string;
  event_type: string;
  status: string;
  detail: string;
  received_at: string;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(path, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  if (!resp.ok) {
    let detail = `Request failed (${resp.status})`;
    try {
      const data = await resp.json();
      if (data?.detail) detail = String(data.detail);
    } catch {
      // Ignore non-JSON error responses.
    }
    throw new Error(detail);
  }
  return resp.json() as Promise<T>;
}

export const api = {
  getBootstrap: () => apiFetch<BootstrapResponse>("/api/bootstrap"),
  getMe: () => apiFetch<MeResponse>("/api/me"),
  enterDemo: () => apiFetch<{ ok: boolean }>("/api/demo/enter", { method: "POST" }),
  resetDemo: () => apiFetch<{ ok: boolean }>("/api/demo/reset", { method: "POST" }),
  syncHevy: (full = false) =>
    apiFetch<{ ok: boolean; demo: boolean; counts: Record<string, number> }>(
      `/api/sync?full=${full}`,
      { method: "POST" },
    ),
  getDashboard: () => apiFetch<DashboardResponse>("/api/dashboard"),
  getSwapCatalog: () => apiFetch<{ items: CatalogExercise[] }>("/api/swaps/catalog"),
  lookupSwaps: (params: { template_id: string; reps: number; exclude_equipment?: string[] }) => {
    const qs = new URLSearchParams({
      template_id: params.template_id,
      reps: String(params.reps),
    });
    if (params.exclude_equipment && params.exclude_equipment.length > 0) {
      qs.set("exclude_equipment", params.exclude_equipment.join(","));
    }
    return apiFetch<SwapLookupResponse>(`/api/swaps/lookup?${qs.toString()}`);
  },
  overrideSwap: (payload: {
    primary_template_id: string;
    backup_template_id: string;
    action: "pin" | "exclude" | "custom_weight" | "reset_primary";
    custom_weight_kg?: number | null;
    custom_rep_range?: string | null;
  }) =>
    apiFetch<{ ok: boolean }>("/api/swaps/override", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  syncNotes: (template_ids?: string[]) =>
    apiFetch<{
      created: number;
      updated: number;
      deleted: number;
      errors: Array<{ exercise_title: string; error: string }>;
    }>("/api/notes/sync", {
      method: "POST",
      body: JSON.stringify({ template_ids: template_ids ?? null }),
    }),
  cleanNotes: () =>
    apiFetch<{
      updated: number;
      deleted: number;
      errors: Array<{ note_id: string; error: string }>;
    }>("/api/notes/clean", { method: "POST" }),
  forkPreview: (payload: {
    routine_id: string;
    unavailable_equipment: string[];
    custom_title?: string;
    swapped_template_ids?: string[];
    kept_template_ids?: string[];
    backup_selections?: Record<string, string>;
  }) =>
    apiFetch<ForkPreviewResponse>("/api/fork/preview", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  forkPush: (payload: {
    routine_id: string;
    unavailable_equipment: string[];
    custom_title?: string;
    swapped_template_ids?: string[];
    kept_template_ids?: string[];
    backup_selections?: Record<string, string>;
  }) =>
    apiFetch<{ routine_id: string; folder_title: string; title: string; demo_mode: boolean }>(
      "/api/fork/push",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),
  forkApplyTemp: (payload: {
    routine_id: string;
    unavailable_equipment: string[];
    custom_title?: string;
    auto_restore_on_workout?: boolean;
    swapped_template_ids?: string[];
    kept_template_ids?: string[];
    backup_selections?: Record<string, string>;
  }) =>
    apiFetch<{
      routine_id: string;
      original_title: string;
      applied_title: string;
      replaced_count: number;
      auto_restore_on_workout: boolean;
      demo_mode: boolean;
    }>("/api/fork/apply-temp", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  forkRestore: (routine_id: string) =>
    apiFetch<{ routine_id: string; restored_title: string; demo_mode: boolean }>(
      "/api/fork/restore",
      {
        method: "POST",
        body: JSON.stringify({ routine_id }),
      },
    ),
  updateSettings: (payload: {
    weight_unit?: "kg" | "lbs";
    available_equipment?: string[];
    max_swaps_per_exercise?: number;
    auto_sync_webhook?: boolean;
    gym_profile?: GymEquipmentProfile;
  }) =>
    apiFetch<{ ok: boolean }>("/api/settings", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  getWebhookLogs: () => apiFetch<{ logs: WebhookLogItem[] }>("/api/webhooks/logs"),
  deleteAccount: (clean_hevy_notes: boolean) =>
    apiFetch<{ ok: boolean }>("/api/account", {
      method: "DELETE",
      body: JSON.stringify({ clean_hevy_notes }),
    }),
};

export function formatEquipment(eq: string): string {
  if (eq === "none") return "Bodyweight";
  return eq
    .split("_")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

export function formatSwapWeight(swap: CalibratedSwap): string {
  if (swap.display_weight === null) {
    return swap.confidence_label === "bodyweight" ? "Bodyweight" : "Start light";
  }
  if (swap.per_hand) {
    const each = Number((swap.display_weight / 2).toFixed(1));
    return `~${swap.display_weight} ${swap.unit} (${each}/ea)`;
  }
  return `~${swap.display_weight} ${swap.unit}`;
}

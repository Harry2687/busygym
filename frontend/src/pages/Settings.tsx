import {
  Activity,
  BookOpen,
  ChevronRight,
  Dumbbell,
  Eraser,
  Monitor,
  Moon,
  RotateCcw,
  Save,
  ShieldCheck,
  Sun,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  api,
  formatEquipment,
  type UserProfile,
  type WebhookLogItem,
  type WebhookStatusSummary,
} from "../api/client";
import { HevyToggle } from "../components/HevyUI";
import type { ThemePreference } from "../theme";

const KG_TO_LBS = 2.20462262185;

function formatDbMaxForUnit(maxKg: number | null, unit: "kg" | "lbs"): string {
  if (maxKg === null || maxKg <= 0) return "";
  const val = unit === "lbs" ? Math.round(maxKg * KG_TO_LBS * 2) / 2 : Math.round(maxKg * 2) / 2;
  return String(val);
}

function formatWebhookTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "Recently";
  return dt.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

interface SettingsProps {
  user: UserProfile;
  allEquipment: string[];
  webhookStatus: WebhookStatusSummary;
  themePreference: ThemePreference;
  onThemeChange: (pref: ThemePreference) => void;
  onRefresh: () => Promise<void>;
  onLoggedOut: () => void;
  onOpenPrivacy: () => void;
  onOpenHowItWorks: () => void;
  onToast: (msg: string, tone?: "success" | "error") => void;
}

export function Settings({
  user,
  allEquipment,
  webhookStatus,
  themePreference,
  onThemeChange,
  onRefresh,
  onLoggedOut,
  onOpenPrivacy,
  onOpenHowItWorks,
  onToast,
}: SettingsProps) {
  const [unit, setUnit] = useState<"kg" | "lbs">(user.weight_unit);
  const [maxSwaps, setMaxSwaps] = useState<number>(user.max_swaps_per_exercise);
  const [equipment, setEquipment] = useState<string[]>(user.available_equipment);
  const [autoWebhook, setAutoWebhook] = useState<boolean>(user.auto_sync_webhook);
  const [maxDbInput, setMaxDbInput] = useState<string>(() =>
    formatDbMaxForUnit(user.gym_profile.max_dumbbell_kg, user.weight_unit),
  );
  const [dbStep, setDbStep] = useState<number | null>(() =>
    user.gym_profile.step_unit === user.weight_unit ? user.gym_profile.dumbbell_step : null,
  );
  const [bbStep, setBbStep] = useState<number | null>(() =>
    user.gym_profile.step_unit === user.weight_unit ? user.gym_profile.barbell_step : null,
  );
  const [machStep, setMachStep] = useState<number | null>(() =>
    user.gym_profile.step_unit === user.weight_unit ? user.gym_profile.machine_step : null,
  );
  const [logs, setLogs] = useState<WebhookLogItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setUnit(user.weight_unit);
    setMaxSwaps(user.max_swaps_per_exercise);
    setEquipment(user.available_equipment);
    setAutoWebhook(user.auto_sync_webhook);
    setMaxDbInput(formatDbMaxForUnit(user.gym_profile.max_dumbbell_kg, user.weight_unit));
    const sameUnit = user.gym_profile.step_unit === user.weight_unit;
    setDbStep(sameUnit ? user.gym_profile.dumbbell_step : null);
    setBbStep(sameUnit ? user.gym_profile.barbell_step : null);
    setMachStep(sameUnit ? user.gym_profile.machine_step : null);
  }, [user]);

  function handleUnitChange(nextUnit: "kg" | "lbs") {
    if (nextUnit === unit) return;
    const parsedMax = parseFloat(maxDbInput);
    if (!Number.isNaN(parsedMax) && parsedMax > 0) {
      const converted =
        nextUnit === "lbs"
          ? Math.round(parsedMax * KG_TO_LBS * 2) / 2
          : Math.round((parsedMax / KG_TO_LBS) * 2) / 2;
      setMaxDbInput(String(converted));
    }
    setUnit(nextUnit);
    // Reset custom steps to Auto when switching units so kg steps aren't misapplied in lbs.
    setDbStep(null);
    setBbStep(null);
    setMachStep(null);
  }

  useEffect(() => {
    api
      .getWebhookLogs()
      .then((res) => setLogs(res.logs))
      .catch(() => setLogs([]));
  }, []);

  function toggleEquipment(eq: string) {
    setEquipment((prev) =>
      prev.includes(eq) ? prev.filter((item) => item !== eq) : [...prev, eq],
    );
  }

  async function handleSave() {
    if (equipment.length === 0) {
      onToast("Select at least one equipment type", "error");
      return;
    }
    let maxDumbbellKg: number | null = null;
    if (maxDbInput.trim() !== "") {
      const parsed = parseFloat(maxDbInput);
      if (Number.isNaN(parsed) || parsed <= 0) {
        onToast("Enter a valid max dumbbell weight or leave blank for no limit", "error");
        return;
      }
      maxDumbbellKg =
        unit === "lbs" ? Number((parsed / KG_TO_LBS).toFixed(4)) : Number(parsed.toFixed(2));
      if (maxDumbbellKg > 200) {
        onToast("Max dumbbell weight per hand looks too high", "error");
        return;
      }
    }
    setSaving(true);
    try {
      await api.updateSettings({
        weight_unit: unit,
        available_equipment: equipment,
        max_swaps_per_exercise: maxSwaps,
        auto_sync_webhook: autoWebhook,
        gym_profile: {
          max_dumbbell_kg: maxDumbbellKg,
          dumbbell_step: dbStep,
          barbell_step: bbStep,
          machine_step: machStep,
          step_unit: unit,
        },
      });
      await onRefresh();
      onToast("Settings saved", "success");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to save", "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleCleanNotes() {
    setCleaning(true);
    try {
      const res = await api.cleanNotes();
      await onRefresh();
      onToast(
        `Cleaned ${res.updated + res.deleted} pinned note(s); personal text kept.`,
        "success",
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Clean failed", "error");
    } finally {
      setCleaning(false);
    }
  }

  async function handleDeleteAccount() {
    setDeleting(true);
    try {
      await api.deleteAccount(true);
      onToast("All BusyGym data deleted", "success");
      onLoggedOut();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Delete failed", "error");
    } finally {
      setDeleting(false);
    }
  }

  async function handleResetDemo() {
    try {
      await api.resetDemo();
      await onRefresh();
      onToast("Demo sandbox reset", "success");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Reset failed", "error");
    }
  }

  const appearanceOptions: Array<{
    value: ThemePreference;
    label: string;
    icon: typeof Sun;
  }> = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
  ];

  return (
    <div className="max-w-2xl space-y-4 pb-28 md:pb-8">
      {/* Appearance Card */}
      <div className="hevy-card rounded-2xl p-5">
        <div className="text-[14px] font-bold text-[var(--hevy-text)]">Appearance</div>
        <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--hevy-subtle)] p-1">
          {appearanceOptions.map((opt) => {
            const Icon = opt.icon;
            const active = themePreference === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onThemeChange(opt.value)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-[13px] font-semibold transition cursor-pointer ${
                  active
                    ? "bg-[var(--hevy-blue)] text-white"
                    : "text-[var(--hevy-text-secondary)] hover:text-[var(--hevy-text)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Preferences Card */}
      <div className="hevy-card rounded-2xl p-5 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset>
            <legend className="block text-[13px] font-semibold text-[var(--hevy-text)]">
              Weight Units
            </legend>
            <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--hevy-subtle)] p-1">
              {(["kg", "lbs"] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => handleUnitChange(u)}
                  className={`rounded-lg py-2 text-[13px] font-semibold uppercase transition cursor-pointer ${
                    unit === u
                      ? "bg-[var(--hevy-blue)] text-white"
                      : "text-[var(--hevy-text-secondary)] hover:text-[var(--hevy-text)]"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="block text-[13px] font-semibold text-[var(--hevy-text)]">
              Backups per Note
            </legend>
            <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--hevy-subtle)] p-1">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setMaxSwaps(n)}
                  className={`rounded-lg py-2 text-[13px] font-semibold transition cursor-pointer tabular-nums ${
                    maxSwaps === n
                      ? "bg-[var(--hevy-blue)] text-white"
                      : "text-[var(--hevy-text-secondary)] hover:text-[var(--hevy-text)]"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        <fieldset>
          <legend className="block text-[13px] font-semibold text-[var(--hevy-text)]">
            My Gym Equipment
          </legend>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {allEquipment.map((eq) => {
              const enabled = equipment.includes(eq);
              return (
                <button
                  key={eq}
                  type="button"
                  onClick={() => toggleEquipment(eq)}
                  className={`rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition cursor-pointer ${
                    enabled
                      ? "bg-[var(--hevy-blue)] text-white"
                      : "bg-[var(--hevy-subtle)] text-[var(--hevy-text-secondary)] hover:text-[var(--hevy-text)]"
                  }`}
                >
                  {formatEquipment(eq)}
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Gym Equipment Profile: Max Dumbbell Ceiling & Custom Weight Increments */}
        <div className="space-y-4 border-t border-[var(--hevy-divider)] pt-4">
          <div className="flex items-center gap-2">
            <Dumbbell className="h-4 w-4 text-[var(--hevy-blue)]" />
            <div>
              <div className="text-[13px] font-semibold text-[var(--hevy-text)]">
                Gym Weight Limits &amp; Increments
              </div>
              <p className="text-[12px] text-[var(--hevy-text-secondary)]">
                Match your gym&apos;s heaviest dumbbells and real plate/stack jumps.
              </p>
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl bg-[var(--hevy-inset)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="max-db-input"
                className="text-[12px] font-semibold text-[var(--hevy-text)]"
              >
                Heaviest Dumbbell (per hand)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="max-db-input"
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min="1"
                  value={maxDbInput}
                  onChange={(e) => setMaxDbInput(e.target.value)}
                  placeholder="No limit"
                  className="w-24 rounded-lg border border-[var(--hevy-border)] bg-[var(--hevy-surface)] px-2.5 py-1.5 text-right font-mono text-[12px] text-[var(--hevy-text)] placeholder:text-[var(--hevy-text-muted)] focus:border-[var(--hevy-blue)] focus:outline-none"
                />
                <span className="text-[12px] text-[var(--hevy-text-secondary)]">{unit}/ea</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "No limit", val: "" },
                ...(unit === "kg"
                  ? [
                      { label: "24 kg", val: "24" },
                      { label: "30 kg", val: "30" },
                      { label: "40 kg", val: "40" },
                      { label: "50 kg", val: "50" },
                    ]
                  : [
                      { label: "50 lb", val: "50" },
                      { label: "65 lb", val: "65" },
                      { label: "80 lb", val: "80" },
                      { label: "100 lb", val: "100" },
                    ]),
              ].map((preset) => {
                const active = maxDbInput.trim() === preset.val;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setMaxDbInput(preset.val)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                      active
                        ? "bg-[var(--hevy-blue)] text-white"
                        : "border border-[var(--hevy-border)] bg-[var(--hevy-surface)] text-[var(--hevy-text-secondary)] hover:text-[var(--hevy-text)]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Swaps heavier than your max dumbbell automatically cap at this weight and scale reps
              upward (or prioritize an uncapped barbell/machine option).
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                {
                  label: `Dumbbell step (${unit}/ea)`,
                  value: dbStep,
                  setter: setDbStep,
                  options: unit === "kg" ? [null, 1, 2, 2.5] : [null, 2.5, 5],
                },
                {
                  label: `Barbell step (${unit})`,
                  value: bbStep,
                  setter: setBbStep,
                  options: unit === "kg" ? [null, 1.25, 2.5, 5] : [null, 2.5, 5, 10],
                },
                {
                  label: `Machine/cable (${unit})`,
                  value: machStep,
                  setter: setMachStep,
                  options: unit === "kg" ? [null, 2.5, 5, 7.5] : [null, 5, 10],
                },
              ] as const
            ).map((field) => (
              <div key={field.label} className="rounded-xl bg-[var(--hevy-inset)] p-3">
                <div className="text-[11px] font-semibold text-[var(--hevy-text)]">
                  {field.label}
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {field.options.map((opt) => {
                    const active = field.value === opt;
                    return (
                      <button
                        key={opt === null ? "auto" : String(opt)}
                        type="button"
                        onClick={() => field.setter(opt)}
                        className={`rounded-lg px-2 py-1 text-[11px] font-semibold tabular-nums transition cursor-pointer ${
                          active
                            ? "bg-[var(--hevy-blue)] text-white"
                            : "bg-[var(--hevy-surface)] text-[var(--hevy-text-secondary)] hover:text-[var(--hevy-text)]"
                        }`}
                      >
                        {opt === null ? "Auto" : opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-xl bg-[var(--hevy-inset)] p-4">
          <div>
            <div className="text-[13px] font-semibold text-[var(--hevy-text)]">
              Auto-update swaps after workouts
            </div>
            <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Automatically refreshes backup weights and restores temporary swaps after you log a
              workout.
            </p>
          </div>
          <HevyToggle
            checked={autoWebhook}
            onChange={setAutoWebhook}
            ariaLabel="Auto-update swaps after workouts"
          />
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--hevy-blue)] py-2.5 text-[14px] font-semibold text-white transition hover:bg-[var(--hevy-blue-hover)] cursor-pointer disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : "Save Changes"}
        </button>
      </div>

      {/* Live Webhook Auto-Refresh Status Card */}
      <div className="hevy-card rounded-2xl p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[var(--hevy-blue)]" />
            <h2 className="text-[13px] font-bold text-[var(--hevy-text)]">
              Webhook Auto-Refresh &amp; Restore
            </h2>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              webhookStatus.enabled
                ? "bg-[var(--hevy-success-bg)] text-[var(--hevy-success-text)]"
                : "bg-[var(--hevy-subtle)] text-[var(--hevy-text-secondary)]"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                webhookStatus.enabled ? "bg-emerald-500" : "bg-[var(--hevy-text-muted)]"
              }`}
            />
            {webhookStatus.enabled ? "Active" : "Manual Sync Only"}
          </span>
        </div>

        <p className="mt-2 text-[12px] leading-relaxed text-[var(--hevy-text-secondary)]">
          {webhookStatus.last_event
            ? `Last webhook (${formatWebhookTime(webhookStatus.last_event.received_at)}): ${webhookStatus.last_event.detail}.`
            : webhookStatus.enabled
              ? "Ready. BusyGym automatically refreshes backup weights and restores temporary swaps when you finish a workout in Hevy."
              : "Enable auto-update above to refresh your Hevy Pinned Notes automatically after every logged workout."}
        </p>

        {logs.length > 0 && (
          <div className="mt-3 space-y-2">
            {logs.slice(0, 5).map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-[var(--hevy-inset)] px-3.5 py-2.5 text-[12px]"
              >
                <div className="min-w-0">
                  <div className="truncate text-[var(--hevy-text)]">{log.detail}</div>
                  <div className="text-[11px] text-[var(--hevy-text-secondary)]">
                    {log.event_type} · {formatWebhookTime(log.received_at)}
                  </div>
                </div>
                <span className="shrink-0 rounded-md bg-[var(--hevy-subtle)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--hevy-text-secondary)]">
                  {log.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Grouped iOS-Style Actions Card */}
      <div className="hevy-card divide-y divide-[var(--hevy-divider)] overflow-hidden rounded-2xl">
        <button
          type="button"
          onClick={onOpenHowItWorks}
          className="flex w-full items-center justify-between px-5 py-4 text-left text-[14px] font-medium text-[var(--hevy-text)] transition hover:bg-[var(--hevy-inset)] cursor-pointer"
        >
          <span className="inline-flex items-center gap-3">
            <BookOpen className="h-[18px] w-[18px] text-[var(--hevy-blue)]" />
            How Weight Estimates Work
          </span>
          <ChevronRight className="h-4 w-4 text-[var(--hevy-text-muted)]" />
        </button>

        <button
          type="button"
          onClick={onOpenPrivacy}
          className="flex w-full items-center justify-between px-5 py-4 text-left text-[14px] font-medium text-[var(--hevy-text)] transition hover:bg-[var(--hevy-inset)] cursor-pointer"
        >
          <span className="inline-flex items-center gap-3">
            <ShieldCheck className="h-[18px] w-[18px] text-[var(--hevy-blue)]" />
            Privacy &amp; Data Handling
          </span>
          <ChevronRight className="h-4 w-4 text-[var(--hevy-text-muted)]" />
        </button>

        <button
          type="button"
          onClick={handleCleanNotes}
          disabled={cleaning}
          className="flex w-full items-center justify-between px-5 py-4 text-left text-[14px] font-medium text-[var(--hevy-text)] transition hover:bg-[var(--hevy-inset)] cursor-pointer disabled:opacity-50"
        >
          <span className="inline-flex items-center gap-3">
            <Eraser className="h-[18px] w-[18px] text-[var(--hevy-text-secondary)]" />
            {cleaning ? "Cleaning Hevy notes..." : "Remove BusyGym Blocks from Hevy Notes"}
          </span>
          <ChevronRight className="h-4 w-4 text-[var(--hevy-text-muted)]" />
        </button>

        {user.is_demo && (
          <button
            type="button"
            onClick={handleResetDemo}
            className="flex w-full items-center justify-between px-5 py-4 text-left text-[14px] font-medium text-[var(--hevy-text)] transition hover:bg-[var(--hevy-inset)] cursor-pointer"
          >
            <span className="inline-flex items-center gap-3">
              <RotateCcw className="h-[18px] w-[18px] text-[var(--hevy-text-secondary)]" />
              Reset Demo Sandbox
            </span>
            <ChevronRight className="h-4 w-4 text-[var(--hevy-text-muted)]" />
          </button>
        )}

        <div className="px-5 py-4">
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-3 text-[14px] font-medium text-[var(--hevy-danger-text)] transition hover:opacity-80 cursor-pointer"
            >
              <Trash2 className="h-[18px] w-[18px]" />
              Disconnect &amp; Delete All Data
            </button>
          ) : (
            <div className="space-y-3">
              <p className="text-[13px] text-[var(--hevy-danger-text)]">
                Strips BusyGym blocks from Hevy notes and permanently deletes all tokens and cached
                history.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDeleteAccount}
                  disabled={deleting}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-rose-500 cursor-pointer disabled:opacity-50"
                >
                  {deleting ? "Deleting..." : "Confirm Delete"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-xl bg-[var(--hevy-subtle)] px-4 py-2 text-[13px] font-semibold text-[var(--hevy-text)] hover:bg-[var(--hevy-hover)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import {
  BookOpen,
  ChevronRight,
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
import { api, formatEquipment, type UserProfile, type WebhookLogItem } from "../api/client";
import { HevyToggle } from "../components/HevyUI";
import type { ThemePreference } from "../theme";

interface SettingsProps {
  user: UserProfile;
  allEquipment: string[];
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
  }, [user]);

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
    setSaving(true);
    try {
      await api.updateSettings({
        weight_unit: unit,
        available_equipment: equipment,
        max_swaps_per_exercise: maxSwaps,
        auto_sync_webhook: autoWebhook,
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
        <p className="mt-0.5 text-[12px] text-[var(--hevy-text-secondary)]">
          Switch between Hevy Web Light and Hevy App OLED Dark.
        </p>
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
                  onClick={() => setUnit(u)}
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

        <div className="flex items-center justify-between gap-4 rounded-xl bg-[var(--hevy-inset)] p-4">
          <div>
            <div className="text-[13px] font-semibold text-[var(--hevy-text)]">
              Auto-update swaps after workouts
            </div>
            <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Recalculates backup weights when Hevy sends a{" "}
              <span className="font-mono">workout.created</span> webhook.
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

      {logs.length > 0 && (
        <div className="hevy-card rounded-2xl p-5">
          <h2 className="text-[13px] font-bold text-[var(--hevy-text)]">Recent Webhook Activity</h2>
          <div className="mt-3 space-y-2">
            {logs.slice(0, 5).map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-[var(--hevy-inset)] px-3.5 py-2.5 text-[12px]"
              >
                <span className="truncate text-[var(--hevy-text)]">{log.detail}</span>
                <span className="shrink-0 rounded-md bg-[var(--hevy-subtle)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--hevy-text-secondary)]">
                  {log.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Grouped iOS-Style Actions Card */}
      <div className="hevy-card divide-y divide-[var(--hevy-divider)] overflow-hidden rounded-2xl">
        <button
          type="button"
          onClick={onOpenHowItWorks}
          className="flex w-full items-center justify-between px-5 py-4 text-left text-[14px] font-medium text-[var(--hevy-text)] transition hover:bg-[var(--hevy-inset)] cursor-pointer"
        >
          <span className="inline-flex items-center gap-3">
            <BookOpen className="h-[18px] w-[18px] text-[var(--hevy-blue)]" />
            How Calibration Works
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

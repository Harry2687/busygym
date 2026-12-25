import { useEffect, useState } from "react";
import { Bell, Eraser, RotateCcw, Save, Trash2 } from "lucide-react";
import { UserProfile, WebhookLogItem, api, formatEquipment } from "../api/client";

interface SettingsProps {
  user: UserProfile;
  allEquipment: string[];
  onRefresh: () => Promise<void>;
  onLoggedOut: () => void;
  onToast: (msg: string, tone?: "success" | "error") => void;
}

export function Settings({
  user,
  allEquipment,
  onRefresh,
  onLoggedOut,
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
      onToast("Select at least one available equipment type", "error");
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
      onToast("Settings saved and swaps recalculated", "success");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to save settings", "error");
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
        `Removed BusyGym blocks from ${res.updated + res.deleted} pinned note(s); personal notes preserved.`,
        "success",
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to clean notes", "error");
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
      onToast(err instanceof Error ? err.message : "Failed to delete account", "error");
    } finally {
      setDeleting(false);
    }
  }

  async function handleResetDemo() {
    try {
      await api.resetDemo();
      await onRefresh();
      onToast("Demo sandbox reset to initial state", "success");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Reset failed", "error");
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-6">
        <div>
          <h1 className="text-xl font-bold text-white">Gym Profile &amp; Calibration Settings</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Configure the equipment your gym actually has so BusyGym only suggests realistic backups.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Weight Units
            </label>
            <div className="mt-2 flex gap-2">
              {(["kg", "lbs"] as const).map((u) => (
                <button
                  key={u}
                  onClick={() => setUnit(u)}
                  className={`flex-1 rounded-xl border py-2 text-sm font-semibold uppercase transition cursor-pointer ${
                    unit === u
                      ? "border-amber-400 bg-amber-400/15 text-amber-300"
                      : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Backups per Pinned Note
            </label>
            <div className="mt-2 flex gap-2">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  onClick={() => setMaxSwaps(n)}
                  className={`flex-1 rounded-xl border py-2 text-sm font-semibold transition cursor-pointer ${
                    maxSwaps === n
                      ? "border-amber-400 bg-amber-400/15 text-amber-300"
                      : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Equipment Available at Your Gym
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {allEquipment.map((eq) => {
              const enabled = equipment.includes(eq);
              return (
                <button
                  key={eq}
                  onClick={() => toggleEquipment(eq)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    enabled
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                      : "border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  {formatEquipment(eq)}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex items-start gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4 cursor-pointer">
          <input
            type="checkbox"
            checked={autoWebhook}
            onChange={(e) => setAutoWebhook(e.target.checked)}
            className="mt-1 h-4 w-4 accent-amber-400"
          />
          <div>
            <div className="text-sm font-semibold text-white">
              Auto-refresh Pinned Notes after workouts (Webhook)
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              When Hevy sends a <span className="font-mono">workout.created</span> event to BusyGym, recalculate affected backup weights and update only changed BusyGym swap blocks automatically. Leave unchecked if you prefer manual diff-and-sync control.
            </p>
          </div>
        </label>

        <div className="flex justify-end">
          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-300 cursor-pointer disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-amber-400" />
          <h2 className="text-base font-bold text-white">Recent Webhook Activity</h2>
        </div>
        <p className="mt-1 text-xs text-zinc-400">
          Endpoint: <span className="font-mono text-zinc-300">POST /api/webhooks/hevy</span> (verifies <span className="font-mono">Hevy-Signature</span> HMAC-SHA256 and returns HTTP 200 immediately).
        </p>

        {logs.length === 0 ? (
          <p className="mt-4 text-xs text-zinc-500">No webhook deliveries recorded yet.</p>
        ) : (
          <div className="mt-4 space-y-2">
            {logs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-mono text-zinc-200">{log.event_type}</span>
                  <span className="mx-2 text-zinc-600">·</span>
                  <span className="text-zinc-400">{log.detail}</span>
                </div>
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
                  {log.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-6 space-y-4">
        <h2 className="text-base font-bold text-white">Cleanup &amp; Account Data</h2>
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleCleanNotes}
            disabled={cleaning}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 cursor-pointer disabled:opacity-50"
          >
            <Eraser className="h-4 w-4" />
            {cleaning ? "Cleaning..." : "Strip BusyGym Blocks from Hevy Notes"}
          </button>

          {user.is_demo && (
            <button
              onClick={handleResetDemo}
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              Reset Demo Sandbox
            </button>
          )}
        </div>

        <div className="border-t border-rose-500/20 pt-4">
          {!confirmDelete ? (
            <button
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-2 text-sm font-medium text-rose-400 transition hover:text-rose-300 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              Disconnect &amp; Delete All My BusyGym Data
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-rose-200">
                This strips BusyGym swap blocks from Hevy notes and permanently wipes your tokens and cached history from BusyGym.
              </span>
              <button
                onClick={handleDeleteAccount}
                disabled={deleting}
                className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Confirm Permanent Delete"}
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

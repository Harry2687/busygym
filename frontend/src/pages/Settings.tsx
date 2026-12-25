import { useEffect, useState } from "react";
import { ChevronRight, Eraser, RotateCcw, Save, ShieldCheck, Trash2 } from "lucide-react";
import { UserProfile, WebhookLogItem, api, formatEquipment } from "../api/client";

interface SettingsProps {
  user: UserProfile;
  allEquipment: string[];
  onRefresh: () => Promise<void>;
  onLoggedOut: () => void;
  onOpenPrivacy: () => void;
  onToast: (msg: string, tone?: "success" | "error") => void;
}

export function Settings({
  user,
  allEquipment,
  onRefresh,
  onLoggedOut,
  onOpenPrivacy,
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
      onToast(`Cleaned ${res.updated + res.deleted} pinned note(s); personal text kept.`, "success");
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

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-20 md:pb-6">
      <div className="rounded-2xl border border-[#222226] bg-[#161618] p-4 sm:p-5 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-zinc-400">Weight Units</label>
            <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-xl bg-[#0E0E10] p-1">
              {(["kg", "lbs"] as const).map((u) => (
                <button
                  key={u}
                  onClick={() => setUnit(u)}
                  className={`rounded-lg py-2 text-xs font-semibold uppercase transition cursor-pointer ${
                    unit === u ? "bg-[#1780EA] text-white" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-400">
              Backups per Note
            </label>
            <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-xl bg-[#0E0E10] p-1">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  onClick={() => setMaxSwaps(n)}
                  className={`rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
                    maxSwaps === n ? "bg-[#1780EA] text-white" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-zinc-400">My Gym Equipment</label>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {allEquipment.map((eq) => {
              const enabled = equipment.includes(eq);
              return (
                <button
                  key={eq}
                  onClick={() => toggleEquipment(eq)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    enabled
                      ? "border-[#1780EA]/50 bg-[#1780EA]/15 text-[#58A9FF]"
                      : "border-[#26262A] bg-[#0E0E10] text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  {formatEquipment(eq)}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex items-start gap-3 rounded-xl bg-[#0E0E10] p-3.5 cursor-pointer">
          <input
            type="checkbox"
            checked={autoWebhook}
            onChange={(e) => setAutoWebhook(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[#1780EA]"
          />
          <div>
            <div className="text-xs font-semibold text-white">
              Auto-update swaps after workouts
            </div>
            <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
              Recalculates backup weights when Hevy sends a <span className="font-mono">workout.created</span> webhook.
            </p>
          </div>
        </label>

        <button
          onClick={handleSave}
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1780EA] py-2.5 text-sm font-semibold text-white transition hover:bg-[#2B8FF5] cursor-pointer disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : "Save Changes"}
        </button>
      </div>

      {logs.length > 0 && (
        <div className="rounded-2xl border border-[#222226] bg-[#161618] p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Recent Webhook Activity
          </h2>
          <div className="mt-2.5 space-y-1.5">
            {logs.slice(0, 5).map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-[#0E0E10] px-3 py-2 text-xs"
              >
                <span className="truncate text-zinc-300">{log.detail}</span>
                <span className="shrink-0 rounded bg-[#1E1E22] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                  {log.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-[#222226] bg-[#161618] divide-y divide-[#222226]">
        <button
          onClick={onOpenPrivacy}
          className="flex w-full items-center justify-between px-4 py-3.5 text-left text-sm text-zinc-200 transition hover:bg-[#1C1C20] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-[#3B97F2]" />
            Privacy &amp; Data Handling
          </span>
          <ChevronRight className="h-4 w-4 text-zinc-500" />
        </button>

        <button
          onClick={handleCleanNotes}
          disabled={cleaning}
          className="flex w-full items-center justify-between px-4 py-3.5 text-left text-sm text-zinc-200 transition hover:bg-[#1C1C20] cursor-pointer disabled:opacity-50"
        >
          <span className="inline-flex items-center gap-2.5">
            <Eraser className="h-4 w-4 text-zinc-400" />
            {cleaning ? "Cleaning Hevy notes..." : "Remove BusyGym Blocks from Hevy Notes"}
          </span>
        </button>

        {user.is_demo && (
          <button
            onClick={handleResetDemo}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left text-sm text-zinc-200 transition hover:bg-[#1C1C20] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2.5">
              <RotateCcw className="h-4 w-4 text-zinc-400" />
              Reset Demo Sandbox
            </span>
          </button>
        )}

        <div className="px-4 py-3.5">
          {!confirmDelete ? (
            <button
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-2.5 text-sm font-medium text-rose-400 hover:text-rose-300 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              Disconnect &amp; Delete All Data
            </button>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs text-rose-200">
                Strips BusyGym blocks from Hevy notes and permanently deletes all tokens and cached history.
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleDeleteAccount}
                  disabled={deleting}
                  className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer disabled:opacity-50"
                >
                  {deleting ? "Deleting..." : "Confirm Delete"}
                </button>
                <button
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-lg px-3 py-2 text-xs text-zinc-400 hover:text-white cursor-pointer"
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

import { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  Info,
  Pin,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import {
  CalibratedSwap,
  DashboardResponse,
  NoteDiff,
  RoutineExerciseItem,
  api,
  formatEquipment,
  formatSwapWeight,
} from "../api/client";

interface DashboardProps {
  data: DashboardResponse;
  weightUnit: "kg" | "lbs";
  isDemo: boolean;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: "success" | "error") => void;
}

function tierBadgeStyle(tier: CalibratedSwap["tier"]): string {
  switch (tier) {
    case "direct":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
    case "estimated":
      return "border-amber-500/30 bg-amber-500/10 text-amber-300";
    case "custom":
      return "border-sky-500/30 bg-sky-500/10 text-sky-300";
    default:
      return "border-zinc-700 bg-zinc-800/80 text-zinc-300";
  }
}

export function Dashboard({
  data,
  weightUnit,
  isDemo,
  onRefresh,
  onToast,
}: DashboardProps) {
  const [selectedRoutineId, setSelectedRoutineId] = useState<string>(
    data.routines[0]?.routine_id ?? "",
  );
  const [expandedAlt, setExpandedAlt] = useState<Record<string, boolean>>({});
  const [expandedDiff, setExpandedDiff] = useState<Record<string, boolean>>({});
  const [editingWeight, setEditingWeight] = useState<{
    primaryId: string;
    backupId: string;
    value: string;
  } | null>(null);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [selectedDiffIds, setSelectedDiffIds] = useState<Record<string, boolean>>({});
  const [syncing, setSyncing] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const activeRoutine =
    data.routines.find((r) => r.routine_id === selectedRoutineId) ?? data.routines[0];

  const changedDiffs = data.note_diffs.filter((d) => d.action !== "unchanged");

  function openSyncModal() {
    const initial: Record<string, boolean> = {};
    for (const d of changedDiffs) {
      initial[d.exercise_template_id] = true;
    }
    setSelectedDiffIds(initial);
    setSyncModalOpen(true);
  }

  async function handleSyncConfirmed() {
    const ids = Object.entries(selectedDiffIds)
      .filter(([, checked]) => checked)
      .map(([id]) => id);
    if (!ids.length) {
      setSyncModalOpen(false);
      return;
    }
    setSyncing(true);
    try {
      const res = await api.syncNotes(ids);
      setSyncModalOpen(false);
      await onRefresh();
      const total = res.created + res.updated + res.deleted;
      if (res.errors.length) {
        onToast(
          `Synced ${total} note(s), with ${res.errors.length} error(s): ${res.errors[0].error}`,
          "error",
        );
      } else {
        onToast(
          isDemo
            ? `Updated ${total} pinned note(s) in Demo Mode`
            : `Synced ${total} pinned note(s) directly to Hevy`,
          "success",
        );
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to sync pinned notes", "error");
    } finally {
      setSyncing(false);
    }
  }

  async function handleOverride(
    primaryId: string,
    backupId: string,
    action: "pin" | "exclude" | "reset_primary",
  ) {
    setBusyAction(`${primaryId}:${backupId}:${action}`);
    try {
      await api.overrideSwap({
        primary_template_id: primaryId,
        backup_template_id: backupId,
        action,
      });
      await onRefresh();
      onToast(
        action === "pin"
          ? "Pinned backup swap"
          : action === "exclude"
            ? "Hidden suggestion"
            : "Reset custom overrides",
        "success",
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Update failed", "error");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveCustomWeight(primaryId: string, backupId: string) {
    if (!editingWeight) return;
    const raw = parseFloat(editingWeight.value);
    if (Number.isNaN(raw) || raw <= 0) {
      onToast("Enter a positive number for weight", "error");
      return;
    }
    const kg = weightUnit === "lbs" ? raw / 2.20462262185 : raw;
    setBusyAction(`${primaryId}:${backupId}:weight`);
    try {
      await api.overrideSwap({
        primary_template_id: primaryId,
        backup_template_id: backupId,
        action: "custom_weight",
        custom_weight_kg: Number(kg.toFixed(2)),
      });
      setEditingWeight(null);
      await onRefresh();
      onToast("Saved custom backup weight", "success");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to save weight", "error");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-white">Calibrated Swap Sheet</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {data.stats.routine_count} routine(s) · {data.stats.tracked_exercises} exercises calibrated from your history · {data.stats.pinned_notes_count} active pinned note(s)
          </p>
        </div>

        <button
          onClick={openSyncModal}
          disabled={changedDiffs.length === 0}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-300 cursor-pointer disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
        >
          <UploadCloud className="h-4 w-4" />
          {changedDiffs.length > 0
            ? `Review & Sync Notes (${changedDiffs.length})`
            : "All Pinned Notes Up to Date"}
        </button>
      </div>

      {data.routines.length === 0 ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-10 text-center">
          <p className="text-base font-medium text-zinc-200">No Hevy routines found yet</p>
          <p className="mt-1 text-sm text-zinc-400">
            Create at least one routine in Hevy, then hit Sync in the top bar to generate calibrated swaps.
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {data.routines.map((r) => {
              const active = activeRoutine?.routine_id === r.routine_id;
              return (
                <button
                  key={r.routine_id}
                  onClick={() => setSelectedRoutineId(r.routine_id)}
                  className={`rounded-xl px-3.5 py-2 text-sm font-medium transition cursor-pointer ${
                    active
                      ? "bg-zinc-100 text-zinc-950"
                      : "border border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700 hover:text-white"
                  }`}
                >
                  {r.title}
                  <span className={`ml-2 text-xs ${active ? "text-zinc-600" : "text-zinc-500"}`}>
                    {r.exercises.length}
                  </span>
                </button>
              );
            })}
          </div>

          {activeRoutine && (
            <div className="space-y-4">
              {activeRoutine.exercises.map((ex) => (
                <ExerciseSwapCard
                  key={`${activeRoutine.routine_id}-${ex.exercise_template_id}`}
                  ex={ex}
                  weightUnit={weightUnit}
                  showAlts={!!expandedAlt[ex.exercise_template_id]}
                  showDiff={!!expandedDiff[ex.exercise_template_id]}
                  editingWeight={editingWeight}
                  busyAction={busyAction}
                  onToggleAlts={() =>
                    setExpandedAlt((prev) => ({
                      ...prev,
                      [ex.exercise_template_id]: !prev[ex.exercise_template_id],
                    }))
                  }
                  onToggleDiff={() =>
                    setExpandedDiff((prev) => ({
                      ...prev,
                      [ex.exercise_template_id]: !prev[ex.exercise_template_id],
                    }))
                  }
                  onStartEditWeight={(backupId, current) =>
                    setEditingWeight({
                      primaryId: ex.exercise_template_id,
                      backupId,
                      value: current !== null ? String(current) : "",
                    })
                  }
                  onChangeEditWeight={(value) =>
                    setEditingWeight((prev) => (prev ? { ...prev, value } : null))
                  }
                  onCancelEditWeight={() => setEditingWeight(null)}
                  onSaveWeight={(backupId) =>
                    handleSaveCustomWeight(ex.exercise_template_id, backupId)
                  }
                  onOverride={handleOverride}
                />
              ))}
            </div>
          )}
        </>
      )}

      {syncModalOpen && (
        <SyncDiffModal
          diffs={changedDiffs}
          selected={selectedDiffIds}
          syncing={syncing}
          isDemo={isDemo}
          onToggle={(id) =>
            setSelectedDiffIds((prev) => ({ ...prev, [id]: !prev[id] }))
          }
          onClose={() => setSyncModalOpen(false)}
          onConfirm={handleSyncConfirmed}
        />
      )}
    </div>
  );
}

interface ExerciseSwapCardProps {
  ex: RoutineExerciseItem;
  weightUnit: "kg" | "lbs";
  showAlts: boolean;
  showDiff: boolean;
  editingWeight: { primaryId: string; backupId: string; value: string } | null;
  busyAction: string | null;
  onToggleAlts: () => void;
  onToggleDiff: () => void;
  onStartEditWeight: (backupId: string, current: number | null) => void;
  onChangeEditWeight: (val: string) => void;
  onCancelEditWeight: () => void;
  onSaveWeight: (backupId: string) => void;
  onOverride: (
    primaryId: string,
    backupId: string,
    action: "pin" | "exclude" | "reset_primary",
  ) => void;
}

function ExerciseSwapCard({
  ex,
  weightUnit,
  showAlts,
  showDiff,
  editingWeight,
  busyAction,
  onToggleAlts,
  onToggleDiff,
  onStartEditWeight,
  onChangeEditWeight,
  onCancelEditWeight,
  onSaveWeight,
  onOverride,
}: ExerciseSwapCardProps) {
  const hasOverrides = ex.excluded_ids.length > 0 || ex.swaps.some((s) => s.is_pinned || s.tier === "custom");

  return (
    <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-white">{ex.title}</h2>
            <span className="rounded-md border border-zinc-700 bg-zinc-800/80 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
              {formatEquipment(ex.equipment)}
            </span>
            <span className="rounded-md bg-zinc-800/60 px-2 py-0.5 text-[11px] text-zinc-400">
              {ex.set_count} sets x {ex.rep_range_label}
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Pattern: <span className="text-zinc-400">{ex.pattern.replaceAll("_", " ")}</span>
            {ex.primary_last_logged && (
              <>
                {" · "}Last logged:{" "}
                <span className="tabular-nums text-zinc-300">
                  {weightUnit === "lbs"
                    ? `${Math.round(ex.primary_last_logged.weight_kg * 2.20462)} lbs`
                    : `${ex.primary_last_logged.weight_kg} kg`}{" "}
                  x {ex.primary_last_logged.reps}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {hasOverrides && (
            <button
              onClick={() => onOverride(ex.exercise_template_id, "", "reset_primary")}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1 text-xs text-zinc-400 transition hover:border-zinc-500 hover:text-zinc-200 cursor-pointer"
              title="Reset custom pins, weights, and exclusions"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
          <button
            onClick={onToggleDiff}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:border-zinc-600 cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5 text-amber-400" />
            Note Diff
            {ex.note_diff.action !== "unchanged" && (
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            )}
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {ex.swaps.map((swap) => {
          const isEditing =
            editingWeight?.primaryId === ex.exercise_template_id &&
            editingWeight?.backupId === swap.backup_template_id;

          return (
            <div
              key={swap.backup_template_id}
              className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      {swap.is_pinned && <Pin className="h-3.5 w-3.5 text-amber-400" />}
                      <span className="text-sm font-semibold text-zinc-100">
                        {swap.backup_title}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[11px] text-zinc-400">
                        {formatEquipment(swap.backup_equipment)}
                      </span>
                      <span
                        className={`rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${tierBadgeStyle(swap.tier)}`}
                      >
                        {swap.confidence_label}
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="font-mono text-sm font-bold tabular-nums text-amber-300">
                      {formatSwapWeight(swap)}
                    </div>
                    <div className="text-[11px] text-zinc-500">x {swap.rep_range_label}</div>
                  </div>
                </div>

                <p className="mt-2.5 flex items-start gap-1.5 text-xs leading-relaxed text-zinc-400">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
                  {swap.explanation}
                </p>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-2.5">
                {isEditing ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.5"
                      value={editingWeight.value}
                      onChange={(e) => onChangeEditWeight(e.target.value)}
                      placeholder={weightUnit}
                      className="w-20 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                    <span className="text-xs text-zinc-400">
                      {weightUnit}
                      {swap.per_hand ? "/ea" : ""}
                    </span>
                    <button
                      onClick={() => onSaveWeight(swap.backup_template_id)}
                      className="rounded-md bg-amber-400 px-2 py-1 text-xs font-semibold text-zinc-950 cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      onClick={onCancelEditWeight}
                      className="rounded-md px-1.5 py-1 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() =>
                      onStartEditWeight(swap.backup_template_id, swap.display_weight)
                    }
                    className="inline-flex items-center gap-1 text-xs text-zinc-400 transition hover:text-amber-300 cursor-pointer"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    Adjust weight
                  </button>
                )}

                <button
                  onClick={() =>
                    onOverride(ex.exercise_template_id, swap.backup_template_id, "exclude")
                  }
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-1 text-xs text-zinc-500 transition hover:text-rose-400 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Replace
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {ex.alternatives.length > 0 && (
        <div className="mt-3">
          <button
            onClick={onToggleAlts}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-400 transition hover:text-zinc-200 cursor-pointer"
          >
            {showAlts ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            {showAlts
              ? "Hide other candidates"
              : `See ${ex.alternatives.length} more calibrated alternative(s)`}
          </button>

          {showAlts && (
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              {ex.alternatives.map((alt) => (
                <div
                  key={alt.backup_template_id}
                  className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-950/50 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-zinc-200">{alt.backup_title}</div>
                    <div className="text-zinc-500">
                      {formatEquipment(alt.backup_equipment)} ·{" "}
                      <span className="font-mono text-zinc-300">{formatSwapWeight(alt)}</span>{" "}
                      ({alt.confidence_label})
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      onOverride(ex.exercise_template_id, alt.backup_template_id, "pin")
                    }
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-700 px-2 py-1 font-medium text-zinc-200 transition hover:border-amber-400 hover:text-amber-300 cursor-pointer"
                  >
                    <Pin className="h-3 w-3" />
                    Pin
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showDiff && (
        <div className="mt-4 grid gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 md:grid-cols-2">
          <div>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Current Hevy Pinned Note
            </div>
            <pre className="whitespace-pre-wrap break-words font-mono text-xs text-zinc-400">
              {ex.note_diff.before || "(No existing pinned note)"}
            </pre>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                After BusyGym Sync ({ex.note_diff.action})
              </span>
              {ex.note_diff.user_note_preserved && (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                  <Check className="h-3 w-3" />
                  Personal note preserved
                </span>
              )}
            </div>
            <pre className="whitespace-pre-wrap break-words font-mono text-xs text-zinc-200">
              {ex.note_diff.after || "(Empty)"}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

interface SyncDiffModalProps {
  diffs: NoteDiff[];
  selected: Record<string, boolean>;
  syncing: boolean;
  isDemo: boolean;
  onToggle: (id: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

function SyncDiffModal({
  diffs,
  selected,
  syncing,
  isDemo,
  onToggle,
  onClose,
  onConfirm,
}: SyncDiffModalProps) {
  const chosenCount = Object.values(selected).filter(Boolean).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-white">
              Review Hevy Pinned Note Changes
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Every personal note you wrote stays intact. Only the bounded BusyGym swap block is added or updated.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {diffs.map((d) => (
            <label
              key={d.exercise_template_id}
              className="block rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={!!selected[d.exercise_template_id]}
                    onChange={() => onToggle(d.exercise_template_id)}
                    className="h-4 w-4 accent-amber-400"
                  />
                  <span className="text-sm font-semibold text-white">{d.exercise_title}</span>
                  <span className="rounded bg-amber-400/10 px-1.5 py-0.5 text-[11px] font-medium uppercase text-amber-300">
                    {d.action}
                  </span>
                </div>
                {d.user_note_preserved && (
                  <span className="text-[11px] text-emerald-400">Personal note preserved</span>
                )}
              </div>

              <div className="mt-3 grid gap-2.5 md:grid-cols-2">
                <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/60 p-2.5">
                  <div className="mb-1 text-[10px] uppercase tracking-wider text-zinc-500">Before</div>
                  <pre className="whitespace-pre-wrap break-words font-mono text-[11px] text-zinc-400">
                    {d.before || "(none)"}
                  </pre>
                </div>
                <div className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-2.5">
                  <div className="mb-1 text-[10px] uppercase tracking-wider text-amber-300">After</div>
                  <pre className="whitespace-pre-wrap break-words font-mono text-[11px] text-zinc-100">
                    {d.after}
                  </pre>
                </div>
              </div>
            </label>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-zinc-800 px-5 py-4">
          <span className="text-xs text-zinc-400">
            {isDemo ? "Demo Mode: saves to local sandbox" : "Writes via Hevy /v1/pinned_notes API"}
          </span>
          <div className="flex items-center gap-2.5">
            <button
              onClick={onClose}
              className="rounded-xl border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={onConfirm}
              disabled={syncing || chosenCount === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-300 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {syncing ? "Syncing..." : `Sync ${chosenCount} Note(s)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

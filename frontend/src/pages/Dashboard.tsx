import { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Pin,
  RotateCcw,
  SlidersHorizontal,
  StickyNote,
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

function tierBadgeClass(tier: CalibratedSwap["tier"]): string {
  switch (tier) {
    case "direct":
      return "bg-emerald-500/15 text-emerald-300";
    case "estimated":
      return "bg-[#1780EA]/15 text-[#58A9FF]";
    case "custom":
      return "bg-sky-500/15 text-sky-300";
    default:
      return "bg-[#26262A] text-zinc-400";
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
  const [expandedSwapKey, setExpandedSwapKey] = useState<string | null>(null);
  const [expandedAltsId, setExpandedAltsId] = useState<string | null>(null);
  const [previewNoteDiff, setPreviewNoteDiff] = useState<NoteDiff | null>(null);
  const [weightInput, setWeightInput] = useState<string>("");
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [selectedDiffIds, setSelectedDiffIds] = useState<Record<string, boolean>>({});
  const [syncing, setSyncing] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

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
        onToast(`Synced ${total}, ${res.errors.length} error(s): ${res.errors[0].error}`, "error");
      } else {
        onToast(
          isDemo ? `Updated ${total} note(s) in Demo` : `Synced ${total} pinned note(s) to Hevy`,
          "success",
        );
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Sync failed", "error");
    } finally {
      setSyncing(false);
    }
  }

  async function handleOverride(
    primaryId: string,
    backupId: string,
    action: "pin" | "exclude" | "reset_primary",
  ) {
    setBusyKey(`${primaryId}:${backupId}`);
    try {
      await api.overrideSwap({
        primary_template_id: primaryId,
        backup_template_id: backupId,
        action,
      });
      setExpandedSwapKey(null);
      await onRefresh();
      onToast(
        action === "pin" ? "Pinned backup" : action === "exclude" ? "Swapped suggestion" : "Reset overrides",
        "success",
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Update failed", "error");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSaveWeight(primaryId: string, backupId: string) {
    const raw = parseFloat(weightInput);
    if (Number.isNaN(raw) || raw <= 0) {
      onToast("Enter a valid weight", "error");
      return;
    }
    const kg = weightUnit === "lbs" ? raw / 2.20462262185 : raw;
    setBusyKey(`${primaryId}:${backupId}`);
    try {
      await api.overrideSwap({
        primary_template_id: primaryId,
        backup_template_id: backupId,
        action: "custom_weight",
        custom_weight_kg: Number(kg.toFixed(2)),
      });
      setExpandedSwapKey(null);
      await onRefresh();
      onToast("Saved custom weight", "success");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to save weight", "error");
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-4 pb-24 md:pb-6">
      {/* Routine Selector Strip */}
      {data.routines.length > 0 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:px-0">
          {data.routines.map((r) => {
            const active = activeRoutine?.routine_id === r.routine_id;
            return (
              <button
                key={r.routine_id}
                onClick={() => setSelectedRoutineId(r.routine_id)}
                className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "bg-[#1780EA] text-white"
                    : "border border-[#2A2A2E] bg-[#161618] text-zinc-300 hover:bg-[#1E1E22]"
                }`}
              >
                {r.title}
              </button>
            );
          })}
        </div>
      )}

      {/* Desktop Sync Banner */}
      <div className="hidden items-center justify-between rounded-2xl border border-[#222226] bg-[#161618] px-4 py-3 md:flex">
        <div className="text-xs text-zinc-400">
          Tap any backup row to inspect reasoning, adjust weight, or pick another swap.
        </div>
        <button
          onClick={openSyncModal}
          disabled={changedDiffs.length === 0}
          className="inline-flex items-center gap-2 rounded-xl bg-[#1780EA] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#2B8FF5] cursor-pointer disabled:cursor-not-allowed disabled:bg-[#1E1E22] disabled:text-zinc-500"
        >
          <UploadCloud className="h-4 w-4" />
          {changedDiffs.length > 0
            ? `Sync ${changedDiffs.length} Note${changedDiffs.length === 1 ? "" : "s"} to Hevy`
            : "All Notes Synced"}
        </button>
      </div>

      {data.routines.length === 0 ? (
        <div className="rounded-2xl border border-[#222226] bg-[#161618] p-8 text-center">
          <p className="text-sm font-semibold text-white">No Hevy routines found</p>
          <p className="mt-1 text-xs text-zinc-400">
            Create a routine in Hevy, then tap Sync in the top bar.
          </p>
        </div>
      ) : (
        activeRoutine && (
          <div className="space-y-3">
            {activeRoutine.exercises.map((ex) => (
              <ExerciseCard
                key={`${activeRoutine.routine_id}-${ex.exercise_template_id}`}
                ex={ex}
                weightUnit={weightUnit}
                expandedSwapKey={expandedSwapKey}
                showAlts={expandedAltsId === ex.exercise_template_id}
                weightInput={weightInput}
                busyKey={busyKey}
                onToggleSwap={(key, currentWeight) => {
                  if (expandedSwapKey === key) {
                    setExpandedSwapKey(null);
                  } else {
                    setExpandedSwapKey(key);
                    setWeightInput(currentWeight !== null ? String(currentWeight) : "");
                  }
                }}
                onWeightInputChange={setWeightInput}
                onSaveWeight={handleSaveWeight}
                onOverride={handleOverride}
                onToggleAlts={() =>
                  setExpandedAltsId((prev) =>
                    prev === ex.exercise_template_id ? null : ex.exercise_template_id,
                  )
                }
                onOpenNotePreview={() => setPreviewNoteDiff(ex.note_diff)}
              />
            ))}
          </div>
        )
      )}

      {/* Mobile Sticky Sync Bar (sits right above bottom nav) */}
      {changedDiffs.length > 0 && (
        <div className="fixed inset-x-0 bottom-[64px] z-30 border-t border-[#222226] bg-[#0A0A0A]/95 px-4 py-2.5 backdrop-blur-md md:hidden">
          <button
            onClick={openSyncModal}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1780EA] py-3 text-sm font-semibold text-white shadow-lg shadow-[#1780EA]/20 active:scale-[0.99]"
          >
            <UploadCloud className="h-4 w-4" />
            Review &amp; Sync {changedDiffs.length} Note{changedDiffs.length === 1 ? "" : "s"}
          </button>
        </div>
      )}

      {/* Single Exercise Note Preview Sheet */}
      {previewNoteDiff && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4">
          <div className="w-full max-w-lg rounded-t-2xl border border-[#2A2A2E] bg-[#161618] p-5 sm:rounded-2xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-[#3B97F2]">Pinned Note Preview</div>
                <h3 className="text-base font-bold text-white">{previewNoteDiff.exercise_title}</h3>
              </div>
              <button
                onClick={() => setPreviewNoteDiff(null)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-[#222226] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {previewNoteDiff.before && (
                <div className="rounded-xl bg-[#0E0E10] p-3">
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Current Note
                  </div>
                  <pre className="whitespace-pre-wrap break-words font-mono text-xs text-zinc-400">
                    {previewNoteDiff.before}
                  </pre>
                </div>
              )}
              <div className="rounded-xl border border-[#1780EA]/35 bg-[#1780EA]/10 p-3">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#3B97F2]">
                    After Sync
                  </span>
                  {previewNoteDiff.user_note_preserved && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-400">
                      <Check className="h-3 w-3" />
                      Personal note kept
                    </span>
                  )}
                </div>
                <pre className="whitespace-pre-wrap break-words font-mono text-xs text-white">
                  {previewNoteDiff.after}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Batch Sync Diff Sheet */}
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

interface ExerciseCardProps {
  ex: RoutineExerciseItem;
  weightUnit: "kg" | "lbs";
  expandedSwapKey: string | null;
  showAlts: boolean;
  weightInput: string;
  busyKey: string | null;
  onToggleSwap: (key: string, currentWeight: number | null) => void;
  onWeightInputChange: (val: string) => void;
  onSaveWeight: (primaryId: string, backupId: string) => void;
  onOverride: (
    primaryId: string,
    backupId: string,
    action: "pin" | "exclude" | "reset_primary",
  ) => void;
  onToggleAlts: () => void;
  onOpenNotePreview: () => void;
}

function ExerciseCard({
  ex,
  weightUnit,
  expandedSwapKey,
  showAlts,
  weightInput,
  busyKey,
  onToggleSwap,
  onWeightInputChange,
  onSaveWeight,
  onOverride,
  onToggleAlts,
  onOpenNotePreview,
}: ExerciseCardProps) {
  const hasOverrides =
    ex.excluded_ids.length > 0 || ex.swaps.some((s) => s.is_pinned || s.tier === "custom");

  return (
    <div className="overflow-hidden rounded-2xl border border-[#222226] bg-[#161618]">
      {/* Primary Exercise Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3.5">
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold text-white">{ex.title}</h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            {formatEquipment(ex.equipment)} · {ex.set_count} × {ex.rep_range_label}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {hasOverrides && (
            <button
              onClick={() => onOverride(ex.exercise_template_id, "", "reset_primary")}
              disabled={busyKey !== null}
              title="Reset overrides"
              className="rounded-lg p-2 text-zinc-400 transition hover:bg-[#1E1E22] hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            onClick={onOpenNotePreview}
            title="Preview Hevy pinned note"
            className="inline-flex items-center gap-1 rounded-lg border border-[#2A2A2E] bg-[#1E1E22] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-[#3A3A40] cursor-pointer"
          >
            <StickyNote className="h-3.5 w-3.5 text-[#3B97F2]" />
            Note
            {ex.note_diff.action !== "unchanged" && (
              <span className="h-1.5 w-1.5 rounded-full bg-[#1780EA]" />
            )}
          </button>
        </div>
      </div>

      {/* Compact Scannable Swap Rows */}
      <div className="divide-y divide-[#222226] border-t border-[#222226]">
        {ex.swaps.map((swap) => {
          const rowKey = `${ex.exercise_template_id}:${swap.backup_template_id}`;
          const expanded = expandedSwapKey === rowKey;

          return (
            <div key={swap.backup_template_id} className="bg-[#121214]">
              <button
                onClick={() => onToggleSwap(rowKey, swap.display_weight)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-[#19191D] cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {swap.is_pinned && <Pin className="h-3 w-3 shrink-0 text-[#3B97F2]" />}
                    <span className="truncate text-sm font-medium text-zinc-100">
                      {swap.backup_title}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                    <span className="text-zinc-500">{formatEquipment(swap.backup_equipment)}</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-medium ${tierBadgeClass(swap.tier)}`}
                    >
                      {swap.confidence_label}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  <div className="text-right tabular-nums">
                    <div className="text-sm font-bold text-[#3B97F2]">
                      {formatSwapWeight(swap)}
                    </div>
                    <div className="text-[11px] text-zinc-500">× {swap.rep_range_label}</div>
                  </div>
                  {expanded ? (
                    <ChevronUp className="h-4 w-4 text-zinc-500" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-zinc-500" />
                  )}
                </div>
              </button>

              {expanded && (
                <div className="border-t border-[#222226] bg-[#0D0D0F] px-4 py-3 space-y-3">
                  <p className="text-xs leading-relaxed text-zinc-400">{swap.explanation}</p>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-500" />
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.5"
                        value={weightInput}
                        onChange={(e) => onWeightInputChange(e.target.value)}
                        placeholder={weightUnit}
                        className="w-20 rounded-lg border border-[#2A2A2E] bg-[#161618] px-2.5 py-1.5 text-xs font-mono text-white focus:border-[#1780EA] focus:outline-none"
                      />
                      <span className="text-xs text-zinc-400">
                        {weightUnit}
                        {swap.per_hand ? " total" : ""}
                      </span>
                      <button
                        onClick={() =>
                          onSaveWeight(ex.exercise_template_id, swap.backup_template_id)
                        }
                        disabled={busyKey !== null}
                        className="rounded-lg bg-[#1780EA] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2B8FF5] cursor-pointer"
                      >
                        Save
                      </button>
                    </div>

                    <button
                      onClick={() =>
                        onOverride(ex.exercise_template_id, swap.backup_template_id, "exclude")
                      }
                      disabled={busyKey !== null}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#2A2A2E] px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:border-rose-500/40 hover:text-rose-300 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      Swap Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Expandable Alternatives Footer */}
      {ex.alternatives.length > 0 && (
        <div className="border-t border-[#222226] px-4 py-2">
          <button
            onClick={onToggleAlts}
            className="flex w-full items-center justify-between py-1 text-xs font-medium text-zinc-400 transition hover:text-zinc-200 cursor-pointer"
          >
            <span>{showAlts ? "Hide alternatives" : "Pick another backup"}</span>
            {showAlts ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {showAlts && (
            <div className="mt-2 mb-1 space-y-1.5">
              {ex.alternatives.map((alt) => (
                <div
                  key={alt.backup_template_id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[#0E0E10] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-zinc-200">{alt.backup_title}</div>
                    <div className="text-[11px] text-zinc-500">
                      {formatEquipment(alt.backup_equipment)} ·{" "}
                      <span className="text-zinc-300 tabular-nums">{formatSwapWeight(alt)}</span>
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      onOverride(ex.exercise_template_id, alt.backup_template_id, "pin")
                    }
                    disabled={busyKey !== null}
                    className="shrink-0 rounded-lg bg-[#1E1E22] px-2.5 py-1.5 text-xs font-semibold text-[#3B97F2] hover:bg-[#26262C] cursor-pointer"
                  >
                    Use
                  </button>
                </div>
              ))}
            </div>
          )}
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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 sm:items-center sm:p-4">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-t-2xl border border-[#2A2A2E] bg-[#161618] sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-[#26262A] px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-white">Sync to Hevy Pinned Notes</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Your existing personal notes are preserved verbatim.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-[#222226] hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-4 sm:p-5">
          {diffs.map((d) => (
            <label
              key={d.exercise_template_id}
              className="block rounded-xl border border-[#26262A] bg-[#0E0E10] p-3.5 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={!!selected[d.exercise_template_id]}
                    onChange={() => onToggle(d.exercise_template_id)}
                    className="h-4 w-4 accent-[#1780EA]"
                  />
                  <span className="truncate text-sm font-semibold text-white">
                    {d.exercise_title}
                  </span>
                </div>
                <span className="shrink-0 rounded-md bg-[#1780EA]/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#3B97F2]">
                  {d.action}
                </span>
              </div>

              <pre className="mt-2.5 whitespace-pre-wrap break-words rounded-lg bg-[#161618] p-2.5 font-mono text-[11px] leading-relaxed text-zinc-200">
                {d.after}
              </pre>
            </label>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[#26262A] px-5 py-3.5">
          <span className="text-xs text-zinc-400">
            {isDemo ? "Demo sandbox" : "Writes to Hevy"}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="rounded-xl border border-[#2A2A2E] px-3.5 py-2 text-xs font-semibold text-zinc-300 hover:bg-[#1E1E22] cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={onConfirm}
              disabled={syncing || chosenCount === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1780EA] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#2B8FF5] cursor-pointer disabled:opacity-50"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              {syncing ? "Syncing..." : `Sync ${chosenCount}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

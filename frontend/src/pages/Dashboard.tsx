import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Pin,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  StickyNote,
  UploadCloud,
  X,
} from "lucide-react";
import { useState } from "react";
import {
  api,
  type CalibratedSwap,
  type DashboardResponse,
  formatEquipment,
  formatSwapWeight,
  type GymEquipmentProfile,
  type NoteDiff,
  type RoutineExerciseItem,
} from "../api/client";
import { CheatSheetModal } from "../components/CheatSheetModal";
import { EquipmentAvatar } from "../components/HevyUI";
import { QuickSwapPanel } from "../components/QuickSwapPanel";
import type { ResolvedTheme } from "../theme";

interface DashboardProps {
  data: DashboardResponse;
  weightUnit: "kg" | "lbs";
  gymProfile: GymEquipmentProfile;
  resolvedTheme: ResolvedTheme;
  isDemo: boolean;
  selectedRoutineId: string;
  onSelectRoutine: (id: string) => void;
  searchQuery: string;
  onRefresh: () => Promise<void>;
  onOpenHowItWorks: () => void;
  onInspectSwap?: () => void;
  onNoteSynced?: () => void;
  onToast: (msg: string, tone?: "success" | "error") => void;
}

function tierBadgeClass(tier: CalibratedSwap["tier"]): string {
  switch (tier) {
    case "direct":
      return "bg-[var(--hevy-success-bg)] text-[var(--hevy-success-text)]";
    case "estimated":
    case "custom":
      return "bg-[var(--hevy-blue-soft)] text-[var(--hevy-blue)]";
    default:
      return "bg-[var(--hevy-subtle)] text-[var(--hevy-text-secondary)]";
  }
}

function formatPrimaryLastLogged(
  logged: RoutineExerciseItem["primary_last_logged"],
  unit: "kg" | "lbs",
): string {
  if (!logged) return "No logs";
  const weight =
    unit === "lbs"
      ? Number((logged.weight_kg * 2.20462262185).toFixed(1))
      : Number(logged.weight_kg.toFixed(1));
  return `${weight} ${unit} × ${logged.reps}`;
}

export function Dashboard({
  data,
  weightUnit,
  gymProfile,
  resolvedTheme,
  isDemo,
  selectedRoutineId,
  onSelectRoutine,
  searchQuery,
  onRefresh,
  onOpenHowItWorks,
  onInspectSwap,
  onNoteSynced,
  onToast,
}: DashboardProps) {
  const [expandedSwapKey, setExpandedSwapKey] = useState<string | null>(null);
  const [expandedAltsId, setExpandedAltsId] = useState<string | null>(null);
  const [previewNoteDiff, setPreviewNoteDiff] = useState<NoteDiff | null>(null);
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [weightInput, setWeightInput] = useState<string>("");
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [selectedDiffIds, setSelectedDiffIds] = useState<Record<string, boolean>>({});
  const [syncing, setSyncing] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const activeRoutine =
    data.routines.find((r) => r.routine_id === selectedRoutineId) ?? data.routines[0];
  const changedDiffs = data.note_diffs.filter((d) => d.action !== "unchanged");

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleExercises = activeRoutine
    ? activeRoutine.exercises.filter((ex) => {
        if (!normalizedQuery) return true;
        if (ex.title.toLowerCase().includes(normalizedQuery)) return true;
        if (ex.equipment.toLowerCase().includes(normalizedQuery)) return true;
        return ex.swaps.some((s) => s.backup_title.toLowerCase().includes(normalizedQuery));
      })
    : [];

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
      onNoteSynced?.();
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
        action === "pin"
          ? "Pinned backup"
          : action === "exclude"
            ? "Swapped suggestion"
            : "Reset overrides",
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
        custom_weight_kg: Number(kg.toFixed(4)),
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
    <div className="space-y-4 pb-36 md:pb-8">
      {/* Routine Pill Strip (Hevy iOS Duration/Volume/Reps pill style) */}
      {data.routines.length > 0 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:px-0">
          {data.routines.map((r) => {
            const active = activeRoutine?.routine_id === r.routine_id;
            return (
              <button
                key={r.routine_id}
                type="button"
                onClick={() => onSelectRoutine(r.routine_id)}
                className={`shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold transition cursor-pointer ${
                  active
                    ? "bg-[var(--hevy-blue)] text-white"
                    : "border border-[var(--hevy-border)] bg-[var(--hevy-surface)] text-[var(--hevy-text)] hover:bg-[var(--hevy-subtle)]"
                }`}
              >
                {r.title}
              </button>
            );
          })}
        </div>
      )}

      {/* Desktop Sync & Cheat Sheet Callout Bar */}
      <div className="hevy-card hidden items-center justify-between gap-4 rounded-2xl px-5 py-3.5 md:flex">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 text-[13px] font-semibold text-[var(--hevy-text)]">
            <span>
              {changedDiffs.length > 0
                ? `${changedDiffs.length} pinned note update${changedDiffs.length === 1 ? "" : "s"} ready for Hevy`
                : "All pinned notes are synced"}
            </span>
            <button
              type="button"
              onClick={onOpenHowItWorks}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--hevy-blue)] hover:underline cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5" />
              How it works
            </button>
          </div>
          <div className="text-[12px] text-[var(--hevy-text-secondary)]">
            Click any backup to see how the weight was estimated, adjust it, or export a shareable
            cheat sheet.
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {activeRoutine && (
            <button
              type="button"
              onClick={() => {
                onInspectSwap?.();
                setCheatSheetOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--hevy-subtle)] px-3.5 py-2 text-[13px] font-semibold text-[var(--hevy-text)] transition hover:bg-[var(--hevy-hover)] cursor-pointer"
            >
              <Share2 className="h-4 w-4 text-[var(--hevy-blue)]" />
              Cheat Sheet
            </button>
          )}
          <button
            type="button"
            onClick={openSyncModal}
            disabled={changedDiffs.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--hevy-blue)] px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-[var(--hevy-blue-hover)] cursor-pointer disabled:cursor-not-allowed disabled:bg-[var(--hevy-subtle)] disabled:text-[var(--hevy-text-muted)]"
          >
            <UploadCloud className="h-4 w-4" />
            {changedDiffs.length > 0
              ? `Sync ${changedDiffs.length} Note${changedDiffs.length === 1 ? "" : "s"}`
              : "Synced"}
          </button>
        </div>
      </div>

      {/* Mobile Cheat Sheet & How It Works Strip */}
      {activeRoutine && (
        <div className="flex items-center justify-between gap-2 md:hidden">
          <button
            type="button"
            onClick={() => {
              onInspectSwap?.();
              setCheatSheetOpen(true);
            }}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-surface)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--hevy-text)] transition active:scale-[0.99] cursor-pointer"
          >
            <Share2 className="h-4 w-4 text-[var(--hevy-blue)]" />
            Share / Export Cheat Sheet
          </button>
          <button
            type="button"
            onClick={onOpenHowItWorks}
            title="How weight estimates work"
            aria-label="How weight estimates work"
            className="inline-flex items-center justify-center rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-surface)] px-3 py-2.5 text-[13px] font-medium text-[var(--hevy-text-secondary)] cursor-pointer"
          >
            <BookOpen className="h-4 w-4 text-[var(--hevy-blue)]" />
          </button>
        </div>
      )}

      {data.routines.length === 0 ? (
        <div className="space-y-4">
          <div className="hevy-card rounded-2xl p-8 text-center">
            <p className="text-[15px] font-semibold text-[var(--hevy-text)]">
              No saved Hevy routines yet
            </p>
            <p className="mt-1 text-[13px] text-[var(--hevy-text-secondary)]">
              You can still look up backup exercises below, or create a routine in Hevy and tap Sync
              to fill in Pinned Notes.
            </p>
          </div>
          <QuickSwapPanel defaultOpen onToast={onToast} />
        </div>
      ) : activeRoutine && visibleExercises.length === 0 ? (
        <div className="space-y-4">
          <div className="hevy-card rounded-2xl p-8 text-center">
            <p className="text-[14px] font-semibold text-[var(--hevy-text)]">
              No routine exercises matching &ldquo;{searchQuery}&rdquo;
            </p>
            <p className="mt-1 text-[12px] text-[var(--hevy-text-secondary)]">
              Try switching routines, clearing your filter, or searching the full catalog below.
            </p>
          </div>
          <QuickSwapPanel defaultOpen onToast={onToast} />
        </div>
      ) : (
        <>
          <QuickSwapPanel onToast={onToast} />
          {activeRoutine && (
            <div className="space-y-4">
              {visibleExercises.map((ex) => (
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
                      onInspectSwap?.();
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
          )}
        </>
      )}

      {/* Mobile Floating Sync CTA (sits cleanly above floating pill nav) */}
      {changedDiffs.length > 0 && (
        <div className="fixed inset-x-0 bottom-cta-safe z-30 flex justify-center px-4 md:hidden pointer-events-none">
          <button
            type="button"
            onClick={openSyncModal}
            className="pointer-events-auto inline-flex items-center justify-center gap-2 rounded-full bg-[var(--hevy-blue)] px-5 py-3 text-[13px] font-semibold text-white shadow-lg transition active:scale-[0.98] cursor-pointer"
          >
            <UploadCloud className="h-4 w-4" />
            Review &amp; Sync {changedDiffs.length} Note{changedDiffs.length === 1 ? "" : "s"}
          </button>
        </div>
      )}

      {/* Single Exercise Note Preview Sheet */}
      {previewNoteDiff && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs p-0 sm:items-center sm:p-4">
          <div className="hevy-card w-full max-w-lg rounded-t-3xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:rounded-2xl sm:pb-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[12px] font-semibold text-[var(--hevy-blue)]">
                  Hevy Pinned Note
                </div>
                <h3 className="text-[16px] font-bold text-[var(--hevy-text)]">
                  {previewNoteDiff.exercise_title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewNoteDiff(null)}
                aria-label="Close preview"
                className="rounded-full p-2 text-[var(--hevy-text-secondary)] hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {previewNoteDiff.before && (
                <div className="rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-inset)] p-3.5">
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--hevy-text-secondary)]">
                    Current Note
                  </div>
                  <pre className="whitespace-pre-wrap break-words font-mono text-[12px] text-[var(--hevy-text-secondary)]">
                    {previewNoteDiff.before}
                  </pre>
                </div>
              )}
              <div className="rounded-xl border border-[var(--hevy-blue-soft-border)] bg-[var(--hevy-blue-soft)] p-3.5">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hevy-blue)]">
                    After Sync
                  </span>
                  {previewNoteDiff.user_note_preserved && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--hevy-success-text)]">
                      <Check className="h-3.5 w-3.5" />
                      Personal note kept
                    </span>
                  )}
                </div>
                <pre className="whitespace-pre-wrap break-words font-mono text-[12px] leading-relaxed text-[var(--hevy-text)]">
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
          onToggle={(id) => setSelectedDiffIds((prev) => ({ ...prev, [id]: !prev[id] }))}
          onClose={() => setSyncModalOpen(false)}
          onConfirm={handleSyncConfirmed}
        />
      )}

      {/* Shareable Busy Gym Cheat Sheet Modal */}
      {cheatSheetOpen && activeRoutine && (
        <CheatSheetModal
          routine={activeRoutine}
          weightUnit={weightUnit}
          gymProfile={gymProfile}
          resolvedTheme={resolvedTheme}
          onClose={() => setCheatSheetOpen(false)}
          onToast={onToast}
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
    <article className="hevy-card overflow-hidden rounded-2xl">
      {/* Primary Exercise Header & Hevy Key-Over-Value Stat Row */}
      <div className="px-5 pb-4 pt-4">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-[16px] font-bold tracking-tight text-[var(--hevy-text)]">
            {ex.title}
          </h2>

          <div className="flex shrink-0 items-center gap-1.5">
            {hasOverrides && (
              <button
                type="button"
                onClick={() => onOverride(ex.exercise_template_id, "", "reset_primary")}
                disabled={busyKey !== null}
                title="Reset overrides"
                className="rounded-lg p-1.5 text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNotePreview}
              title="Preview Hevy pinned note"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--hevy-subtle)] px-2.5 py-1.5 text-[12px] font-semibold text-[var(--hevy-text)] transition hover:bg-[var(--hevy-hover)] cursor-pointer"
            >
              <StickyNote className="h-3.5 w-3.5 text-[var(--hevy-blue)]" />
              Note
              {ex.note_diff.action !== "unchanged" && (
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--hevy-blue)]" />
              )}
            </button>
          </div>
        </div>

        {/* Hevy Signature Metadata Strip (mirrors Duration / Volume / Records) */}
        <div className="mt-3 flex flex-wrap gap-x-7 gap-y-2">
          <div>
            <div className="text-[11px] text-[var(--hevy-text-secondary)]">Equipment</div>
            <div className="mt-0.5 text-[14px] font-medium text-[var(--hevy-text)]">
              {formatEquipment(ex.equipment)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--hevy-text-secondary)]">Target</div>
            <div className="mt-0.5 text-[14px] font-medium text-[var(--hevy-text)] tabular-nums">
              {ex.set_count} sets × {ex.rep_range_label}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--hevy-text-secondary)]">Last Logged</div>
            <div className="mt-0.5 text-[14px] font-medium text-[var(--hevy-text)] tabular-nums">
              {formatPrimaryLastLogged(ex.primary_last_logged, weightUnit)}
            </div>
          </div>
        </div>
      </div>

      {/* Backup Exercise Rows (Hevy Feed Exercise List Style) */}
      <div className="divide-y divide-[var(--hevy-divider)] border-t border-[var(--hevy-divider)]">
        {ex.swaps.map((swap) => {
          const rowKey = `${ex.exercise_template_id}:${swap.backup_template_id}`;
          const expanded = expandedSwapKey === rowKey;

          return (
            <div key={swap.backup_template_id}>
              <button
                type="button"
                onClick={() => onToggleSwap(rowKey, swap.display_weight)}
                className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition hover:bg-[var(--hevy-inset)] cursor-pointer"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <EquipmentAvatar equipment={swap.backup_equipment} highlight={swap.is_pinned} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {swap.is_pinned && (
                        <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--hevy-blue)]" />
                      )}
                      <span className="truncate text-[14px] font-medium text-[var(--hevy-text)]">
                        {swap.backup_title}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px]">
                      <span className="text-[var(--hevy-text-secondary)]">
                        {formatEquipment(swap.backup_equipment)}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${tierBadgeClass(swap.tier)}`}
                      >
                        {swap.confidence_label}
                      </span>
                      {swap.capped_at_max && (
                        <span className="rounded-md bg-[var(--hevy-warn-bg)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--hevy-warn-text)]">
                          DB max
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  <div className="text-right tabular-nums">
                    <div className="text-[14px] font-bold text-[var(--hevy-blue)]">
                      {formatSwapWeight(swap)}
                    </div>
                    <div className="text-[12px] text-[var(--hevy-text-secondary)]">
                      × {swap.rep_range_label}
                    </div>
                  </div>
                  {expanded ? (
                    <ChevronUp className="h-4 w-4 text-[var(--hevy-text-muted)]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-[var(--hevy-text-muted)]" />
                  )}
                </div>
              </button>

              {expanded && (
                <div className="border-t border-[var(--hevy-divider)] bg-[var(--hevy-inset)] px-5 py-3.5 space-y-3">
                  <p className="text-[12px] leading-relaxed text-[var(--hevy-text-secondary)]">
                    {swap.explanation}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--hevy-text-muted)]" />
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.5"
                        value={weightInput}
                        onChange={(e) => onWeightInputChange(e.target.value)}
                        placeholder={weightUnit}
                        className="w-20 rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-surface)] px-2.5 py-1.5 text-[13px] font-mono text-[var(--hevy-text)] focus:border-[var(--hevy-blue)] focus:outline-none"
                      />
                      <span className="text-[12px] text-[var(--hevy-text-secondary)]">
                        {weightUnit}
                        {swap.per_hand ? " total" : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onSaveWeight(ex.exercise_template_id, swap.backup_template_id)
                        }
                        disabled={busyKey !== null}
                        className="rounded-xl bg-[var(--hevy-blue)] px-3.5 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[var(--hevy-blue-hover)] cursor-pointer disabled:opacity-50"
                      >
                        Save
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        onOverride(ex.exercise_template_id, swap.backup_template_id, "exclude")
                      }
                      disabled={busyKey !== null}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--hevy-text-secondary)] transition hover:border-[var(--hevy-danger-border)] hover:text-[var(--hevy-danger-text)] cursor-pointer"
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

      {/* Expandable Alternatives Footer (Mirrors "See 2 more exercises") */}
      {ex.alternatives.length > 0 && (
        <div className="border-t border-[var(--hevy-divider)] px-5 py-3">
          <button
            type="button"
            onClick={onToggleAlts}
            className="flex w-full items-center justify-between text-[13px] font-medium text-[var(--hevy-text-secondary)] transition hover:text-[var(--hevy-text)] cursor-pointer"
          >
            <span>
              {showAlts
                ? "Hide alternatives"
                : `See ${ex.alternatives.length} more backup${ex.alternatives.length === 1 ? "" : "s"}`}
            </span>
            {showAlts ? (
              <ChevronUp className="h-4 w-4 text-[var(--hevy-text-muted)]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[var(--hevy-text-muted)]" />
            )}
          </button>

          {showAlts && (
            <div className="mt-3 space-y-2.5">
              {ex.alternatives.map((alt) => (
                <div
                  key={alt.backup_template_id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-[var(--hevy-inset)] px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <EquipmentAvatar equipment={alt.backup_equipment} />
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium text-[var(--hevy-text)]">
                        {alt.backup_title}
                      </div>
                      <div className="text-[12px] text-[var(--hevy-text-secondary)]">
                        {formatEquipment(alt.backup_equipment)} ·{" "}
                        <span className="font-medium text-[var(--hevy-text)] tabular-nums">
                          {formatSwapWeight(alt)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onOverride(ex.exercise_template_id, alt.backup_template_id, "pin")
                    }
                    disabled={busyKey !== null}
                    className="shrink-0 px-2 py-1 text-[13px] font-semibold text-[var(--hevy-blue)] transition hover:underline cursor-pointer disabled:opacity-50"
                  >
                    Use
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

interface DiffLine {
  id: string;
  kind: "same" | "removed" | "added";
  text: string;
}

function computeLineDiff(before: string, after: string): DiffLine[] {
  const a = before ? before.split("\n") : [];
  const b = after ? after.split("\n") : [];
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    Array<number>(b.length + 1).fill(0),
  );

  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      lines.push({ id: `same-${i}-${j}`, kind: "same", text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ id: `removed-${i}`, kind: "removed", text: a[i] });
      i++;
    } else {
      lines.push({ id: `added-${j}`, kind: "added", text: b[j] });
      j++;
    }
  }
  while (i < a.length) {
    lines.push({ id: `removed-${i}`, kind: "removed", text: a[i] });
    i++;
  }
  while (j < b.length) {
    lines.push({ id: `added-${j}`, kind: "added", text: b[j] });
    j++;
  }
  return lines;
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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="hevy-card flex max-h-[88vh] w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-[var(--hevy-divider)] px-5 py-4">
          <div>
            <h2 className="text-[16px] font-bold text-[var(--hevy-text)]">
              Sync to Hevy Pinned Notes
            </h2>
            <p className="mt-0.5 text-[12px] text-[var(--hevy-text-secondary)]">
              Your existing notes won&apos;t be changed.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-full p-2 text-[var(--hevy-text-secondary)] hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
          {diffs.map((d) => {
            const diffLines = d.before ? computeLineDiff(d.before, d.after) : null;

            return (
              <label
                key={d.exercise_template_id}
                className="block rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-inset)] p-3.5 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={!!selected[d.exercise_template_id]}
                      onChange={() => onToggle(d.exercise_template_id)}
                      className="h-4 w-4 accent-[var(--hevy-blue)]"
                    />
                    <span className="truncate text-[14px] font-semibold text-[var(--hevy-text)]">
                      {d.exercise_title}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-md bg-[var(--hevy-blue-soft)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--hevy-blue)]">
                    {d.action}
                  </span>
                </div>

                {diffLines ? (
                  <div className="mt-2.5 overflow-hidden rounded-lg border border-[var(--hevy-border)] bg-[var(--hevy-surface)] py-1.5 font-mono text-[11px] leading-relaxed">
                    {diffLines.map((line) => (
                      <div
                        key={line.id}
                        className={`whitespace-pre-wrap break-words px-3 py-0.5 ${
                          line.kind === "removed"
                            ? "bg-[var(--hevy-danger-bg)] text-[var(--hevy-danger-text)]"
                            : line.kind === "added"
                              ? "bg-[var(--hevy-success-bg)] text-[var(--hevy-success-text)]"
                              : "text-[var(--hevy-text-secondary)]"
                        }`}
                      >
                        <span className="select-none opacity-75">
                          {line.kind === "removed" ? "- " : line.kind === "added" ? "+ " : "  "}
                        </span>
                        {line.text || "\u00A0"}
                      </div>
                    ))}
                  </div>
                ) : (
                  <pre className="mt-2.5 whitespace-pre-wrap break-words rounded-lg border border-[var(--hevy-border)] bg-[var(--hevy-surface)] p-3 font-mono text-[11px] leading-relaxed text-[var(--hevy-text)]">
                    {d.after}
                  </pre>
                )}
              </label>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[var(--hevy-divider)] px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] sm:pb-3.5">
          <span className="text-[12px] text-[var(--hevy-text-secondary)]">
            {isDemo ? "Demo sandbox" : "Writes directly to Hevy"}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-[var(--hevy-subtle)] px-4 py-2 text-[13px] font-semibold text-[var(--hevy-text)] transition hover:bg-[var(--hevy-hover)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={syncing || chosenCount === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--hevy-blue)] px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-[var(--hevy-blue-hover)] cursor-pointer disabled:opacity-50"
            >
              <UploadCloud className="h-4 w-4" />
              {syncing ? "Syncing..." : `Sync ${chosenCount}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

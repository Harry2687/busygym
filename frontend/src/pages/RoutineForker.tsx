import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Copy,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  UploadCloud,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  api,
  type DashboardResponse,
  type ForkPreviewItem,
  type ForkPreviewResponse,
  formatEquipment,
  formatSwapWeight,
} from "../api/client";
import { EquipmentAvatar, HevyToggle } from "../components/HevyUI";

interface RoutineForkerProps {
  data: DashboardResponse;
  weightUnit: "kg" | "lbs";
  isDemo: boolean;
  selectedRoutineId: string;
  onSelectRoutine: (id: string) => void;
  onRefresh: () => Promise<void>;
  onRoutineAdapted?: () => void;
  onToast: (msg: string, tone?: "success" | "error") => void;
}

type ForkMode = "temp" | "copy";

export function RoutineForker({
  data,
  weightUnit,
  isDemo,
  selectedRoutineId,
  onSelectRoutine,
  onRefresh,
  onRoutineAdapted,
  onToast,
}: RoutineForkerProps) {
  const routineId =
    data.routines.find((r) => r.routine_id === selectedRoutineId)?.routine_id ??
    data.routines[0]?.routine_id ??
    "";
  const [mode, setMode] = useState<ForkMode>(() => (data.routine_limit_reached ? "temp" : "copy"));
  const [autoRestore, setAutoRestore] = useState<boolean>(true);
  const [unavailable, setUnavailable] = useState<string[]>(["barbell"]);
  const [swappedIds, setSwappedIds] = useState<string[]>([]);
  const [keptIds, setKeptIds] = useState<string[]>([]);
  const [backupSelections, setBackupSelections] = useState<Record<string, string>>({});
  const [customTitle, setCustomTitle] = useState<string>("");
  const [preview, setPreview] = useState<ForkPreviewResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);

  const activeSnapshot = data.active_snapshots.find((s) => s.routine_id === routineId) ?? null;
  const selectedRoutine = data.routines.find((r) => r.routine_id === routineId) ?? null;

  async function handleCopyOriginalBackup() {
    let lines: string[] = [];
    if (activeSnapshot) {
      lines = [
        `Original Routine Backup: ${activeSnapshot.original_title}`,
        ...activeSnapshot.original_exercises_summary.map((item) => `- ${item}`),
      ];
    } else if (selectedRoutine) {
      lines = [
        `Original Routine Backup: ${selectedRoutine.title}`,
        ...selectedRoutine.exercises.map((ex) => {
          const last = ex.primary_last_logged
            ? ` (last: ${
                weightUnit === "lbs"
                  ? Number((ex.primary_last_logged.weight_kg * 2.20462262185).toFixed(1))
                  : Number(ex.primary_last_logged.weight_kg.toFixed(1))
              } ${weightUnit} x ${ex.primary_last_logged.reps})`
            : "";
          return `- ${ex.title}: ${ex.set_count} x ${ex.rep_range_label}${last}`;
        }),
      ];
    }
    if (!lines.length) return;
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      onToast("Copied original routine backup to clipboard", "success");
    } catch {
      onToast("Could not access clipboard", "error");
    }
  }

  const [prevLimitReached, setPrevLimitReached] = useState(data.routine_limit_reached);

  if (prevLimitReached !== data.routine_limit_reached) {
    setPrevLimitReached(data.routine_limit_reached);
    if (data.routine_limit_reached) {
      setMode("temp");
    }
  }

  const [prevRoutineId, setPrevRoutineId] = useState(routineId);

  if (prevRoutineId !== routineId) {
    setPrevRoutineId(routineId);
    setSwappedIds([]);
    setKeptIds([]);
    setBackupSelections({});
    setLastResult(null);
  }

  useEffect(() => {
    if (!routineId) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    setLoadingPreview(true);
    api
      .forkPreview({
        routine_id: routineId,
        unavailable_equipment: unavailable,
        custom_title: customTitle.trim() || undefined,
        swapped_template_ids: swappedIds,
        kept_template_ids: keptIds,
        backup_selections: backupSelections,
      })
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch((err) => {
        if (!cancelled) onToast(err instanceof Error ? err.message : "Preview failed", "error");
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [routineId, unavailable, customTitle, swappedIds, keptIds, backupSelections, onToast]);

  function toggleEquipment(eq: string) {
    setUnavailable((prev) =>
      prev.includes(eq) ? prev.filter((item) => item !== eq) : [...prev, eq],
    );
  }

  function applyPreset(presetUnavailable: string[]) {
    setUnavailable([...presetUnavailable]);
    setSwappedIds([]);
    setKeptIds([]);
    setBackupSelections({});
  }

  function toggleSingleExercise(item: ForkPreviewItem) {
    const tid = item.original_template_id;
    const isBlockedByEquipment = unavailable.includes(item.original_equipment);
    if (item.replaced) {
      setSwappedIds((prev) => prev.filter((id) => id !== tid));
      if (isBlockedByEquipment) {
        setKeptIds((prev) => (prev.includes(tid) ? prev : [...prev, tid]));
      }
      setBackupSelections((prev) => {
        const next = { ...prev };
        delete next[tid];
        return next;
      });
    } else {
      setKeptIds((prev) => prev.filter((id) => id !== tid));
      if (!isBlockedByEquipment) {
        setSwappedIds((prev) => (prev.includes(tid) ? prev : [...prev, tid]));
      }
    }
  }

  function selectBackupForExercise(originalTemplateId: string, backupTemplateId: string) {
    setBackupSelections((prev) => ({
      ...prev,
      [originalTemplateId]: backupTemplateId,
    }));
  }

  async function handleApply() {
    if (!routineId || !preview || preview.replaced_count === 0) return;
    setSubmitting(true);
    try {
      const commonPayload = {
        routine_id: routineId,
        unavailable_equipment: unavailable,
        custom_title: customTitle.trim() || undefined,
        swapped_template_ids: swappedIds,
        kept_template_ids: keptIds,
        backup_selections: backupSelections,
      };
      if (mode === "temp") {
        const res = await api.forkApplyTemp({
          ...commonPayload,
          auto_restore_on_workout: autoRestore,
        });
        setLastResult(
          `Applied temporarily to "${res.applied_title}". Open Hevy and start your routine, then tap Restore Original when you're done.`,
        );
        onRoutineAdapted?.();
        await onRefresh();
        onToast(
          isDemo
            ? `Temporarily swapped "${res.original_title}" in Demo`
            : `Updated "${res.original_title}" in Hevy (1-tap Restore ready)`,
          "success",
        );
      } else {
        const res = await api.forkPush(commonPayload);
        setLastResult(`Saved new copy "${res.title}" inside ${res.folder_title}.`);
        onRoutineAdapted?.();
        await onRefresh();
        onToast(
          isDemo
            ? `Saved "${res.title}" in Demo`
            : `Created "${res.title}" in Hevy (${res.folder_title})`,
          "success",
        );
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Action failed", "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRestore() {
    if (!activeSnapshot) return;
    setRestoring(true);
    try {
      const res = await api.forkRestore(activeSnapshot.routine_id);
      setLastResult(null);
      await onRefresh();
      onToast(`Restored "${res.restored_title}" to original exercises`, "success");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Restore failed", "error");
    } finally {
      setRestoring(false);
    }
  }

  if (data.routines.length === 0) {
    return (
      <div className="hevy-card rounded-2xl p-10 text-center text-[13px] text-[var(--hevy-text-secondary)]">
        Create a routine in Hevy first to adapt around busy equipment, or use Quick Swap Lookup on
        the Swap Notes tab for single exercises.
      </div>
    );
  }

  const hasChanges = !!preview && preview.replaced_count > 0;
  const ctaLabel = submitting
    ? mode === "temp"
      ? "Applying..."
      : "Creating..."
    : mode === "temp"
      ? activeSnapshot
        ? "Update Temporary Swap"
        : "Apply Temporarily to Routine"
      : "Save as New Backup Routine";

  return (
    <div className="space-y-4 pb-36 md:pb-8">
      {/* Routine Selector Pills */}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:px-0">
        {data.routines.map((r) => {
          const active = routineId === r.routine_id;
          const isTempSwapped = data.active_snapshots.some((s) => s.routine_id === r.routine_id);
          return (
            <button
              key={r.routine_id}
              type="button"
              onClick={() => onSelectRoutine(r.routine_id)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold transition cursor-pointer ${
                active
                  ? "bg-[var(--hevy-blue)] text-white"
                  : "border border-[var(--hevy-border)] bg-[var(--hevy-surface)] text-[var(--hevy-text)] hover:bg-[var(--hevy-subtle)]"
              }`}
            >
              {isTempSwapped && (
                <span
                  className={`h-1.5 w-1.5 rounded-full ${active ? "bg-white" : "bg-[var(--hevy-blue)]"}`}
                />
              )}
              {r.title}
            </button>
          );
        })}
      </div>

      {/* Mode Selector Card */}
      <div className="hevy-card rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--hevy-subtle)] p-1">
          <button
            type="button"
            onClick={() => setMode("copy")}
            className={`rounded-lg px-3 py-2 text-[13px] font-semibold transition cursor-pointer ${
              mode === "copy"
                ? "bg-[var(--hevy-blue)] text-white"
                : "text-[var(--hevy-text-secondary)] hover:text-[var(--hevy-text)]"
            }`}
          >
            Save New Copy
          </button>
          <button
            type="button"
            onClick={() => setMode("temp")}
            className={`rounded-lg px-3 py-2 text-[13px] font-semibold transition cursor-pointer ${
              mode === "temp"
                ? "bg-[var(--hevy-blue)] text-white"
                : "text-[var(--hevy-text-secondary)] hover:text-[var(--hevy-text)]"
            }`}
          >
            Temporary In-Place
          </button>
        </div>

        {mode === "copy" ? (
          <div className="space-y-2.5">
            <div className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--hevy-success-text)]" />
              <span>
                <strong className="font-semibold text-[var(--hevy-text)]">
                  Recommended (non-destructive):
                </strong>{" "}
                Creates a separate backup routine inside a{" "}
                <strong className="font-semibold text-[var(--hevy-text)]">BusyGym Backups</strong>{" "}
                folder while leaving your original routine completely untouched.
              </span>
            </div>
            {data.routine_limit_reached && (
              <div className="flex items-start gap-2.5 rounded-xl border border-[var(--hevy-warn-border)] bg-[var(--hevy-warn-bg)] px-3.5 py-2.5 text-[12px] text-[var(--hevy-warn-text)]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Hevy Free accounts cap at {data.free_routine_limit} routines (
                  {data.stats.routine_count}/{data.free_routine_limit} used). Switch to{" "}
                  <button
                    type="button"
                    onClick={() => setMode("temp")}
                    className="font-bold underline cursor-pointer"
                  >
                    Temporary In-Place
                  </button>{" "}
                  to stay under the limit, or continue if you have Hevy Pro.
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Updates your routine in place using{" "}
              <strong className="font-semibold text-[var(--hevy-text)]">
                no extra routine slots
              </strong>{" "}
              (built for Hevy Free at 4/4 routines). BusyGym snapshots your original routine first
              so you can restore it in one tap or automatically after logging your workout.
            </p>
            {!data.routine_limit_reached && (
              <div className="rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-inset)] px-3.5 py-2.5 text-[12px] text-[var(--hevy-text-secondary)]">
                You still have routine slots available —{" "}
                <button
                  type="button"
                  onClick={() => setMode("copy")}
                  className="font-semibold text-[var(--hevy-blue)] hover:underline cursor-pointer"
                >
                  Save New Copy
                </button>{" "}
                keeps your original routine untouched if you prefer zero risk.
              </div>
            )}
            <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--hevy-inset)] px-3.5 py-3">
              <span className="text-[13px] font-medium text-[var(--hevy-text)]">
                Auto-restore original routine after logging workout
              </span>
              <HevyToggle
                checked={autoRestore}
                onChange={setAutoRestore}
                ariaLabel="Auto-restore original routine after logging workout"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-surface)] px-3.5 py-2.5">
              <span className="text-[12px] text-[var(--hevy-text-secondary)]">
                Want an offline copy of your original routine before swapping?
              </span>
              <button
                type="button"
                onClick={handleCopyOriginalBackup}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--hevy-subtle)] px-2.5 py-1.5 text-[12px] font-semibold text-[var(--hevy-text)] transition hover:bg-[var(--hevy-hover)] cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Original Backup
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Equipment Outage Controls */}
      <div className="hevy-card rounded-2xl p-5 space-y-4">
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="text-[14px] font-bold text-[var(--hevy-text)]">
              What&apos;s unavailable today?
            </div>
            {(unavailable.length > 0 || swappedIds.length > 0 || keptIds.length > 0) && (
              <button
                type="button"
                onClick={() => applyPreset([])}
                className="text-[12px] font-medium text-[var(--hevy-blue)] hover:underline cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {Object.entries(data.outage_presets).map(([key, preset]) => {
              const active =
                preset.unavailable.length === unavailable.length &&
                preset.unavailable.every((e) => unavailable.includes(e));
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyPreset(preset.unavailable)}
                  className={`rounded-full px-3.5 py-2 text-[12px] font-semibold transition cursor-pointer ${
                    active
                      ? "bg-[var(--hevy-blue)] text-white"
                      : "bg-[var(--hevy-subtle)] text-[var(--hevy-text)] hover:bg-[var(--hevy-hover)]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-[var(--hevy-divider)] pt-4">
          <div className="text-[12px] font-medium text-[var(--hevy-text-secondary)]">
            Exclude specific gear, or tap individual exercises below if only one station is taken
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {data.all_equipment
              .filter((e) => e !== "none" && e !== "other")
              .map((eq) => {
                const blocked = unavailable.includes(eq);
                return (
                  <button
                    key={eq}
                    type="button"
                    onClick={() => toggleEquipment(eq)}
                    className={`rounded-full border px-3 py-1.5 text-[12px] font-medium transition cursor-pointer ${
                      blocked
                        ? "border-[var(--hevy-danger-border)] bg-[var(--hevy-danger-bg)] text-[var(--hevy-danger-text)]"
                        : "border-[var(--hevy-border)] bg-[var(--hevy-inset)] text-[var(--hevy-text-secondary)] hover:text-[var(--hevy-text)]"
                    }`}
                  >
                    {blocked ? `No ${formatEquipment(eq)}` : formatEquipment(eq)}
                  </button>
                );
              })}
          </div>
        </div>

        <input
          type="text"
          value={customTitle}
          onChange={(e) => setCustomTitle(e.target.value)}
          placeholder={preview ? `Routine title: ${preview.title}` : "Optional routine title"}
          className="w-full rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-inset)] px-3.5 py-2.5 text-[13px] text-[var(--hevy-text)] placeholder:text-[var(--hevy-text-muted)] focus:border-[var(--hevy-blue)] focus:outline-none"
        />
      </div>

      {/* Live Preview Card */}
      <div className="hevy-card overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--hevy-divider)] px-5 py-4">
          <div className="min-w-0">
            <div className="truncate text-[16px] font-bold text-[var(--hevy-text)]">
              {preview ? preview.title : "Routine Preview"}
            </div>
            <div className="mt-0.5 text-[12px] text-[var(--hevy-text-secondary)]">
              {mode === "temp"
                ? "Updates this routine in place; the original is saved so you can restore it"
                : "Saves to Hevy folder BusyGym Backups"}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {activeSnapshot && (
              <button
                type="button"
                onClick={handleRestore}
                disabled={restoring}
                className="inline-flex items-center gap-1 rounded-xl bg-[var(--hevy-blue-soft)] px-3 py-1.5 text-[12px] font-semibold text-[var(--hevy-blue)] transition hover:opacity-90 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {restoring ? "Restoring..." : "Restore"}
              </button>
            )}
            {loadingPreview ? (
              <RefreshCw className="h-4 w-4 animate-spin text-[var(--hevy-text-secondary)]" />
            ) : (
              preview && (
                <span className="rounded-full bg-[var(--hevy-blue-soft)] px-3 py-1 text-[12px] font-semibold text-[var(--hevy-blue)] tabular-nums">
                  {preview.replaced_count} swapped
                </span>
              )
            )}
          </div>
        </div>

        {preview && (
          <div className="divide-y divide-[var(--hevy-divider)]">
            {preview.items.map((item) => (
              <div
                key={`${item.original_template_id}-${item.final_template_id}`}
                className={`px-5 py-3.5 space-y-2.5 ${
                  item.replaced ? "bg-[var(--hevy-blue-soft)]/40" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <EquipmentAvatar equipment={item.final_equipment} highlight={item.replaced} />
                    <div className="min-w-0">
                      {item.replaced ? (
                        <>
                          <div className="flex items-center gap-1.5 text-[12px] text-[var(--hevy-text-secondary)]">
                            <span className="truncate line-through">{item.original_title}</span>
                            <ArrowRight className="h-3 w-3 shrink-0 text-[var(--hevy-blue)]" />
                          </div>
                          <div className="mt-0.5 truncate text-[14px] font-semibold text-[var(--hevy-text)]">
                            {item.final_title}
                          </div>
                          <div className="text-[12px] text-[var(--hevy-text-secondary)]">
                            {formatEquipment(item.final_equipment)}
                            {item.swap ? ` · ${item.swap.confidence_label}` : ""}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="truncate text-[14px] font-medium text-[var(--hevy-text)]">
                            {item.final_title}
                          </div>
                          <div className="text-[12px] text-[var(--hevy-success-text)]">
                            Kept original · {formatEquipment(item.original_equipment)}
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2.5">
                    {item.swap && (
                      <div className="text-right tabular-nums">
                        <div className="text-[14px] font-bold text-[var(--hevy-blue)]">
                          {formatSwapWeight(item.swap)}
                        </div>
                        <div className="text-[12px] text-[var(--hevy-text-secondary)]">
                          × {item.swap.rep_range_label}
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleSingleExercise(item)}
                      className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[12px] font-semibold transition cursor-pointer ${
                        item.replaced
                          ? "border-[var(--hevy-border)] bg-[var(--hevy-surface)] text-[var(--hevy-text-secondary)] hover:text-[var(--hevy-text)]"
                          : "border-[var(--hevy-blue-soft-border)] bg-[var(--hevy-blue-soft)] text-[var(--hevy-blue)] hover:opacity-90"
                      }`}
                    >
                      <ArrowLeftRight className="h-3 w-3" />
                      {item.replaced ? "Keep" : "Swap"}
                    </button>
                  </div>
                </div>

                {item.replaced && item.alternatives.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pl-[54px]">
                    <span className="text-[11px] font-medium text-[var(--hevy-text-secondary)]">
                      Or use:
                    </span>
                    {item.alternatives.slice(0, 3).map((alt) => (
                      <button
                        key={alt.backup_template_id}
                        type="button"
                        onClick={() =>
                          selectBackupForExercise(item.original_template_id, alt.backup_template_id)
                        }
                        className="rounded-full border border-[var(--hevy-border)] bg-[var(--hevy-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--hevy-text)] transition hover:border-[var(--hevy-blue-soft-border)] hover:text-[var(--hevy-blue)] cursor-pointer"
                      >
                        {alt.backup_title}{" "}
                        <span className="font-semibold text-[var(--hevy-blue)] tabular-nums">
                          {formatSwapWeight(alt)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {lastResult && (
        <div className="flex items-start gap-2.5 rounded-2xl bg-[var(--hevy-success-bg)] px-4 py-3 text-[13px] font-medium text-[var(--hevy-success-text)]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{lastResult}</span>
        </div>
      )}

      {/* Desktop CTA */}
      <div className="hidden justify-end md:flex">
        <button
          type="button"
          onClick={handleApply}
          disabled={submitting || !hasChanges}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--hevy-blue)] px-5 py-2.5 text-[14px] font-semibold text-white transition hover:bg-[var(--hevy-blue-hover)] cursor-pointer disabled:opacity-50"
        >
          {mode === "temp" ? <Zap className="h-4 w-4" /> : <UploadCloud className="h-4 w-4" />}
          {ctaLabel}
        </button>
      </div>

      {/* Mobile Floating Pill CTA */}
      {hasChanges && (
        <div className="fixed inset-x-0 bottom-cta-safe z-30 flex justify-center px-4 md:hidden pointer-events-none">
          <button
            type="button"
            onClick={handleApply}
            disabled={submitting}
            className="pointer-events-auto inline-flex items-center justify-center gap-2 rounded-full bg-[var(--hevy-blue)] px-5 py-3 text-[13px] font-semibold text-white shadow-lg transition active:scale-[0.98] cursor-pointer disabled:opacity-50"
          >
            {mode === "temp" ? <Zap className="h-4 w-4" /> : <UploadCloud className="h-4 w-4" />}
            {ctaLabel}
          </button>
        </div>
      )}
    </div>
  );
}

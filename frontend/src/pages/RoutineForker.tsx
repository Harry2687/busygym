import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
  UploadCloud,
  Zap,
} from "lucide-react";
import {
  DashboardResponse,
  ForkPreviewResponse,
  api,
  formatEquipment,
  formatSwapWeight,
} from "../api/client";
import { EquipmentAvatar, HevyToggle } from "../components/HevyUI";

interface RoutineForkerProps {
  data: DashboardResponse;
  isDemo: boolean;
  selectedRoutineId: string;
  onSelectRoutine: (id: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: "success" | "error") => void;
}

type ForkMode = "temp" | "copy";

export function RoutineForker({
  data,
  isDemo,
  selectedRoutineId,
  onSelectRoutine,
  onRefresh,
  onToast,
}: RoutineForkerProps) {
  const routineId =
    data.routines.find((r) => r.routine_id === selectedRoutineId)?.routine_id ??
    data.routines[0]?.routine_id ??
    "";
  const [mode, setMode] = useState<ForkMode>("temp");
  const [autoRestore, setAutoRestore] = useState<boolean>(true);
  const [unavailable, setUnavailable] = useState<string[]>(["barbell"]);
  const [customTitle, setCustomTitle] = useState<string>("");
  const [preview, setPreview] = useState<ForkPreviewResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);

  const activeSnapshot = data.active_snapshots.find((s) => s.routine_id === routineId) ?? null;

  useEffect(() => {
    if (data.routine_limit_reached && mode === "copy") {
      setMode("temp");
    }
  }, [data.routine_limit_reached, mode]);

  useEffect(() => {
    if (!routineId || unavailable.length === 0) {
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
  }, [routineId, unavailable, customTitle]);

  function toggleEquipment(eq: string) {
    setUnavailable((prev) =>
      prev.includes(eq) ? prev.filter((item) => item !== eq) : [...prev, eq],
    );
  }

  async function handleApply() {
    if (!routineId || unavailable.length === 0) return;
    setSubmitting(true);
    try {
      if (mode === "temp") {
        const res = await api.forkApplyTemp({
          routine_id: routineId,
          unavailable_equipment: unavailable,
          custom_title: customTitle.trim() || undefined,
          auto_restore_on_workout: autoRestore,
        });
        setLastResult(
          `Applied temporarily to "${res.applied_title}". Open Hevy and start your routine — tap Restore Original when done.`,
        );
        await onRefresh();
        onToast(
          isDemo
            ? `Temporarily swapped "${res.original_title}" in Demo`
            : `Updated "${res.original_title}" in Hevy (1-tap Restore ready)`,
          "success",
        );
      } else {
        const res = await api.forkPush({
          routine_id: routineId,
          unavailable_equipment: unavailable,
          custom_title: customTitle.trim() || undefined,
        });
        setLastResult(`Saved new copy "${res.title}" inside ${res.folder_title}.`);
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
        Create a routine in Hevy first to swap around busy equipment.
      </div>
    );
  }

  const ctaLabel =
    submitting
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
            onClick={() => setMode("temp")}
            className={`rounded-lg px-3 py-2 text-[13px] font-semibold transition cursor-pointer ${
              mode === "temp"
                ? "bg-[var(--hevy-blue)] text-white"
                : "text-[var(--hevy-text-secondary)] hover:text-[var(--hevy-text)]"
            }`}
          >
            Temporary In-Place
          </button>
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
        </div>

        {mode === "temp" ? (
          <div className="space-y-3">
            <p className="text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Swaps your routine inside Hevy using{" "}
              <strong className="font-semibold text-[var(--hevy-text)]">0 extra routine slots</strong>{" "}
              (works on Free accounts at 4/4 routines). Start your normal routine in Hevy with calibrated weights pre-filled, then restore after.
            </p>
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
          </div>
        ) : (
          <div className="space-y-2.5">
            <p className="text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Creates a separate backup routine inside a{" "}
              <strong className="font-semibold text-[var(--hevy-text)]">BusyGym Backups</strong>{" "}
              folder while leaving your original untouched.
            </p>
            {data.routine_limit_reached && (
              <div className="flex items-start gap-2.5 rounded-xl border border-[var(--hevy-warn-border)] bg-[var(--hevy-warn-bg)] px-3.5 py-2.5 text-[12px] text-[var(--hevy-warn-text)]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Hevy Free accounts cap at {data.free_routine_limit} routines (
                  {data.stats.routine_count}/{data.free_routine_limit} used). Use{" "}
                  <strong>Temporary In-Place</strong> to stay under the limit.
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Equipment Outage Controls */}
      <div className="hevy-card rounded-2xl p-5 space-y-4">
        <div>
          <div className="text-[14px] font-bold text-[var(--hevy-text)]">
            What&apos;s unavailable today?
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
                  onClick={() => setUnavailable([...preset.unavailable])}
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
            Or exclude specific equipment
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
              {preview ? preview.title : "Pick at least one equipment type to swap"}
            </div>
            <div className="mt-0.5 text-[12px] text-[var(--hevy-text-secondary)]">
              {mode === "temp"
                ? "Updates this routine in-place; original safely snapshotted"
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
                className={`flex items-center justify-between gap-3 px-5 py-3.5 ${
                  item.replaced ? "bg-[var(--hevy-blue-soft)]/40" : ""
                }`}
              >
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
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="truncate text-[14px] font-medium text-[var(--hevy-text)]">
                          {item.final_title}
                        </div>
                        <div className="text-[12px] text-[var(--hevy-success-text)]">
                          Kept original
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {item.swap && (
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="text-[14px] font-bold text-[var(--hevy-blue)]">
                      {formatSwapWeight(item.swap)}
                    </div>
                    <div className="text-[12px] text-[var(--hevy-text-secondary)]">
                      × {item.swap.rep_range_label}
                    </div>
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
          disabled={submitting || !preview || unavailable.length === 0}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--hevy-blue)] px-5 py-2.5 text-[14px] font-semibold text-white transition hover:bg-[var(--hevy-blue-hover)] cursor-pointer disabled:opacity-50"
        >
          {mode === "temp" ? <Zap className="h-4 w-4" /> : <UploadCloud className="h-4 w-4" />}
          {ctaLabel}
        </button>
      </div>

      {/* Mobile Floating Pill CTA */}
      {preview && unavailable.length > 0 && (
        <div className="fixed inset-x-0 bottom-[88px] z-30 flex justify-center px-4 md:hidden pointer-events-none">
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

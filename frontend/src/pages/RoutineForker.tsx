import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, GitFork, RefreshCw, UploadCloud } from "lucide-react";
import {
  DashboardResponse,
  ForkPreviewResponse,
  api,
  formatEquipment,
  formatSwapWeight,
} from "../api/client";

interface RoutineForkerProps {
  data: DashboardResponse;
  isDemo: boolean;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: "success" | "error") => void;
}

export function RoutineForker({
  data,
  isDemo,
  onRefresh,
  onToast,
}: RoutineForkerProps) {
  const [routineId, setRoutineId] = useState<string>(data.routines[0]?.routine_id ?? "");
  const [unavailable, setUnavailable] = useState<string[]>(["barbell"]);
  const [customTitle, setCustomTitle] = useState<string>("");
  const [preview, setPreview] = useState<ForkPreviewResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [lastPushed, setLastPushed] = useState<{ title: string; folder: string } | null>(null);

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

  async function handlePush() {
    if (!routineId || unavailable.length === 0) return;
    setPushing(true);
    try {
      const res = await api.forkPush({
        routine_id: routineId,
        unavailable_equipment: unavailable,
        custom_title: customTitle.trim() || undefined,
      });
      setLastPushed({ title: res.title, folder: res.folder_title });
      await onRefresh();
      onToast(
        isDemo
          ? `Created "${res.title}" in Demo Mode (${res.folder_title})`
          : `Pushed "${res.title}" to Hevy folder "${res.folder_title}"`,
        "success",
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to push forked routine", "error");
    } finally {
      setPushing(false);
    }
  }

  if (data.routines.length === 0) {
    return (
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-10 text-center text-sm text-zinc-400">
        Create a routine in Hevy first to generate equipment-outage backups.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
        <div className="flex items-center gap-2.5">
          <GitFork className="h-5 w-5 text-amber-400" />
          <h1 className="text-xl font-bold text-white">Equipment-Outage Routine Forker</h1>
        </div>
        <p className="mt-1 text-sm text-zinc-400">
          Pick a routine and tell BusyGym what equipment is packed or missing today. We swap blocked lifts to your calibrated backups and push a ready-to-run fallback into your <span className="font-medium text-zinc-200">BusyGym Backups</span> folder in Hevy.
        </p>

        <div className="mt-5 grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                1. Base Routine
              </label>
              <select
                value={routineId}
                onChange={(e) => setRoutineId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
              >
                {data.routines.map((r) => (
                  <option key={r.routine_id} value={r.routine_id}>
                    {r.title} ({r.exercises.length} exercises)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                2. Quick Scenarios
              </label>
              <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                {Object.entries(data.outage_presets).map(([key, preset]) => {
                  const active =
                    preset.unavailable.length === unavailable.length &&
                    preset.unavailable.every((e) => unavailable.includes(e));
                  return (
                    <button
                      key={key}
                      onClick={() => setUnavailable([...preset.unavailable])}
                      className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                        active
                          ? "border-amber-400 bg-amber-400/10"
                          : "border-zinc-800 bg-zinc-950/70 hover:border-zinc-700"
                      }`}
                    >
                      <div className="text-xs font-semibold text-white">{preset.label}</div>
                      <div className="mt-0.5 text-[11px] text-zinc-400">{preset.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                3. Or Toggle Blocked Equipment
              </label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {data.all_equipment
                  .filter((e) => e !== "none" && e !== "other")
                  .map((eq) => {
                    const blocked = unavailable.includes(eq);
                    return (
                      <button
                        key={eq}
                        onClick={() => toggleEquipment(eq)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                          blocked
                            ? "border-rose-500/50 bg-rose-500/15 text-rose-200"
                            : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                        }`}
                      >
                        {blocked ? `No ${formatEquipment(eq)}` : formatEquipment(eq)}
                      </button>
                    );
                  })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
                4. New Routine Name (Optional)
              </label>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder={preview?.title ?? "Auto-generated name"}
                className="mt-1.5 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="flex h-full flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-950/80 p-4">
              <div>
                <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                  <div>
                    <div className="text-xs font-medium uppercase tracking-wider text-zinc-500">
                      Live Forked Preview
                    </div>
                    <div className="mt-0.5 text-base font-semibold text-white">
                      {preview ? preview.title : "Select at least one blocked equipment type"}
                    </div>
                  </div>
                  {loadingPreview ? (
                    <RefreshCw className="h-4 w-4 animate-spin text-zinc-500" />
                  ) : (
                    preview && (
                      <span className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-xs font-medium text-amber-300">
                        {preview.replaced_count} / {preview.total_count} swapped
                      </span>
                    )
                  )}
                </div>

                {preview && (
                  <div className="mt-3 space-y-2.5">
                    {preview.items.map((item) => (
                      <div
                        key={`${item.original_template_id}-${item.final_template_id}`}
                        className={`rounded-xl border p-3 ${
                          item.replaced
                            ? "border-amber-400/30 bg-amber-400/5"
                            : "border-zinc-800/80 bg-zinc-900/40"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {item.replaced ? (
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                              <span className="text-zinc-500 line-through">
                                {item.original_title}
                              </span>
                              <ArrowRight className="h-3.5 w-3.5 text-amber-400" />
                              <span className="font-semibold text-white">{item.final_title}</span>
                              <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[11px] text-zinc-300">
                                {formatEquipment(item.final_equipment)}
                              </span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 text-sm">
                              <span className="font-medium text-zinc-200">{item.final_title}</span>
                              <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[11px] text-emerald-300">
                                Kept
                              </span>
                            </div>
                          )}

                          {item.swap && (
                            <span className="font-mono text-xs font-semibold tabular-nums text-amber-300">
                              {formatSwapWeight(item.swap)} x {item.swap.rep_range_label}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-zinc-400">{item.note}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 pt-4">
                {lastPushed ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    Saved &quot;{lastPushed.title}&quot; in {lastPushed.folder}
                  </span>
                ) : (
                  <span className="text-xs text-zinc-500">
                    Your original routine is never modified.
                  </span>
                )}

                <button
                  onClick={handlePush}
                  disabled={pushing || !preview || unavailable.length === 0}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-300 cursor-pointer disabled:opacity-50"
                >
                  <UploadCloud className="h-4 w-4" />
                  {pushing ? "Pushing to Hevy..." : "Push Backup Routine to Hevy"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

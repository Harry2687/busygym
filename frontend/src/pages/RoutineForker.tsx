import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, RefreshCw, UploadCloud } from "lucide-react";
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
          ? `Saved "${res.title}" in Demo`
          : `Pushed "${res.title}" to Hevy (${res.folder_title})`,
        "success",
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to push routine", "error");
    } finally {
      setPushing(false);
    }
  }

  if (data.routines.length === 0) {
    return (
      <div className="rounded-2xl border border-[#222226] bg-[#161618] p-8 text-center text-xs text-zinc-400">
        Create a routine in Hevy first to generate equipment-outage backups.
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-24 md:pb-6">
      {/* Routine Pills */}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:px-0">
        {data.routines.map((r) => {
          const active = routineId === r.routine_id;
          return (
            <button
              key={r.routine_id}
              onClick={() => setRoutineId(r.routine_id)}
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

      {/* Equipment Outage Controls */}
      <div className="rounded-2xl border border-[#222226] bg-[#161618] p-4 space-y-4">
        <div>
          <div className="text-xs font-semibold text-zinc-300">What&apos;s unavailable today?</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {Object.entries(data.outage_presets).map(([key, preset]) => {
              const active =
                preset.unavailable.length === unavailable.length &&
                preset.unavailable.every((e) => unavailable.includes(e));
              return (
                <button
                  key={key}
                  onClick={() => setUnavailable([...preset.unavailable])}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "border-[#1780EA] bg-[#1780EA]/15 text-[#58A9FF]"
                      : "border-[#2A2A2E] bg-[#0E0E10] text-zinc-300 hover:bg-[#1E1E22]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-[#222226] pt-3">
          <div className="text-[11px] font-medium text-zinc-500">Or pick specific gear to exclude</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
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
                        ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                        : "border-[#26262A] bg-[#0E0E10] text-zinc-400 hover:text-zinc-200"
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
          placeholder={preview ? `Routine name: ${preview.title}` : "Optional backup routine name"}
          className="w-full rounded-xl border border-[#2A2A2E] bg-[#0E0E10] px-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#1780EA] focus:outline-none"
        />
      </div>

      {/* Live Preview List */}
      <div className="overflow-hidden rounded-2xl border border-[#222226] bg-[#161618]">
        <div className="flex items-center justify-between border-b border-[#222226] px-4 py-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-white">
              {preview ? preview.title : "Pick at least one gear type to swap"}
            </div>
            <div className="text-[11px] text-zinc-500">
              Saves to Hevy folder <span className="text-zinc-300">BusyGym Backups</span>
            </div>
          </div>
          {loadingPreview ? (
            <RefreshCw className="h-4 w-4 animate-spin text-zinc-400" />
          ) : (
            preview && (
              <span className="shrink-0 rounded-full bg-[#1780EA]/15 px-2.5 py-1 text-[11px] font-semibold text-[#58A9FF]">
                {preview.replaced_count} swapped
              </span>
            )
          )}
        </div>

        {preview && (
          <div className="divide-y divide-[#222226]">
            {preview.items.map((item) => (
              <div
                key={`${item.original_template_id}-${item.final_template_id}`}
                className={`flex items-center justify-between gap-3 px-4 py-3 ${
                  item.replaced ? "bg-[#1780EA]/5" : "bg-[#121214]"
                }`}
              >
                <div className="min-w-0">
                  {item.replaced ? (
                    <>
                      <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                        <span className="truncate line-through">{item.original_title}</span>
                        <ArrowRight className="h-3 w-3 shrink-0 text-[#3B97F2]" />
                      </div>
                      <div className="mt-0.5 truncate text-sm font-semibold text-white">
                        {item.final_title}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {formatEquipment(item.final_equipment)}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="truncate text-sm font-medium text-zinc-300">
                        {item.final_title}
                      </div>
                      <div className="text-[11px] text-emerald-400/90">Kept original</div>
                    </>
                  )}
                </div>

                {item.swap && (
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="text-sm font-bold text-[#3B97F2]">
                      {formatSwapWeight(item.swap)}
                    </div>
                    <div className="text-[11px] text-zinc-500">× {item.swap.rep_range_label}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {lastPushed && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Saved &quot;{lastPushed.title}&quot; inside {lastPushed.folder}.
        </div>
      )}

      {/* Desktop Push CTA */}
      <div className="hidden md:flex justify-end">
        <button
          onClick={handlePush}
          disabled={pushing || !preview || unavailable.length === 0}
          className="inline-flex items-center gap-2 rounded-xl bg-[#1780EA] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#2B8FF5] cursor-pointer disabled:opacity-50"
        >
          <UploadCloud className="h-4 w-4" />
          {pushing ? "Pushing..." : "Push Backup Routine to Hevy"}
        </button>
      </div>

      {/* Mobile Sticky Push Bar */}
      {preview && unavailable.length > 0 && (
        <div className="fixed inset-x-0 bottom-[64px] z-30 border-t border-[#222226] bg-[#0A0A0A]/95 px-4 py-2.5 backdrop-blur-md md:hidden">
          <button
            onClick={handlePush}
            disabled={pushing}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1780EA] py-3 text-sm font-semibold text-white shadow-lg shadow-[#1780EA]/20 active:scale-[0.99] disabled:opacity-50"
          >
            <UploadCloud className="h-4 w-4" />
            {pushing ? "Pushing..." : "Push Backup Routine to Hevy"}
          </button>
        </div>
      )}
    </div>
  );
}

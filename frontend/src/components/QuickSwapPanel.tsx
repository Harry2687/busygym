import { RefreshCw, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  api,
  type CatalogExercise,
  formatEquipment,
  formatSwapWeight,
  type SwapLookupResponse,
} from "../api/client";

interface QuickSwapPanelProps {
  defaultOpen?: boolean;
  onToast: (msg: string, tone?: "success" | "error") => void;
}

const REP_OPTIONS = [6, 8, 10, 12, 15];

export function QuickSwapPanel({ defaultOpen = false, onToast }: QuickSwapPanelProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [reps, setReps] = useState<number>(8);
  const [result, setResult] = useState<SwapLookupResponse | null>(null);
  const [loadingLookup, setLoadingLookup] = useState(false);

  useEffect(() => {
    if (!open || catalog.length > 0) return;
    setLoadingCatalog(true);
    api
      .getSwapCatalog()
      .then((res) => {
        setCatalog(res.items);
        if (!selectedId && res.items.length > 0 && defaultOpen) {
          setSelectedId(res.items[0].template_id);
        }
      })
      .catch((err) => {
        onToast(err instanceof Error ? err.message : "Failed to load exercises", "error");
      })
      .finally(() => setLoadingCatalog(false));
  }, [open, catalog.length, defaultOpen, selectedId, onToast]);

  useEffect(() => {
    if (!open || !selectedId) return;
    let cancelled = false;
    setLoadingLookup(true);
    api
      .lookupSwaps({ template_id: selectedId, reps })
      .then((res) => {
        if (!cancelled) setResult(res);
      })
      .catch((err) => {
        if (!cancelled) {
          onToast(err instanceof Error ? err.message : "Lookup failed", "error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingLookup(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, selectedId, reps, onToast]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog.slice(0, 8);
    return catalog
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.primary_muscle.toLowerCase().includes(q) ||
          item.equipment.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [catalog, query]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-surface)] px-4 py-2.5 text-left transition hover:border-[var(--hevy-border-strong)] cursor-pointer"
      >
        <span className="flex min-w-0 items-center gap-2.5 text-[13px] text-[var(--hevy-text-secondary)]">
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--hevy-text-muted)]" />
          <span className="truncate">Look up backups for any exercise in Hevy...</span>
        </span>
        <span className="shrink-0 text-[12px] font-medium text-[var(--hevy-blue-text)]">
          Quick swap
        </span>
      </button>
    );
  }

  return (
    <div className="hevy-card overflow-hidden rounded-2xl">
      <div className="p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[14.5px] font-bold text-[var(--hevy-text)]">Quick Swap Lookup</h2>
            <p className="text-[12px] text-[var(--hevy-text-secondary)]">
              Check backup lifts and working weights for any exercise, even outside your routines.
            </p>
          </div>
          {!defaultOpen && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Quick Swap Lookup"
              className="rounded-lg p-1.5 text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--hevy-text-muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                loadingCatalog
                  ? "Loading Hevy exercises..."
                  : "Search e.g. Bench Press, Lat Pulldown..."
              }
              className="w-full rounded-xl border border-[var(--hevy-border-strong)] bg-[var(--hevy-inset)] py-2 pl-8.5 pr-3 text-[13px] text-[var(--hevy-text)] placeholder:text-[var(--hevy-text-muted)] focus:border-[var(--hevy-blue)] focus:outline-none"
            />
          </div>

          <div className="inline-flex items-center gap-0.5 rounded-xl bg-[var(--hevy-subtle)] p-1">
            <span className="px-2 text-[11px] font-medium text-[var(--hevy-text-muted)]">Reps</span>
            {REP_OPTIONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setReps(r)}
                className={`rounded-lg px-2.5 py-1 text-[12px] font-semibold tabular-nums transition cursor-pointer ${
                  reps === r
                    ? "hevy-segment-active"
                    : "text-[var(--hevy-text-secondary)] hover:text-[var(--hevy-text)]"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {filtered.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {filtered.map((item) => {
              const active = selectedId === item.template_id;
              return (
                <button
                  key={item.template_id}
                  type="button"
                  onClick={() => setSelectedId(item.template_id)}
                  className={`rounded-full border px-3 py-1 text-[12px] font-medium transition cursor-pointer ${
                    active ? "hevy-chip-active font-semibold" : "hevy-chip-idle"
                  }`}
                >
                  {item.title}
                </button>
              );
            })}
          </div>
        )}

        {loadingLookup && (
          <div className="flex items-center gap-2 py-2 text-[12px] text-[var(--hevy-text-secondary)]">
            <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--hevy-text-muted)]" />
            Finding backups...
          </div>
        )}
      </div>

      {!loadingLookup && result && (
        <div className="border-t border-[var(--hevy-divider)] bg-[var(--hevy-inset)]">
          <div className="border-b border-[var(--hevy-divider)] px-5 py-2.5 text-[12px] text-[var(--hevy-text-secondary)]">
            <span className="font-semibold text-[var(--hevy-text)]">{result.exercise.title}</span> ·{" "}
            {formatEquipment(result.exercise.equipment)} · {result.target_reps} reps
          </div>

          {result.swaps.length === 0 ? (
            <div className="px-5 py-4 text-[12.5px] text-[var(--hevy-text-secondary)]">
              No matching backups found with your enabled gym equipment.
            </div>
          ) : (
            <div className="divide-y divide-[var(--hevy-divider)]">
              {result.swaps.slice(0, 4).map((swap) => (
                <div
                  key={swap.backup_template_id}
                  className="flex items-start justify-between gap-3 px-5 py-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-medium text-[var(--hevy-text)]">
                      {swap.backup_title}
                    </div>
                    <div className="mt-0.5 text-[12px]">
                      <span className="text-[var(--hevy-text-secondary)]">
                        {formatEquipment(swap.backup_equipment)}
                      </span>
                      <span className="mx-1.5 text-[var(--hevy-text-muted)]">·</span>
                      <span
                        className={
                          swap.tier === "direct"
                            ? "font-medium text-[var(--hevy-success-text)]"
                            : "text-[var(--hevy-text-secondary)]"
                        }
                      >
                        {swap.confidence_label}
                      </span>
                    </div>
                    <p className="mt-1 text-[11.5px] text-[var(--hevy-text-muted)]">
                      {swap.explanation}
                    </p>
                  </div>

                  <div className="shrink-0 text-right tabular-nums">
                    <div className="text-[13.5px] font-semibold text-[var(--hevy-text)]">
                      {formatSwapWeight(swap)}
                    </div>
                    <div className="text-[11.5px] text-[var(--hevy-text-secondary)]">
                      × {swap.rep_range_label}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

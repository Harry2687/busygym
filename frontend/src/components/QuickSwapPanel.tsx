import { RefreshCw, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  api,
  type CalibratedSwap,
  type CatalogExercise,
  formatEquipment,
  formatSwapWeight,
  type SwapLookupResponse,
} from "../api/client";
import { EquipmentAvatar } from "./HevyUI";

interface QuickSwapPanelProps {
  defaultOpen?: boolean;
  onToast: (msg: string, tone?: "success" | "error") => void;
}

const REP_OPTIONS = [6, 8, 10, 12, 15];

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
        className="hevy-card flex w-full items-center justify-between gap-3 rounded-2xl px-5 py-3.5 text-left transition hover:bg-[var(--hevy-inset)] cursor-pointer"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--hevy-blue-soft)] text-[var(--hevy-blue)]">
            <Search className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-[var(--hevy-text)]">
              Quick Swap Any Exercise
            </div>
            <div className="truncate text-[12px] text-[var(--hevy-text-secondary)]">
              Station taken on an ad-hoc lift? Search your Hevy catalog for instant backups.
            </div>
          </div>
        </div>
        <span className="shrink-0 rounded-xl bg-[var(--hevy-subtle)] px-3 py-1.5 text-[12px] font-semibold text-[var(--hevy-blue)]">
          Search
        </span>
      </button>
    );
  }

  return (
    <div className="hevy-card rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--hevy-blue-soft)] text-[var(--hevy-blue)]">
            <Search className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-[15px] font-bold text-[var(--hevy-text)]">Quick Swap Lookup</h2>
            <p className="text-[12px] text-[var(--hevy-text-secondary)]">
              Pick any exercise to get calibrated backups right now — no saved routine needed.
            </p>
          </div>
        </div>
        {!defaultOpen && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close Quick Swap Lookup"
            className="rounded-full p-1.5 text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--hevy-text-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              loadingCatalog
                ? "Loading Hevy exercises..."
                : "Search e.g. Bench Press, Lat Pulldown..."
            }
            className="w-full rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-inset)] py-2 pl-9 pr-3 text-[13px] text-[var(--hevy-text)] placeholder:text-[var(--hevy-text-muted)] focus:border-[var(--hevy-blue)] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-[var(--hevy-subtle)] p-1">
          <span className="px-2 text-[11px] font-semibold text-[var(--hevy-text-secondary)]">
            Reps
          </span>
          {REP_OPTIONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setReps(r)}
              className={`rounded-lg px-2.5 py-1 text-[12px] font-semibold tabular-nums transition cursor-pointer ${
                reps === r
                  ? "bg-[var(--hevy-blue)] text-white"
                  : "text-[var(--hevy-text-secondary)] hover:text-[var(--hevy-text)]"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* Matching Exercise Chips */}
      {filtered.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {filtered.map((item) => {
            const active = selectedId === item.template_id;
            return (
              <button
                key={item.template_id}
                type="button"
                onClick={() => setSelectedId(item.template_id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition cursor-pointer ${
                  active
                    ? "border-[var(--hevy-blue-soft-border)] bg-[var(--hevy-blue-soft)] text-[var(--hevy-blue)] font-semibold"
                    : "border-[var(--hevy-border)] bg-[var(--hevy-inset)] text-[var(--hevy-text)] hover:bg-[var(--hevy-subtle)]"
                }`}
              >
                {item.logged && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[var(--hevy-success-text)]"
                    title="Logged in your history"
                  />
                )}
                {item.title}
              </button>
            );
          })}
        </div>
      )}

      {loadingLookup && (
        <div className="flex items-center gap-2 py-3 text-[12px] text-[var(--hevy-text-secondary)]">
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--hevy-blue)]" />
          Calculating calibrated backups...
        </div>
      )}

      {!loadingLookup && result && (
        <div className="overflow-hidden rounded-2xl border border-[var(--hevy-border)] bg-[var(--hevy-inset)]">
          <div className="flex items-center justify-between border-b border-[var(--hevy-divider)] px-4 py-3">
            <div className="min-w-0">
              <div className="truncate text-[13px] font-bold text-[var(--hevy-text)]">
                Backups for {result.exercise.title}
              </div>
              <div className="text-[11px] text-[var(--hevy-text-secondary)]">
                {formatEquipment(result.exercise.equipment)} · Target {result.target_reps} reps
              </div>
            </div>
          </div>

          {result.swaps.length === 0 ? (
            <div className="px-4 py-4 text-[12px] text-[var(--hevy-text-secondary)]">
              No matching backups found with your enabled gym equipment.
            </div>
          ) : (
            <div className="divide-y divide-[var(--hevy-divider)]">
              {result.swaps.slice(0, 4).map((swap) => (
                <div
                  key={swap.backup_template_id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <EquipmentAvatar equipment={swap.backup_equipment} />
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-semibold text-[var(--hevy-text)]">
                        {swap.backup_title}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-[var(--hevy-text-secondary)]">
                          {formatEquipment(swap.backup_equipment)}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-semibold ${tierBadgeClass(swap.tier)}`}
                        >
                          {swap.confidence_label}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--hevy-text-secondary)]">
                        {swap.explanation}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-right tabular-nums">
                    <div className="text-[13px] font-bold text-[var(--hevy-blue)]">
                      {formatSwapWeight(swap)}
                    </div>
                    <div className="text-[11px] text-[var(--hevy-text-secondary)]">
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

import { BookOpen, Calculator, Dumbbell, ShieldCheck, Sliders, X } from "lucide-react";
import { useEffect } from "react";

interface HowItWorksModalProps {
  onClose: () => void;
}

export function HowItWorksModal({ onClose }: HowItWorksModalProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Close modal"
        onClick={onClose}
        className="fixed inset-0 cursor-default bg-black/60 backdrop-blur-xs"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="how-it-works-title"
        className="hevy-card relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--hevy-divider)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--hevy-blue-soft)] text-[var(--hevy-blue)]">
              <BookOpen className="h-4 w-4" />
            </div>
            <h2 id="how-it-works-title" className="text-[16px] font-bold text-[var(--hevy-text)]">
              How BusyGym Estimates Weights
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-1.5 text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
          <section className="rounded-2xl border border-[var(--hevy-border)] bg-[var(--hevy-inset)] p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--hevy-success-text)]">
              <Calculator className="h-4 w-4" />
              1. Direct History
            </div>
            <p className="text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              If you have logged the backup exercise within the last 180 days, BusyGym calculates a
              time-decayed Epley estimated 1RM (90-day half-life, warm-up sets excluded) and
              projects it to your routine&apos;s working rep range.
            </p>
          </section>

          <section className="rounded-2xl border border-[var(--hevy-border)] bg-[var(--hevy-inset)] p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--hevy-blue)]">
              <Sliders className="h-4 w-4" />
              2. Estimated from Similar Lifts
            </div>
            <p className="text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              If you haven&apos;t logged a backup before, BusyGym estimates a starting weight from
              your primary lift (or another logged exercise in the same movement pattern) using
              equipment ratios (for example, barbell to dumbbell press at 0.80x) minus a 6% buffer.
            </p>
          </section>

          <section className="rounded-2xl border border-[var(--hevy-border)] bg-[var(--hevy-inset)] p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--hevy-text)]">
              <Dumbbell className="h-4 w-4 text-[var(--hevy-blue)]" />
              3. Gym Weight Increments
            </div>
            <p className="text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Every suggestion rounds to real gym increments (or your custom dumbbell, barbell, and
              stack steps in Settings), shown as{" "}
              <span className="font-mono text-[12px] font-semibold text-[var(--hevy-text)]">
                ~64 kg (32/ea)
              </span>{" "}
              to match Hevy&apos;s combined-total dumbbell logging. If you set a gym dumbbell max,
              heavier dumbbell swaps cap at your ceiling and adjust reps automatically.
            </p>
          </section>

          <section className="rounded-2xl border border-[var(--hevy-border)] bg-[var(--hevy-inset)] p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--hevy-text)]">
              <ShieldCheck className="h-4 w-4 text-[var(--hevy-success-text)]" />
              4. Safe Note Updates &amp; Restore
            </div>
            <p className="text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Swap Notes only edit text inside{" "}
              <span className="font-mono text-[12px] font-semibold text-[var(--hevy-text)]">
                --- BusyGym Swaps ---
              </span>{" "}
              markers, keeping your personal notes intact. Temporary In-Place mode saves a copy of
              your original routine first (using no extra routine slots on Hevy Free) and restores
              in one tap or automatically after you log the workout.
            </p>
          </section>
        </div>

        <div className="flex justify-end border-t border-[var(--hevy-divider)] px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] sm:pb-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[var(--hevy-blue)] px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-[var(--hevy-blue-hover)] cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}

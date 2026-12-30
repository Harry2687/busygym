import { X } from "lucide-react";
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
        className="hevy-card relative z-10 flex max-h-[88vh] w-full max-w-xl flex-col rounded-t-3xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--hevy-divider)] px-5 py-4">
          <h2 id="how-it-works-title" className="text-[16px] font-bold text-[var(--hevy-text)]">
            How BusyGym Estimates Weights
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 divide-y divide-[var(--hevy-divider)] overflow-y-auto px-5">
          <section className="py-4 space-y-1">
            <h3 className="text-[13.5px] font-semibold text-[var(--hevy-text)]">
              <span className="mr-2 font-mono text-[12px] text-[var(--hevy-text-muted)]">01</span>
              Direct History
            </h3>
            <p className="pl-6 text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              If you have logged the backup exercise within the last 180 days, BusyGym calculates a
              time-decayed Epley estimated 1RM (90-day half-life, warm-up sets excluded) and
              projects it to your routine&apos;s working rep range.
            </p>
          </section>

          <section className="py-4 space-y-1">
            <h3 className="text-[13.5px] font-semibold text-[var(--hevy-text)]">
              <span className="mr-2 font-mono text-[12px] text-[var(--hevy-text-muted)]">02</span>
              Estimated from Similar Lifts
            </h3>
            <p className="pl-6 text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              If you haven&apos;t logged a backup before, BusyGym estimates a starting weight from
              your primary lift (or another logged exercise in the same movement pattern) using
              equipment ratios (for example, barbell to dumbbell press at 0.80×) minus a 6% buffer.
            </p>
          </section>

          <section className="py-4 space-y-1">
            <h3 className="text-[13.5px] font-semibold text-[var(--hevy-text)]">
              <span className="mr-2 font-mono text-[12px] text-[var(--hevy-text-muted)]">03</span>
              Gym Weight Increments
            </h3>
            <p className="pl-6 text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Every suggestion rounds to real gym increments (or your custom dumbbell, barbell, and
              stack steps in Settings), shown as{" "}
              <span className="font-mono text-[12px] font-medium text-[var(--hevy-text)]">
                ~64 kg (32/ea)
              </span>{" "}
              to match Hevy&apos;s combined-total dumbbell logging. If you set a gym dumbbell max,
              heavier dumbbell swaps cap at your ceiling and scale reps automatically.
            </p>
          </section>

          <section className="py-4 space-y-1">
            <h3 className="text-[13.5px] font-semibold text-[var(--hevy-text)]">
              <span className="mr-2 font-mono text-[12px] text-[var(--hevy-text-muted)]">04</span>
              Safe Note Updates &amp; Restore
            </h3>
            <p className="pl-6 text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Swap Notes only edit text inside{" "}
              <span className="font-mono text-[12px] font-medium text-[var(--hevy-text)]">
                --- BusyGym Swaps ---
              </span>{" "}
              markers, keeping your personal notes intact. Temporary In-Place mode saves a snapshot
              of your original routine first (using no extra slots on Hevy Free) and restores in one
              tap or automatically after you log the workout.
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

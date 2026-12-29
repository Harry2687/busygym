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
            <div>
              <h2 id="how-it-works-title" className="text-[16px] font-bold text-[var(--hevy-text)]">
                How BusyGym Calibrates Swaps
              </h2>
              <p className="text-[12px] text-[var(--hevy-text-secondary)]">
                Deterministic math from your own Hevy log — zero LLM guesswork.
              </p>
            </div>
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
              1. Tier 1 — Direct History (Highest Confidence)
            </div>
            <p className="text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              If you have logged the backup exercise within the last 180 days, BusyGym calculates a
              time-decayed Epley estimated 1RM (90-day half-life, warm-up sets excluded) and
              projects it to your routine&apos;s exact working rep range.
            </p>
          </section>

          <section className="rounded-2xl border border-[var(--hevy-border)] bg-[var(--hevy-inset)] p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--hevy-blue)]">
              <Sliders className="h-4 w-4" />
              2. Tier 2 — Biomechanical Transfer (Never-Logged Backups)
            </div>
            <p className="text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Never logged a backup? BusyGym transfers strength from your primary lift (or another
              logged exercise in the same movement pattern) using pattern-specific equipment ratios
              (e.g. barbell press to dumbbell press at 0.80x) plus a conservative 6% familiarity
              buffer so your first set stays safe.
            </p>
          </section>

          <section className="rounded-2xl border border-[var(--hevy-border)] bg-[var(--hevy-inset)] p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--hevy-text)]">
              <Dumbbell className="h-4 w-4 text-[var(--hevy-blue)]" />
              3. Real Gym Increments &amp; Hevy Conventions
            </div>
            <p className="text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Every recommendation snaps to loadable gym steps: 2.5 kg / 5 lb barbell jumps, 5 kg
              heavy cable/machine stacks, and 4 kg bilateral dumbbell totals (2 kg per hand) — shown
              as{" "}
              <span className="font-mono text-[12px] font-semibold text-[var(--hevy-text)]">
                ~64 kg (32/ea)
              </span>{" "}
              to match Hevy&apos;s combined-total dumbbell logging.
            </p>
          </section>

          <section className="rounded-2xl border border-[var(--hevy-border)] bg-[var(--hevy-inset)] p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--hevy-text)]">
              <ShieldCheck className="h-4 w-4 text-[var(--hevy-success-text)]" />
              4. Non-Destructive Writes &amp; 1-Tap Undo
            </div>
            <p className="text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Swap Notes only touch text inside{" "}
              <span className="font-mono text-[12px] font-semibold text-[var(--hevy-text)]">
                --- BusyGym Swaps ---
              </span>{" "}
              markers, keeping your personal cues intact. Adapt Routine snapshots your workout first
              in Temporary In-Place mode (0 extra routine slots, Free-tier safe) and restores in 1
              tap or automatically after a{" "}
              <span className="font-mono text-[12px] font-semibold text-[var(--hevy-text)]">
                workout.created
              </span>{" "}
              webhook.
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

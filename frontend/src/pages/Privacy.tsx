import { ArrowLeft, ShieldCheck } from "lucide-react";

interface PrivacyProps {
  onBack?: () => void;
}

export function Privacy({ onBack }: PrivacyProps) {
  return (
    <div className="max-w-2xl space-y-4 pb-28 md:pb-8">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--hevy-blue)] hover:underline cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
      )}

      <div className="hevy-card rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--hevy-blue-soft)] text-[var(--hevy-blue)]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h1 className="text-[18px] font-bold text-[var(--hevy-text)]">
            Privacy &amp; Data Handling
          </h1>
        </div>

        <p className="text-[13px] leading-relaxed text-[var(--hevy-text-secondary)] sm:text-[14px]">
          BusyGym is an independent companion built with the official Hevy API. It is not affiliated
          with, sponsored by, or endorsed by Hevy Studios, S.L.
        </p>

        <section className="space-y-2 border-t border-[var(--hevy-divider)] pt-4">
          <h2 className="text-[14px] font-bold text-[var(--hevy-text)]">1. Data Accessed</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
            <li>
              <strong className="font-semibold text-[var(--hevy-text)]">
                Workouts (read-workout):
              </strong>{" "}
              Cached solely to calibrate your backup weights. BusyGym never edits logged workouts.
            </li>
            <li>
              <strong className="font-semibold text-[var(--hevy-text)]">
                Routines (modify-routine):
              </strong>{" "}
              Read to list your exercises, and written only when you apply or save a backup in Adapt
              Routine.
            </li>
            <li>
              <strong className="font-semibold text-[var(--hevy-text)]">
                Exercises &amp; Pinned Notes (modify-exercise):
              </strong>{" "}
              Used to read templates and manage clearly bounded BusyGym swap blocks without
              modifying your personal notes.
            </li>
            <li>
              <strong className="font-semibold text-[var(--hevy-text)]">
                Profile (read-profile):
              </strong>{" "}
              Used only for display name and kg/lbs unit preference.
            </li>
          </ul>
        </section>

        <section className="space-y-1.5 border-t border-[var(--hevy-divider)] pt-4">
          <h2 className="text-[14px] font-bold text-[var(--hevy-text)]">
            2. Isolation &amp; No AI Training
          </h2>
          <p className="text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
            All data stays isolated to your account. BusyGym never pools or aggregates data across
            users and never uses Hevy data to train AI models.
          </p>
        </section>

        <section className="space-y-1.5 border-t border-[var(--hevy-divider)] pt-4">
          <h2 className="text-[14px] font-bold text-[var(--hevy-text)]">
            3. Instant Cleanup &amp; Deletion
          </h2>
          <p className="text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
            You can remove BusyGym blocks from Hevy pinned notes and permanently wipe all stored
            tokens and cached data anytime from Settings.
          </p>
        </section>
      </div>
    </div>
  );
}

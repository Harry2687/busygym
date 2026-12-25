import { ArrowLeft, ShieldCheck } from "lucide-react";

interface PrivacyProps {
  onBack?: () => void;
}

export function Privacy({ onBack }: PrivacyProps) {
  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-20 md:pb-6">
      {onBack && (
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3B97F2] hover:underline cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
      )}

      <div className="rounded-2xl border border-[#222226] bg-[#161618] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-[#3B97F2]" />
          <h1 className="text-lg font-bold text-white">Privacy &amp; Data Handling</h1>
        </div>

        <p className="text-xs leading-relaxed text-zinc-300 sm:text-sm">
          BusyGym is an independent companion built with the official Hevy API. It is not affiliated with, sponsored by, or endorsed by Hevy Studios, S.L.
        </p>

        <section className="space-y-1.5">
          <h2 className="text-sm font-semibold text-white">1. Data Accessed</h2>
          <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-zinc-400 sm:text-sm">
            <li><strong className="text-zinc-200">Workouts (`read-workout`):</strong> Cached solely to calibrate your backup weights. BusyGym never edits logged workouts.</li>
            <li><strong className="text-zinc-200">Routines (`modify-routine`):</strong> Read to list your exercises, and written only when you tap Push in the Routine Forker.</li>
            <li><strong className="text-zinc-200">Exercises &amp; Pinned Notes (`modify-exercise`):</strong> Used to read templates and manage clearly bounded BusyGym swap blocks without modifying your personal notes.</li>
            <li><strong className="text-zinc-200">Profile (`read-profile`):</strong> Used only for display name and kg/lbs unit preference.</li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-sm font-semibold text-white">2. Isolation &amp; No AI Training</h2>
          <p className="text-xs leading-relaxed text-zinc-400 sm:text-sm">
            All data stays isolated to your account. BusyGym never pools or aggregates data across users and never uses Hevy data to train AI models.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-sm font-semibold text-white">3. Instant Cleanup &amp; Deletion</h2>
          <p className="text-xs leading-relaxed text-zinc-400 sm:text-sm">
            You can remove BusyGym blocks from Hevy pinned notes and permanently wipe all stored tokens and cached data anytime from Settings.
          </p>
        </section>
      </div>
    </div>
  );
}

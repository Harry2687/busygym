import { ArrowLeft, ShieldCheck } from "lucide-react";

interface PrivacyProps {
  onBack?: () => void;
}

export function Privacy({ onBack }: PrivacyProps) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 py-4">
      {onBack && (
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
      )}

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-6 w-6 text-emerald-400" />
          <h1 className="text-2xl font-bold text-white">Privacy &amp; Data Handling Notice</h1>
        </div>

        <p className="text-sm leading-relaxed text-zinc-300">
          BusyGym is an independent companion application built with the official Hevy API. It is not affiliated with, sponsored by, or endorsed by Hevy Studios, S.L.
        </p>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-white">1. What Data We Access</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-400">
            <li><strong className="text-zinc-200">Workouts &amp; exercise history (`read-workout`):</strong> Cached locally solely to calibrate personalized working weights for your backup exercises. BusyGym never modifies or deletes your logged workouts.</li>
            <li><strong className="text-zinc-200">Routines (`modify-routine`):</strong> Read to identify exercises in your active routines, and written only when you explicitly click Push in the Equipment-Outage Routine Forker.</li>
            <li><strong className="text-zinc-200">Exercises &amp; Pinned Notes (`modify-exercise`):</strong> Used to read your exercise catalog and write compact, clearly delimited BusyGym swap blocks without touching your personal pinned note text.</li>
            <li><strong className="text-zinc-200">Profile (`read-profile`):</strong> Used only for your display name and preferred weight unit (kg/lbs).</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-white">2. Zero Cross-User Aggregation or AI Training</h2>
          <p className="text-sm leading-relaxed text-zinc-400">
            Your Hevy data is strictly isolated to your own account. BusyGym never pools, aggregates, or benchmarks data across users, never shares your workouts publicly, and never sends your Hevy data to train or fine-tune AI models. All strength calibration runs deterministically inside BusyGym&apos;s backend.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-white">3. Retention &amp; Instant Deletion</h2>
          <p className="text-sm leading-relaxed text-zinc-400">
            OAuth tokens and cached workouts are stored only while your account is connected. You can strip all BusyGym swap blocks from your Hevy pinned notes and permanently delete all tokens, cached workouts, routines, and preferences at any time from the Settings tab.
          </p>
        </section>
      </div>
    </div>
  );
}

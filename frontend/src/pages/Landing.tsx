import { ArrowRight, CheckCircle2, Dumbbell, GitFork, ShieldCheck, Sparkles, StickyNote } from "lucide-react";

interface LandingProps {
  oauthConfigured: boolean;
  errorMsg: string | null;
  loadingDemo: boolean;
  onEnterDemo: () => void;
  onOpenPrivacy: () => void;
}

export function Landing({
  oauthConfigured,
  errorMsg,
  loadingDemo,
  onEnterDemo,
  onOpenPrivacy,
}: LandingProps) {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-800/80">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-400 text-zinc-950">
              <Dumbbell className="h-5 w-5 stroke-[2.25]" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight">BusyGym</span>
              <span className="ml-2 rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-400">
                for Hevy
              </span>
            </div>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <button
              onClick={onOpenPrivacy}
              className="text-zinc-400 transition hover:text-zinc-100 cursor-pointer"
            >
              Privacy
            </button>
            <button
              onClick={onEnterDemo}
              disabled={loadingDemo}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-1.5 font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
            >
              {loadingDemo ? "Loading..." : "Try Demo"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-14 lg:py-20">
        {errorMsg && (
          <div className="mb-8 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            Authentication error: <span className="font-mono">{errorMsg}</span>. Check your Hevy OAuth redirect URI and credentials in <span className="font-mono">.env</span>.
          </div>
        )}

        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-medium text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              Built for Hevy Labs 2026 — No Hevy Pro required
            </div>
            <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl leading-[1.08]">
              Never lose a set to a{" "}
              <span className="text-amber-400">crowded gym.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-zinc-400 sm:text-lg">
              BusyGym analyzes your Hevy workout history to pre-compute strength-calibrated backup exercises for every lift in your routines—then writes them straight into Hevy&apos;s native <strong className="text-zinc-200">Pinned Notes</strong> so your swap weights are waiting right inside Hevy when a rack or machine is taken.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              {oauthConfigured ? (
                <a
                  href="/auth/login"
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-sm font-semibold text-zinc-950 shadow-lg shadow-amber-400/15 transition hover:bg-amber-300"
                >
                  Connect with Hevy
                  <ArrowRight className="h-4 w-4" />
                </a>
              ) : (
                <span className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-5 py-3 text-sm font-medium text-zinc-400">
                  Add Hevy OAuth keys in .env to connect
                </span>
              )}

              <button
                onClick={onEnterDemo}
                disabled={loadingDemo}
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-5 py-3 text-sm font-semibold text-zinc-100 transition hover:border-zinc-500 hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
              >
                {loadingDemo ? "Preparing demo..." : "Explore Interactive Demo"}
              </button>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-500">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                Preserves existing pinned notes
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                Honest confidence labels (logged vs est.)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                One-click cleanup &amp; data deletion
              </span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/90 p-5 shadow-2xl">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3.5">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
                    Inside Hevy Pinned Note
                  </p>
                  <h2 className="mt-0.5 text-base font-semibold text-white">
                    Bench Press (Barbell)
                  </h2>
                </div>
                <span className="rounded-md bg-zinc-800 px-2 py-1 text-xs font-medium text-zinc-300">
                  3 x 8 reps
                </span>
              </div>

              <div className="mt-4 space-y-3 font-mono text-xs leading-relaxed">
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3 text-zinc-300">
                  <div className="mb-1 text-[10px] font-sans uppercase tracking-wider text-zinc-500">
                    Your personal note (untouched)
                  </div>
                  Retract scapula, 1s pause on chest. Pinky on inner ring.
                </div>

                <div className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-3 text-amber-100">
                  <div className="mb-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-amber-300">
                    Synced by BusyGym
                  </div>
                  <p className="text-amber-300/80">--- BusyGym Swaps ---</p>
                  <p>- Bench Press (Dumbbell): ~32 kg/ea x 8 (logged 11d ago)</p>
                  <p>- Chest Press (Machine): ~67.5 kg x 8 (est.)</p>
                  <p className="text-amber-300/80">--- /BusyGym ---</p>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between text-xs text-zinc-400">
                <span>Bench taken? Grab 32 kg dumbbells immediately.</span>
                <span className="text-emerald-400 font-medium">Diff previewed</span>
              </div>
            </div>
          </div>
        </div>

        <section className="mt-20 grid gap-5 md:grid-cols-3">
          <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-6">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
              <StickyNote className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-white">
              Non-Destructive Pinned Notes
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              Preview every before/after diff before syncing. BusyGym writes inside clean delimiters so your personal form cues stay untouched and can be stripped in one click.
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-6">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400">
              <GitFork className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-white">
              Equipment-Outage Routine Forker
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              Cable tower mobbed or training in a hotel gym? Toggle unavailable equipment to generate a full calibrated fallback routine and push it straight to Hevy.
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-6">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/10 text-sky-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-white">
              Single-User, Honest Math
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              Uses time-decayed e1RM from your own recent logs first, then transparent biomechanical ratios when a lift is unlogged. Zero cross-user pooling or AI training.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-900 py-8 text-center text-xs text-zinc-500">
        <p>
          BusyGym is an independent companion app built with the Hevy API and is not affiliated with or endorsed by Hevy Studios, S.L.
        </p>
      </footer>
    </div>
  );
}

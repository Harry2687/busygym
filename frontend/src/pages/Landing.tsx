import { ArrowRight, Check, Dumbbell, GitFork, ShieldCheck, StickyNote } from "lucide-react";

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
    <div className="min-h-screen bg-[#0A0A0A] text-white flex flex-col">
      <header className="border-b border-[#222226]">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1780EA] text-white">
              <Dumbbell className="h-4 w-4 stroke-[2.25]" />
            </div>
            <span className="text-base font-bold tracking-tight">BusyGym</span>
            <span className="rounded-md bg-[#161618] border border-[#2A2A2E] px-2 py-0.5 text-[11px] font-medium text-zinc-400">
              for Hevy
            </span>
          </div>
          <button
            onClick={onOpenPrivacy}
            className="text-xs font-medium text-zinc-400 transition hover:text-white cursor-pointer"
          >
            Privacy
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 sm:py-16">
        {errorMsg && (
          <div className="mb-6 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            Sign-in failed (<span className="font-mono">{errorMsg}</span>). Double-check your OAuth redirect URI and credentials.
          </div>
        )}

        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#3B97F2]">
              Companion for Hevy · No Pro Required
            </p>
            <h1 className="mt-2.5 text-3xl font-bold tracking-tight text-white sm:text-4xl leading-[1.12]">
              Never lose a set to a crowded gym.
            </h1>
            <p className="mt-3.5 text-sm leading-relaxed text-zinc-400 sm:text-base">
              BusyGym calculates backup exercises and working weights from your Hevy history, then puts them straight into your native <strong className="text-white font-medium">Pinned Notes</strong>—ready when a bench or cable is taken.
            </p>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              {oauthConfigured ? (
                <a
                  href="/auth/login"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1780EA] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#2B8FF5] active:scale-[0.99]"
                >
                  Connect with Hevy
                  <ArrowRight className="h-4 w-4" />
                </a>
              ) : (
                <span className="inline-flex items-center justify-center rounded-xl border border-[#2A2A2E] bg-[#161618] px-5 py-3 text-sm text-zinc-400">
                  Add Hevy OAuth keys in .env
                </span>
              )}

              <button
                onClick={onEnterDemo}
                disabled={loadingDemo}
                className="inline-flex items-center justify-center rounded-xl border border-[#2A2A2E] bg-[#161618] px-5 py-3 text-sm font-semibold text-zinc-100 transition hover:bg-[#1E1E22] active:scale-[0.99] cursor-pointer disabled:opacity-50"
              >
                {loadingDemo ? "Loading demo..." : "Try Demo"}
              </button>
            </div>

            <div className="mt-5 flex flex-col gap-1.5 text-xs text-zinc-400 sm:flex-row sm:flex-wrap sm:gap-x-4">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                Keeps your personal notes intact
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                One-tap cleanup anytime
              </span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-[#2A2A2E] bg-[#161618] p-4 sm:p-5">
              <div className="flex items-center justify-between border-b border-[#26262A] pb-3">
                <div>
                  <div className="text-[11px] font-medium text-[#3B97F2]">Hevy Pinned Note</div>
                  <div className="text-sm font-semibold text-white">Bench Press (Barbell)</div>
                </div>
                <span className="rounded-lg bg-[#1E1E22] px-2.5 py-1 text-xs font-medium text-zinc-300 tabular-nums">
                  3 × 8
                </span>
              </div>

              <div className="mt-3.5 space-y-2.5 font-mono text-xs leading-relaxed">
                <div className="rounded-xl bg-[#0E0E10] p-3 text-zinc-300">
                  <div className="mb-1 font-sans text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    Your note (untouched)
                  </div>
                  Retract scapula, 1s pause on chest.
                </div>
                <div className="rounded-xl border border-[#1780EA]/35 bg-[#1780EA]/10 p-3 text-sky-50">
                  <div className="mb-1 font-sans text-[10px] font-semibold uppercase tracking-wider text-[#3B97F2]">
                    BusyGym Swaps
                  </div>
                  <p>- Bench Press (DB): ~64 kg (32/ea) × 8 (logged 11d ago)</p>
                  <p>- Chest Press (Mach): ~67.5 kg × 8 (est.)</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <section className="mt-12 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#222226] bg-[#161618] p-4">
            <StickyNote className="h-5 w-5 text-[#3B97F2]" />
            <h2 className="mt-2.5 text-sm font-semibold text-white">Safe Pinned Notes</h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Preview diffs before syncing. Your existing cues are never overwritten.
            </p>
          </div>
          <div className="rounded-2xl border border-[#222226] bg-[#161618] p-4">
            <GitFork className="h-5 w-5 text-[#3B97F2]" />
            <h2 className="mt-2.5 text-sm font-semibold text-white">Outage Routine Forker</h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Racks full or hotel gym? Push a calibrated backup routine into Hevy in one tap.
            </p>
          </div>
          <div className="rounded-2xl border border-[#222226] bg-[#161618] p-4">
            <ShieldCheck className="h-5 w-5 text-[#3B97F2]" />
            <h2 className="mt-2.5 text-sm font-semibold text-white">Your Data Only</h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Calibrated strictly from your own history. Zero cross-user pooling or AI training.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#1C1C20] px-4 py-5 text-center text-[11px] text-zinc-500">
        BusyGym is an independent companion built with the Hevy API and is not affiliated with Hevy Studios, S.L.
      </footer>
    </div>
  );
}

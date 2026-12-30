import { ShieldCheck, Shuffle, StickyNote } from "lucide-react";
import { BrandMark, ThemeToggleButton } from "../components/HevyUI";
import type { ResolvedTheme } from "../theme";

interface LandingProps {
  oauthConfigured: boolean;
  errorMsg: string | null;
  loadingDemo: boolean;
  resolvedTheme: ResolvedTheme;
  onToggleTheme: () => void;
  onEnterDemo: () => void;
  onOpenPrivacy: () => void;
  onOpenHowItWorks: () => void;
}

export function Landing({
  oauthConfigured,
  errorMsg,
  loadingDemo,
  resolvedTheme,
  onToggleTheme,
  onEnterDemo,
  onOpenPrivacy,
  onOpenHowItWorks,
}: LandingProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--hevy-canvas)] text-[var(--hevy-text)]">
      <header className="border-b border-[var(--hevy-border)] bg-[var(--hevy-surface)]/80 pt-safe backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3.5 sm:px-6">
          <div className="flex shrink-0 items-center gap-2.5">
            <span className="flex items-center gap-2">
              <BrandMark className="h-[22px] w-[22px] shrink-0 text-[var(--hevy-text)]" />
              <span className="text-[16px] font-extrabold tracking-[0.05em] text-[var(--hevy-text)]">
                BUSYGYM
              </span>
            </span>
            <span className="hidden text-[12px] font-medium text-[var(--hevy-text-muted)] sm:inline">
              for Hevy
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <ThemeToggleButton resolved={resolvedTheme} onToggle={onToggleTheme} />
            <button
              type="button"
              onClick={onOpenHowItWorks}
              className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
            >
              How it works
            </button>
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
            >
              Privacy
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6 sm:py-20">
        {errorMsg && (
          <div className="mb-8 rounded-xl border border-[var(--hevy-danger-border)] bg-[var(--hevy-danger-bg)] px-4 py-3 text-[13px] text-[var(--hevy-danger-text)]">
            Sign-in failed (<span className="font-mono">{errorMsg}</span>). Double-check your OAuth
            redirect URI and credentials.
          </div>
        )}

        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <h1 className="text-[34px] font-bold tracking-[-0.03em] text-[var(--hevy-text)] sm:text-[44px] leading-[1.08]">
              Never lose a set to a crowded gym.
            </h1>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[var(--hevy-text-secondary)]">
              BusyGym calculates backup exercises and working weights from your Hevy history and
              writes them into your{" "}
              <span className="font-medium text-[var(--hevy-text)]">Pinned Notes</span> for when
              equipment is taken.
            </p>

            <div className="mt-8 flex flex-col gap-2.5 sm:flex-row">
              {oauthConfigured ? (
                <a
                  href="/auth/login"
                  className="inline-flex items-center justify-center rounded-xl bg-[var(--hevy-blue)] px-5 py-3 text-[14px] font-semibold text-white transition hover:bg-[var(--hevy-blue-hover)] active:scale-[0.99]"
                >
                  Connect with Hevy
                </a>
              ) : (
                <span className="inline-flex items-center justify-center rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-surface)] px-5 py-3 text-[13px] text-[var(--hevy-text-secondary)]">
                  Add Hevy OAuth keys in .env
                </span>
              )}

              <button
                type="button"
                onClick={onEnterDemo}
                disabled={loadingDemo}
                className={`inline-flex items-center justify-center rounded-xl px-5 py-3 text-[14px] font-semibold transition active:scale-[0.99] cursor-pointer disabled:opacity-50 ${
                  oauthConfigured
                    ? "border border-[var(--hevy-border-strong)] bg-[var(--hevy-surface)] text-[var(--hevy-text)] hover:bg-[var(--hevy-subtle)]"
                    : "bg-[var(--hevy-blue)] text-white hover:bg-[var(--hevy-blue-hover)]"
                }`}
              >
                {loadingDemo ? "Loading demo..." : "Try Demo"}
              </button>
            </div>

            <p className="mt-5 text-[12.5px] leading-relaxed text-[var(--hevy-text-muted)]">
              Works on Free Hevy accounts (no Pro needed) · Personal notes untouched · One-tap
              cleanup
            </p>
          </div>

          {/* Single-layer Hevy Exercise Sheet Preview */}
          <div className="lg:col-span-6">
            <div className="hevy-card overflow-hidden rounded-2xl">
              <div className="flex items-baseline justify-between gap-3 border-b border-[var(--hevy-divider)] px-5 py-4">
                <div>
                  <div className="text-[16px] font-bold tracking-tight text-[var(--hevy-text)]">
                    Bench Press (Barbell)
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-[var(--hevy-text-secondary)] tabular-nums">
                    Barbell · Last logged 80 kg × 8
                  </div>
                </div>
                <span className="shrink-0 text-[13px] font-semibold text-[var(--hevy-text-secondary)] tabular-nums">
                  3 × 8
                </span>
              </div>

              <div className="divide-y divide-[var(--hevy-divider)]">
                <div className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium text-[var(--hevy-text)]">
                      Bench Press (Dumbbell)
                    </div>
                    <div className="mt-0.5 text-[12px] text-[var(--hevy-text-secondary)]">
                      Dumbbell ·{" "}
                      <span className="font-medium text-[var(--hevy-success-text)]">
                        logged 11d ago
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="text-[14px] font-semibold text-[var(--hevy-text)]">
                      ~64 kg (32/ea)
                    </div>
                    <div className="text-[12px] text-[var(--hevy-text-secondary)]">× 8</div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium text-[var(--hevy-text)]">
                      Chest Press (Machine)
                    </div>
                    <div className="mt-0.5 text-[12px] text-[var(--hevy-text-secondary)]">
                      Machine · est.
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="text-[14px] font-semibold text-[var(--hevy-text)]">
                      ~67.5 kg
                    </div>
                    <div className="text-[12px] text-[var(--hevy-text-secondary)]">× 8</div>
                  </div>
                </div>
              </div>

              {/* Flat Pinned Note Diff Preview (no nested wireframe boxes) */}
              <div className="border-t border-[var(--hevy-divider)] bg-[var(--hevy-inset)] px-5 py-4 font-mono text-[12px] leading-relaxed space-y-2.5">
                <div className="text-[var(--hevy-text-secondary)]">
                  Retract scapula, 1s pause on chest.
                </div>
                <div className="border-l-2 border-[var(--hevy-blue)] pl-3 text-[var(--hevy-text)] space-y-0.5">
                  <p>- Bench Press (DB): ~64 kg (32/ea) × 8 (logged)</p>
                  <p>- Chest Press (Mach): ~67.5 kg × 8 (est.)</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Hairline-divided capability strip (no icon-in-box cards) */}
        <section className="mt-16 grid gap-8 border-t border-[var(--hevy-border)] pt-10 sm:grid-cols-3">
          <div>
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-[var(--hevy-text)]">
              <StickyNote className="h-4 w-4 text-[var(--hevy-text-secondary)] stroke-[1.8]" />
              Swap Notes
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Adds backup lifts and weights to your Hevy Pinned Notes inside bounded markers,
              keeping your own cues untouched.
            </p>
          </div>
          <div>
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-[var(--hevy-text)]">
              <Shuffle className="h-4 w-4 text-[var(--hevy-text-secondary)] stroke-[1.8]" />
              Adapt Routine
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Swap out busy stations before you start, either as a separate copy or a 1-tap
              reversible in-place update for Hevy Free.
            </p>
          </div>
          <div>
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-[var(--hevy-text)]">
              <ShieldCheck className="h-4 w-4 text-[var(--hevy-text-secondary)] stroke-[1.8]" />
              Your Data Only
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Uses only your own Hevy workout history. Never shared across users or used to train
              AI.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--hevy-border)] bg-[var(--hevy-canvas)] px-4 py-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] text-center text-[12px] text-[var(--hevy-text-muted)]">
        BusyGym is an independent companion built with the Hevy API and is not affiliated with Hevy
        Studios, S.L.
      </footer>
    </div>
  );
}

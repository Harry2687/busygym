import { ArrowRight, Check, ShieldCheck, Shuffle, StickyNote } from "lucide-react";
import { BrandMark, EquipmentAvatar, ThemeToggleButton } from "../components/HevyUI";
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
      <header className="border-b border-[var(--hevy-border)] bg-[var(--hevy-surface)] pt-safe">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <BrandMark className="h-6 w-6 text-[var(--hevy-text)]" />
            <span className="text-[17px] font-extrabold tracking-[0.04em] text-[var(--hevy-text)]">
              BUSYGYM
            </span>
            <span className="rounded-full bg-[var(--hevy-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--hevy-text-secondary)]">
              for Hevy
            </span>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggleButton resolved={resolvedTheme} onToggle={onToggleTheme} />
            <button
              type="button"
              onClick={onOpenHowItWorks}
              className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
            >
              How it works
            </button>
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
            >
              Privacy
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6 sm:py-16">
        {errorMsg && (
          <div className="mb-6 rounded-2xl border border-[var(--hevy-danger-border)] bg-[var(--hevy-danger-bg)] px-4 py-3 text-[13px] text-[var(--hevy-danger-text)]">
            Sign-in failed (<span className="font-mono">{errorMsg}</span>). Double-check your OAuth
            redirect URI and credentials.
          </div>
        )}

        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-[var(--hevy-blue-soft)] px-3 py-1 text-[12px] font-semibold text-[var(--hevy-blue)]">
              Companion for Hevy · No Pro Required
            </div>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-[var(--hevy-text)] sm:text-[40px] leading-[1.12]">
              Never lose a set to a crowded gym.
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-[var(--hevy-text-secondary)]">
              BusyGym calculates backup exercises and working weights from your Hevy history, then
              writes them straight into your native{" "}
              <strong className="font-semibold text-[var(--hevy-text)]">Pinned Notes</strong>—ready
              the moment a rack or cable is taken.
            </p>

            <div className="mt-7 flex flex-col gap-2.5 sm:flex-row">
              {oauthConfigured ? (
                <a
                  href="/auth/login"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--hevy-blue)] px-5 py-3 text-[14px] font-semibold text-white transition hover:bg-[var(--hevy-blue-hover)] active:scale-[0.99]"
                >
                  Connect with Hevy
                  <ArrowRight className="h-4 w-4" />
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
                className="inline-flex items-center justify-center rounded-xl bg-[var(--hevy-subtle)] px-5 py-3 text-[14px] font-semibold text-[var(--hevy-text)] transition hover:bg-[var(--hevy-hover)] active:scale-[0.99] cursor-pointer disabled:opacity-50"
              >
                {loadingDemo ? "Loading demo..." : "Try Demo"}
              </button>
            </div>

            <div className="mt-5 flex flex-col gap-2 text-[13px] text-[var(--hevy-text-secondary)] sm:flex-row sm:flex-wrap sm:gap-x-5">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-[var(--hevy-success-text)]" />
                Keeps your personal notes intact
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-[var(--hevy-success-text)]" />
                One-tap cleanup anytime
              </span>
            </div>
          </div>

          {/* Authentic Hevy Feed Card Preview */}
          <div className="lg:col-span-6">
            <div className="hevy-card overflow-hidden rounded-2xl">
              <div className="px-5 pb-4 pt-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[12px] font-semibold text-[var(--hevy-blue)]">
                      Hevy Pinned Note Preview
                    </div>
                    <div className="mt-0.5 text-[16px] font-bold text-[var(--hevy-text)]">
                      Bench Press (Barbell)
                    </div>
                  </div>
                  <span className="rounded-full bg-[var(--hevy-subtle)] px-3 py-1 text-[12px] font-semibold text-[var(--hevy-text)] tabular-nums">
                    3 × 8
                  </span>
                </div>

                <div className="mt-3 flex gap-7">
                  <div>
                    <div className="text-[11px] text-[var(--hevy-text-secondary)]">Equipment</div>
                    <div className="mt-0.5 text-[14px] font-medium text-[var(--hevy-text)]">
                      Barbell
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--hevy-text-secondary)]">Last Logged</div>
                    <div className="mt-0.5 text-[14px] font-medium text-[var(--hevy-text)] tabular-nums">
                      80 kg × 8
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--hevy-text-secondary)]">Backups</div>
                    <div className="mt-0.5 text-[14px] font-medium text-[var(--hevy-blue)] tabular-nums">
                      2 ready
                    </div>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[var(--hevy-divider)] border-t border-[var(--hevy-divider)]">
                <div className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <EquipmentAvatar equipment="dumbbell" highlight />
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-medium text-[var(--hevy-text)]">
                        Bench Press (Dumbbell)
                      </div>
                      <div className="text-[12px] text-[var(--hevy-success-text)]">
                        Direct · logged 11d ago
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="text-[14px] font-bold text-[var(--hevy-blue)]">
                      ~64 kg (32/ea)
                    </div>
                    <div className="text-[12px] text-[var(--hevy-text-secondary)]">× 8</div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <EquipmentAvatar equipment="machine" />
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-medium text-[var(--hevy-text)]">
                        Chest Press (Machine)
                      </div>
                      <div className="text-[12px] text-[var(--hevy-blue)]">Estimated</div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="text-[14px] font-bold text-[var(--hevy-blue)]">~67.5 kg</div>
                    <div className="text-[12px] text-[var(--hevy-text-secondary)]">× 8</div>
                  </div>
                </div>
              </div>

              <div className="border-t border-[var(--hevy-divider)] bg-[var(--hevy-inset)] p-4 space-y-2.5 font-mono text-[11px] leading-relaxed">
                <div className="rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-surface)] p-3 text-[var(--hevy-text-secondary)]">
                  <div className="mb-1 font-sans text-[10px] font-semibold uppercase tracking-wider text-[var(--hevy-text-muted)]">
                    Your note (untouched)
                  </div>
                  Retract scapula, 1s pause on chest.
                </div>
                <div className="rounded-xl border border-[var(--hevy-blue-soft-border)] bg-[var(--hevy-blue-soft)] p-3 text-[var(--hevy-text)]">
                  <div className="mb-1 font-sans text-[10px] font-semibold uppercase tracking-wider text-[var(--hevy-blue)]">
                    BusyGym Swaps
                  </div>
                  <p>- Bench Press (DB): ~64 kg (32/ea) × 8 (logged)</p>
                  <p>- Chest Press (Mach): ~67.5 kg × 8 (est.)</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Hevy Dashboard Style Feature Tiles */}
        <section className="mt-12 grid gap-3.5 sm:grid-cols-3">
          <div className="hevy-card rounded-2xl p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--hevy-blue-soft)] text-[var(--hevy-blue)]">
              <StickyNote className="h-5 w-5 stroke-[1.9]" />
            </div>
            <h2 className="mt-3.5 text-[15px] font-bold text-[var(--hevy-text)]">Swap Notes</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Auto-synced into your Hevy Pinned Notes for unexpected mid-workout bottlenecks,
              keeping your own cues intact.
            </p>
          </div>
          <div className="hevy-card rounded-2xl p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--hevy-blue-soft)] text-[var(--hevy-blue)]">
              <Shuffle className="h-5 w-5 stroke-[1.9]" />
            </div>
            <h2 className="mt-3.5 text-[15px] font-bold text-[var(--hevy-text)]">Adapt Routine</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Racks full or hotel gym? Rework a routine before you start in-place or as a copy, with
              1-tap restore.
            </p>
          </div>
          <div className="hevy-card rounded-2xl p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--hevy-blue-soft)] text-[var(--hevy-blue)]">
              <ShieldCheck className="h-5 w-5 stroke-[1.9]" />
            </div>
            <h2 className="mt-3.5 text-[15px] font-bold text-[var(--hevy-text)]">Your Data Only</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--hevy-text-secondary)]">
              Calibrated strictly from your own Hevy history. Zero cross-user pooling or AI
              training.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--hevy-border)] bg-[var(--hevy-canvas)] px-4 py-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] text-center text-[12px] text-[var(--hevy-text-secondary)]">
        BusyGym is an independent companion built with the Hevy API and is not affiliated with Hevy
        Studios, S.L.
      </footer>
    </div>
  );
}

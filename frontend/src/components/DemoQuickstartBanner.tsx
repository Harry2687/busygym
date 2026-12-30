import { ArrowRight, CheckCircle2, ChevronDown, ChevronUp, Circle, Compass, X } from "lucide-react";
import { useState } from "react";

export interface DemoTourProgress {
  inspectedSwap: boolean;
  syncedNote: boolean;
  adaptedRoutine: boolean;
}

interface DemoQuickstartBannerProps {
  oauthConfigured: boolean;
  progress: DemoTourProgress;
  onGoSwaps: () => void;
  onGoAdapt: () => void;
  onDismiss: () => void;
}

export function DemoQuickstartBanner({
  oauthConfigured,
  progress,
  onGoSwaps,
  onGoAdapt,
  onDismiss,
}: DemoQuickstartBannerProps) {
  const [expandedMobile, setExpandedMobile] = useState(false);
  const completed = [progress.inspectedSwap, progress.syncedNote, progress.adaptedRoutine].filter(
    Boolean,
  ).length;

  const steps = [
    {
      id: "inspect",
      done: progress.inspectedSwap,
      title: "1. Check backup swaps",
      desc: "Expand any backup to see how the weight was estimated, edit it, or open Cheat Sheet.",
      action: onGoSwaps,
    },
    {
      id: "sync",
      done: progress.syncedNote,
      title: "2. Preview note sync",
      desc: "Tap Sync Notes to review the line-by-line diff while keeping your own notes intact.",
      action: onGoSwaps,
    },
    {
      id: "adapt",
      done: progress.adaptedRoutine,
      title: "3. Adapt a routine",
      desc: "Open Adapt Routine, block busy gear, and save a backup copy or temporary swap.",
      action: onGoAdapt,
    },
  ];

  return (
    <section className="mb-4 rounded-2xl border border-[var(--hevy-blue-soft-border)] bg-[var(--hevy-surface)] p-3.5 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--hevy-blue-soft)] text-[var(--hevy-blue)]">
            <Compass className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[14px] font-bold text-[var(--hevy-text)]">Demo Walkthrough</h2>
              <span className="rounded-full bg-[var(--hevy-blue-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--hevy-blue)] tabular-nums">
                {completed}/3 tried
              </span>
            </div>
            <p className="hidden text-[12px] text-[var(--hevy-text-secondary)] sm:block">
              Try the full workflow with sample Hevy history before connecting your account.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setExpandedMobile((prev) => !prev)}
            aria-expanded={expandedMobile}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--hevy-subtle)] px-2.5 py-1 text-[12px] font-semibold text-[var(--hevy-text)] cursor-pointer sm:hidden"
          >
            Steps
            {expandedMobile ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss walkthrough"
            className="rounded-full p-1.5 text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className={expandedMobile ? "block" : "hidden sm:block"}>
        <div className="mt-3.5 grid gap-2 sm:grid-cols-3">
          {steps.map((step) => (
            <button
              key={step.id}
              type="button"
              onClick={step.action}
              className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                step.done
                  ? "border-[var(--hevy-blue-soft-border)] bg-[var(--hevy-blue-soft)]/50"
                  : "border-[var(--hevy-border)] bg-[var(--hevy-inset)] hover:border-[var(--hevy-blue-soft-border)]"
              }`}
            >
              <div className="flex items-center gap-1.5">
                {step.done ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--hevy-success-text)]" />
                ) : (
                  <Circle className="h-4 w-4 shrink-0 text-[var(--hevy-text-muted)]" />
                )}
                <span className="text-[12px] font-semibold text-[var(--hevy-text)]">
                  {step.title}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[var(--hevy-text-secondary)]">
                {step.desc}
              </p>
            </button>
          ))}
        </div>

        {oauthConfigured && (
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hevy-divider)] pt-3">
            <span className="text-[12px] text-[var(--hevy-text-secondary)]">
              Ready to use your own routines? Works with Hevy Free (no Pro needed).
            </span>
            <a
              href="/auth/login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--hevy-blue)] px-3.5 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[var(--hevy-blue-hover)]"
            >
              Connect with Hevy
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        )}
      </div>
    </section>
  );
}

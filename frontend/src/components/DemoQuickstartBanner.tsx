import { Check, ChevronDown, ChevronUp, X } from "lucide-react";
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
      title: "Inspect a backup",
      desc: "Expand any swap row to see the estimate or open Cheat Sheet.",
      action: onGoSwaps,
    },
    {
      id: "sync",
      done: progress.syncedNote,
      title: "Preview note sync",
      desc: "Review the Pinned Notes diff without altering personal notes.",
      action: onGoSwaps,
    },
    {
      id: "adapt",
      done: progress.adaptedRoutine,
      title: "Adapt a routine",
      desc: "Block busy gear and save a copy or 1-tap temporary swap.",
      action: onGoAdapt,
    },
  ];

  return (
    <section className="hevy-card mb-5 overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between gap-2 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h2 className="text-[13.5px] font-semibold text-[var(--hevy-text)]">Demo Walkthrough</h2>
          <span className="text-[12px] text-[var(--hevy-text-secondary)] tabular-nums">
            {completed}/3 tried
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {oauthConfigured && (
            <a
              href="/auth/login"
              className="hidden text-[12px] font-semibold text-[var(--hevy-blue-text)] hover:underline sm:inline"
            >
              Connect Hevy
            </a>
          )}
          <button
            type="button"
            onClick={() => setExpandedMobile((prev) => !prev)}
            aria-expanded={expandedMobile}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--hevy-subtle)] px-2.5 py-1 text-[12px] font-medium text-[var(--hevy-text)] cursor-pointer sm:hidden"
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
            className="rounded-lg p-1 text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        className={`${expandedMobile ? "block" : "hidden sm:block"} border-t border-[var(--hevy-divider)]`}
      >
        <div className="grid divide-y divide-[var(--hevy-divider)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {steps.map((step, index) => (
            <button
              key={step.id}
              type="button"
              onClick={step.action}
              className="px-4 py-3 text-left transition hover:bg-[var(--hevy-inset)] sm:px-5 cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold tabular-nums ${
                    step.done
                      ? "bg-[var(--hevy-success-bg)] text-[var(--hevy-success-text)]"
                      : "bg-[var(--hevy-subtle)] text-[var(--hevy-text-muted)]"
                  }`}
                >
                  {step.done ? <Check className="h-2.5 w-2.5 stroke-[2.5]" /> : index + 1}
                </span>
                <span className="text-[12.5px] font-semibold text-[var(--hevy-text)]">
                  {step.title}
                </span>
              </div>
              <p className="mt-1 pl-6 text-[11.5px] leading-snug text-[var(--hevy-text-secondary)]">
                {step.desc}
              </p>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

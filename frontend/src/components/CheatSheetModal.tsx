import { Check, Download, Share2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  formatEquipment,
  formatSwapWeight,
  type GymEquipmentProfile,
  type RoutineSummary,
} from "../api/client";
import type { ResolvedTheme } from "../theme";

type CardFormat = "card" | "story";

interface CheatSheetModalProps {
  routine: RoutineSummary;
  weightUnit: "kg" | "lbs";
  gymProfile: GymEquipmentProfile;
  resolvedTheme: ResolvedTheme;
  onClose: () => void;
  onToast: (msg: string, tone?: "success" | "error") => void;
}

const KG_TO_LBS = 2.20462262185;

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 3 && ctx.measureText(`${out}...`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out.trimEnd()}...`;
}

function buildPlainTextCheatSheet(
  routine: RoutineSummary,
  weightUnit: "kg" | "lbs",
  gymProfile: GymEquipmentProfile,
): string {
  const lines: string[] = [`BusyGym Cheat Sheet: ${routine.title}`];
  if (gymProfile.max_dumbbell_kg) {
    const capDisp =
      weightUnit === "lbs"
        ? Math.round(gymProfile.max_dumbbell_kg * KG_TO_LBS * 2) / 2
        : Math.round(gymProfile.max_dumbbell_kg * 2) / 2;
    lines.push(`Gym profile: DB max ${capDisp} ${weightUnit}/hand`);
  }
  lines.push("");

  for (const ex of routine.exercises) {
    lines.push(`${ex.title} (${ex.set_count} x ${ex.rep_range_label})`);
    if (ex.swaps.length === 0) {
      lines.push("  - No backups available for current equipment");
    } else {
      for (const swap of ex.swaps) {
        const w = formatSwapWeight(swap);
        const tag = swap.capped_at_max ? `${swap.confidence_label}, DB max` : swap.confidence_label;
        lines.push(`  - ${swap.backup_title}: ${w} x ${swap.rep_range_label} (${tag})`);
      }
    }
    lines.push("");
  }

  lines.push("Generated with BusyGym for Hevy (https://busygym.harrys-lab.com)");
  return lines.join("\n").trim();
}

function renderCheatSheetCanvas(
  canvas: HTMLCanvasElement,
  routine: RoutineSummary,
  weightUnit: "kg" | "lbs",
  gymProfile: GymEquipmentProfile,
  theme: "dark" | "light",
  format: CardFormat,
) {
  const width = 1080;
  const padX = 64;
  const innerW = width - padX * 2;
  const exercises = format === "story" ? routine.exercises.slice(0, 5) : routine.exercises;

  const isDark = theme === "dark";
  const palette = isDark
    ? {
        bg: "#09090B",
        card: "#131316",
        border: "rgba(255, 255, 255, 0.09)",
        divider: "rgba(255, 255, 255, 0.07)",
        text: "#FAFAFA",
        secondary: "#9898A3",
        muted: "#686873",
        accent: "#60B0FF",
        greenText: "#32D74B",
        warnText: "#FFD60A",
      }
    : {
        bg: "#F6F7F9",
        card: "#FFFFFF",
        border: "rgba(17, 24, 39, 0.09)",
        divider: "rgba(17, 24, 39, 0.07)",
        text: "#111317",
        secondary: "#5F6673",
        muted: "#8C93A1",
        accent: "#1677F0",
        greenText: "#067647",
        warnText: "#B45309",
      };

  const rowGap = 18;
  const swapRowH = 76;
  const headerH = 228;
  const footerH = 108;
  const itemHeights = exercises.map((ex) => {
    const swapCount = Math.max(1, Math.min(ex.swaps.length, 2));
    return 92 + swapCount * swapRowH + 14;
  });
  const bodyH =
    itemHeights.reduce((acc, h) => acc + h, 0) + Math.max(0, exercises.length - 1) * rowGap;
  const minHeight = format === "story" ? 1920 : Math.max(960, headerH + bodyH + footerH + 40);
  const height = Math.max(minHeight, headerH + bodyH + footerH + 40);

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Canvas background
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  const fontSans =
    '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif';

  // Clean minimalist header strip (no top neon bar or pill eyebrow)
  ctx.fillStyle = palette.secondary;
  ctx.font = `700 20px ${fontSans}`;
  ctx.fillText("BUSYGYM  ·  BACKUP CHEAT SHEET", padX, 74);

  const metaParts = [weightUnit.toUpperCase()];
  if (gymProfile.max_dumbbell_kg) {
    const capDisp =
      weightUnit === "lbs"
        ? Math.round(gymProfile.max_dumbbell_kg * KG_TO_LBS * 2) / 2
        : Math.round(gymProfile.max_dumbbell_kg * 2) / 2;
    metaParts.push(`DB MAX ${capDisp} ${weightUnit.toUpperCase()}/EA`);
  }
  const metaText = metaParts.join("  ·  ");
  ctx.font = `600 20px ${fontSans}`;
  const metaW = ctx.measureText(metaText).width;
  ctx.fillStyle = palette.muted;
  ctx.fillText(metaText, width - padX - metaW, 74);

  // Routine Title
  ctx.fillStyle = palette.text;
  ctx.font = `800 48px ${fontSans}`;
  ctx.fillText(truncateText(ctx, routine.title, innerW), padX, 144);

  ctx.fillStyle = palette.secondary;
  ctx.font = `500 23px ${fontSans}`;
  ctx.fillText(
    `${routine.exercises.length} exercise${routine.exercises.length === 1 ? "" : "s"} · Backup lifts & weights for when equipment is taken`,
    padX,
    186,
  );

  // Exercise Cards
  let y = headerH;
  for (let i = 0; i < exercises.length; i++) {
    const ex = exercises[i];
    const cardH = itemHeights[i];

    ctx.fillStyle = palette.card;
    roundRectPath(ctx, padX, y, innerW, cardH, 22);
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Primary exercise title
    ctx.fillStyle = palette.text;
    ctx.font = `700 29px ${fontSans}`;
    ctx.fillText(truncateText(ctx, ex.title, innerW - 200), padX + 32, y + 46);

    // Equipment subtitle
    ctx.fillStyle = palette.secondary;
    ctx.font = `500 20px ${fontSans}`;
    ctx.fillText(formatEquipment(ex.equipment), padX + 32, y + 74);

    // Target sets x reps (plain clean tabular typography, no pill box)
    const targetLabel = `${ex.set_count} × ${ex.rep_range_label}`;
    ctx.font = `600 23px ${fontSans}`;
    const targetW = ctx.measureText(targetLabel).width;
    ctx.fillStyle = palette.secondary;
    ctx.fillText(targetLabel, padX + innerW - 32 - targetW, y + 46);

    // Hairline divider
    ctx.strokeStyle = palette.divider;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padX + 32, y + 92);
    ctx.lineTo(padX + innerW - 32, y + 92);
    ctx.stroke();

    const swapsToDraw = ex.swaps.slice(0, 2);
    if (swapsToDraw.length === 0) {
      ctx.fillStyle = palette.muted;
      ctx.font = `500 21px ${fontSans}`;
      ctx.fillText("No backup available for selected equipment", padX + 32, y + 138);
    } else {
      let rowY = y + 106;
      for (let sIdx = 0; sIdx < swapsToDraw.length; sIdx++) {
        const swap = swapsToDraw[sIdx];
        const weightStr = `${formatSwapWeight(swap)} × ${swap.rep_range_label}`;
        ctx.font = `700 25px ${fontSans}`;
        const weightW = ctx.measureText(weightStr).width;

        // Backup name (clean left alignment, no blue bullet dots)
        ctx.fillStyle = palette.text;
        ctx.font = `600 24px ${fontSans}`;
        ctx.fillText(
          truncateText(ctx, swap.backup_title, innerW - weightW - 96),
          padX + 32,
          rowY + 26,
        );

        // Equipment + confidence line
        const eqText = `${formatEquipment(swap.backup_equipment)} · `;
        ctx.font = `500 18px ${fontSans}`;
        ctx.fillStyle = palette.secondary;
        ctx.fillText(eqText, padX + 32, rowY + 52);
        const eqW = ctx.measureText(eqText).width;

        const confText = swap.capped_at_max
          ? `${swap.confidence_label} · DB max`
          : swap.confidence_label;
        ctx.font = `600 18px ${fontSans}`;
        ctx.fillStyle = swap.capped_at_max
          ? palette.warnText
          : swap.tier === "direct"
            ? palette.greenText
            : palette.secondary;
        ctx.fillText(confText, padX + 32 + eqW, rowY + 52);

        // Weight right aligned in crisp primary text
        ctx.fillStyle = palette.text;
        ctx.font = `700 25px ${fontSans}`;
        ctx.fillText(weightStr, padX + innerW - 32 - weightW, rowY + 34);

        if (sIdx < swapsToDraw.length - 1) {
          ctx.strokeStyle = palette.divider;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(padX + 32, rowY + 70);
          ctx.lineTo(padX + innerW - 32, rowY + 70);
          ctx.stroke();
        }

        rowY += swapRowH;
      }
    }

    y += cardH + rowGap;
  }

  if (format === "story" && routine.exercises.length > exercises.length) {
    ctx.fillStyle = palette.secondary;
    ctx.font = `500 21px ${fontSans}`;
    ctx.fillText(
      `+ ${routine.exercises.length - exercises.length} more exercise(s) in BusyGym`,
      padX,
      y + 18,
    );
  }

  // Footer
  const footerY = height - 48;
  ctx.strokeStyle = palette.divider;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, footerY - 34);
  ctx.lineTo(width - padX, footerY - 34);
  ctx.stroke();

  ctx.fillStyle = palette.muted;
  ctx.font = `500 20px ${fontSans}`;
  ctx.fillText("Estimated from personal Hevy history", padX, footerY);

  const brandUrl = "busygym.harrys-lab.com";
  ctx.font = `600 21px ${fontSans}`;
  const urlW = ctx.measureText(brandUrl).width;
  ctx.fillStyle = palette.accent;
  ctx.fillText(brandUrl, width - padX - urlW, footerY);
}

export function CheatSheetModal({
  routine,
  weightUnit,
  gymProfile,
  resolvedTheme,
  onClose,
  onToast,
}: CheatSheetModalProps) {
  const [format, setFormat] = useState<CardFormat>("card");
  const [cardTheme, setCardTheme] = useState<"dark" | "light">(resolvedTheme);
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const plainText = useMemo(
    () => buildPlainTextCheatSheet(routine, weightUnit, gymProfile),
    [routine, weightUnit, gymProfile],
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    const draw = () => {
      if (!cancelled) {
        renderCheatSheetCanvas(canvas, routine, weightUnit, gymProfile, cardTheme, format);
      }
    };
    draw();
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(draw);
    }
    return () => {
      cancelled = true;
    };
  }, [routine, weightUnit, gymProfile, cardTheme, format]);

  const fileSlug = routine.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 36);
  const fileName = `busygym-${fileSlug || "routine"}-${format}.png`;

  function handleDownloadPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) {
        onToast("Could not export PNG", "error");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      onToast("Saved Busy Gym Cheat Sheet PNG", "success");
    }, "image/png");
  }

  async function handleSharePng() {
    const canvas = canvasRef.current;
    if (!canvas || typeof navigator === "undefined" || !navigator.share) {
      handleDownloadPng();
      return;
    }
    setSharing(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) {
        onToast("Could not prepare image", "error");
        return;
      }
      const file = new File([blob], fileName, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: `BusyGym Cheat Sheet: ${routine.title}`,
          text: `Backup swaps for ${routine.title}`,
          files: [file],
        });
      } else {
        handleDownloadPng();
      }
    } catch (err) {
      if (err instanceof Error && err.name !== "AbortError") {
        handleDownloadPng();
      }
    } finally {
      setSharing(false);
    }
  }

  async function handleCopyText() {
    try {
      await navigator.clipboard.writeText(plainText);
      setCopied(true);
      onToast("Copied text cheat sheet to clipboard", "success");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast("Could not access clipboard", "error");
    }
  }

  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Close modal"
        onClick={onClose}
        className="fixed inset-0 cursor-default bg-black/65 backdrop-blur-xs"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cheat-sheet-title"
        className="hevy-card relative z-10 flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--hevy-divider)] px-5 py-4">
          <div>
            <h2 id="cheat-sheet-title" className="text-[16px] font-bold text-[var(--hevy-text)]">
              {routine.title}
            </h2>
            <p className="mt-0.5 text-[12px] text-[var(--hevy-text-secondary)]">
              Shareable backup cheat sheet
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-[var(--hevy-text-secondary)] hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Format & Theme Controls (Neutral elevated segmented switches) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hevy-divider)] bg-[var(--hevy-inset)] px-5 py-3">
          <div className="inline-flex rounded-xl bg-[var(--hevy-subtle)] p-1">
            {(
              [
                { id: "card", label: "Card PNG" },
                { id: "story", label: "9:16 Story" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFormat(opt.id)}
                className={`rounded-lg px-3 py-1 text-[12px] font-semibold transition cursor-pointer ${
                  format === opt.id
                    ? "hevy-segment-active"
                    : "text-[var(--hevy-text-secondary)] hover:text-[var(--hevy-text)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-xl bg-[var(--hevy-subtle)] p-1">
            {(["dark", "light"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setCardTheme(t)}
                className={`rounded-lg px-3 py-1 text-[12px] font-semibold capitalize transition cursor-pointer ${
                  cardTheme === t
                    ? "hevy-segment-active"
                    : "text-[var(--hevy-text-secondary)] hover:text-[var(--hevy-text)]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Live Rendered PNG Preview */}
        <div className="flex-1 overflow-y-auto bg-[var(--hevy-canvas)] p-4 sm:p-5">
          <div className="mx-auto max-w-md overflow-hidden rounded-2xl border border-[var(--hevy-border)] shadow-md">
            <canvas ref={canvasRef} className="block h-auto w-full" />
          </div>
        </div>

        {/* Action Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hevy-divider)] px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] sm:pb-3.5">
          <button
            type="button"
            onClick={handleCopyText}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--hevy-border-strong)] bg-[var(--hevy-surface)] px-3.5 py-2 text-[13px] font-semibold text-[var(--hevy-text)] transition hover:bg-[var(--hevy-subtle)] cursor-pointer"
          >
            {copied && <Check className="h-3.5 w-3.5 text-[var(--hevy-success-text)]" />}
            {copied ? "Copied Text" : "Copy Text"}
          </button>

          <div className="flex items-center gap-2">
            {canNativeShare && (
              <button
                type="button"
                onClick={handleSharePng}
                disabled={sharing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--hevy-border-strong)] bg-[var(--hevy-surface)] px-3.5 py-2 text-[13px] font-semibold text-[var(--hevy-text)] transition hover:bg-[var(--hevy-subtle)] cursor-pointer disabled:opacity-50"
              >
                <Share2 className="h-3.5 w-3.5" />
                {sharing ? "Sharing..." : "Share"}
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--hevy-blue)] px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-[var(--hevy-blue-hover)] cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Download PNG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

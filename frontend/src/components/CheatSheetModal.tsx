import { Check, Copy, Download, Share2, X } from "lucide-react";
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
        bg: "#000000",
        card: "#14161A",
        border: "#262930",
        inset: "#1B1E24",
        text: "#F7F8FA",
        secondary: "#9BA3B0",
        muted: "#6B7280",
        blue: "#0A84FF",
        blueSoft: "rgba(10, 132, 255, 0.16)",
        greenBg: "rgba(16, 185, 129, 0.15)",
        greenText: "#34D399",
        warnBg: "rgba(245, 158, 11, 0.16)",
        warnText: "#FBBF24",
      }
    : {
        bg: "#F2F4F7",
        card: "#FFFFFF",
        border: "#E2E6EC",
        inset: "#F7F8FA",
        text: "#111827",
        secondary: "#4B5563",
        muted: "#6B7280",
        blue: "#1D82F5",
        blueSoft: "rgba(29, 130, 245, 0.10)",
        greenBg: "rgba(16, 185, 129, 0.12)",
        greenText: "#047857",
        warnBg: "rgba(217, 119, 6, 0.12)",
        warnText: "#B45309",
      };

  const rowGap = 20;
  const headerH = 246;
  const footerH = 112;
  const itemHeights = exercises.map((ex) => {
    const swapCount = Math.max(1, Math.min(ex.swaps.length, 2));
    return 94 + swapCount * 66 + 22;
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

  // Subtle top accent bar
  ctx.fillStyle = palette.blue;
  ctx.fillRect(0, 0, width, 10);

  const fontSans =
    '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif';

  // Brand lockup + badge
  const badgeText = "BUSYGYM CHEAT SHEET";
  ctx.font = `700 20px ${fontSans}`;
  const badgeW = ctx.measureText(badgeText).width + 44;
  ctx.fillStyle = palette.blueSoft;
  roundRectPath(ctx, padX, 54, badgeW, 42, 21);
  ctx.fill();

  ctx.fillStyle = palette.blue;
  ctx.fillText(badgeText, padX + 22, 82);

  // Unit & optional gym max pill on top-right
  const metaParts = [weightUnit.toUpperCase()];
  if (gymProfile.max_dumbbell_kg) {
    const capDisp =
      weightUnit === "lbs"
        ? Math.round(gymProfile.max_dumbbell_kg * KG_TO_LBS * 2) / 2
        : Math.round(gymProfile.max_dumbbell_kg * 2) / 2;
    metaParts.push(`DB MAX ${capDisp} ${weightUnit.toUpperCase()}/EA`);
  }
  const metaText = metaParts.join(" · ");
  ctx.font = `600 20px ${fontSans}`;
  const metaW = ctx.measureText(metaText).width + 36;
  ctx.fillStyle = palette.card;
  roundRectPath(ctx, width - padX - metaW, 54, metaW, 42, 21);
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = palette.secondary;
  ctx.fillText(metaText, width - padX - metaW + 18, 82);

  // Routine Title
  ctx.fillStyle = palette.text;
  ctx.font = `800 50px ${fontSans}`;
  ctx.fillText(truncateText(ctx, routine.title, innerW), padX, 160);

  ctx.fillStyle = palette.secondary;
  ctx.font = `500 24px ${fontSans}`;
  ctx.fillText(
    `${routine.exercises.length} exercise${routine.exercises.length === 1 ? "" : "s"} · Backup lifts & weights for when equipment is taken`,
    padX,
    202,
  );

  // Exercise Cards
  let y = headerH;
  for (let i = 0; i < exercises.length; i++) {
    const ex = exercises[i];
    const cardH = itemHeights[i];

    ctx.fillStyle = palette.card;
    roundRectPath(ctx, padX, y, innerW, cardH, 26);
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Primary exercise title
    ctx.fillStyle = palette.text;
    ctx.font = `700 30px ${fontSans}`;
    ctx.fillText(truncateText(ctx, ex.title, innerW - 220), padX + 30, y + 48);

    // Equipment subtitle
    ctx.fillStyle = palette.secondary;
    ctx.font = `500 21px ${fontSans}`;
    ctx.fillText(formatEquipment(ex.equipment), padX + 30, y + 78);

    // Target sets x reps pill
    const targetLabel = `${ex.set_count} × ${ex.rep_range_label}`;
    ctx.font = `700 22px ${fontSans}`;
    const pillW = ctx.measureText(targetLabel).width + 32;
    ctx.fillStyle = palette.inset;
    roundRectPath(ctx, padX + innerW - 30 - pillW, y + 24, pillW, 42, 21);
    ctx.fill();
    ctx.fillStyle = palette.text;
    ctx.fillText(targetLabel, padX + innerW - 30 - pillW + 16, y + 53);

    // Divider
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padX + 28, y + 96);
    ctx.lineTo(padX + innerW - 28, y + 96);
    ctx.stroke();

    const swapsToDraw = ex.swaps.slice(0, 2);
    if (swapsToDraw.length === 0) {
      ctx.fillStyle = palette.muted;
      ctx.font = `500 22px ${fontSans}`;
      ctx.fillText("No backup available for selected equipment", padX + 30, y + 140);
    } else {
      let rowY = y + 114;
      for (const swap of swapsToDraw) {
        // Blue bullet dot
        ctx.fillStyle = palette.blue;
        ctx.beginPath();
        ctx.arc(padX + 40, rowY + 18, 6, 0, Math.PI * 2);
        ctx.fill();

        const weightStr = `${formatSwapWeight(swap)} × ${swap.rep_range_label}`;
        ctx.font = `700 26px ${fontSans}`;
        const weightW = ctx.measureText(weightStr).width;

        // Backup name
        ctx.fillStyle = palette.text;
        ctx.font = `600 25px ${fontSans}`;
        ctx.fillText(
          truncateText(ctx, swap.backup_title, innerW - weightW - 140),
          padX + 60,
          rowY + 26,
        );

        // Confidence / DB max badge line
        const badgeText = swap.capped_at_max
          ? `${swap.confidence_label} · DB max`
          : swap.confidence_label;
        ctx.font = `600 18px ${fontSans}`;
        ctx.fillStyle = swap.capped_at_max
          ? palette.warnText
          : swap.tier === "direct"
            ? palette.greenText
            : palette.secondary;
        ctx.fillText(
          `${formatEquipment(swap.backup_equipment)} · ${badgeText}`,
          padX + 60,
          rowY + 52,
        );

        // Weight right aligned
        ctx.fillStyle = palette.blue;
        ctx.font = `700 26px ${fontSans}`;
        ctx.fillText(weightStr, padX + innerW - 30 - weightW, rowY + 34);

        rowY += 66;
      }
    }

    y += cardH + rowGap;
  }

  if (format === "story" && routine.exercises.length > exercises.length) {
    ctx.fillStyle = palette.secondary;
    ctx.font = `600 22px ${fontSans}`;
    ctx.fillText(
      `+ ${routine.exercises.length - exercises.length} more exercise(s) in BusyGym`,
      padX,
      y + 16,
    );
  }

  // Footer
  const footerY = height - 52;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, footerY - 36);
  ctx.lineTo(width - padX, footerY - 36);
  ctx.stroke();

  ctx.fillStyle = palette.secondary;
  ctx.font = `500 22px ${fontSans}`;
  ctx.fillText("Estimated from personal Hevy history", padX, footerY);

  const brandUrl = "busygym.harrys-lab.com";
  ctx.font = `700 24px ${fontSans}`;
  const urlW = ctx.measureText(brandUrl).width;
  ctx.fillStyle = palette.blue;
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
    renderCheatSheetCanvas(canvas, routine, weightUnit, gymProfile, cardTheme, format);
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
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hevy-blue)]">
              Shareable Cheat Sheet
            </div>
            <h2 id="cheat-sheet-title" className="text-[16px] font-bold text-[var(--hevy-text)]">
              {routine.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-2 text-[var(--hevy-text-secondary)] hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Format & Theme Controls */}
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
                    ? "bg-[var(--hevy-blue)] text-white"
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
                    ? "bg-[var(--hevy-blue)] text-white"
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
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--hevy-subtle)] px-3.5 py-2 text-[13px] font-semibold text-[var(--hevy-text)] transition hover:bg-[var(--hevy-hover)] cursor-pointer"
          >
            {copied ? (
              <Check className="h-4 w-4 text-[var(--hevy-success-text)]" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
            {copied ? "Copied Text" : "Copy Text"}
          </button>

          <div className="flex items-center gap-2">
            {canNativeShare && (
              <button
                type="button"
                onClick={handleSharePng}
                disabled={sharing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--hevy-blue-soft-border)] bg-[var(--hevy-blue-soft)] px-3.5 py-2 text-[13px] font-semibold text-[var(--hevy-blue)] transition hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                <Share2 className="h-4 w-4" />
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

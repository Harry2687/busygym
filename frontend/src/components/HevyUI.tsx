import {
  Activity,
  Cable,
  Cog,
  Dumbbell,
  Layers,
  Moon,
  Sun,
  User,
} from "lucide-react";
import { ResolvedTheme } from "../theme";

export function BrandMark({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2.5"
        y="7.5"
        width="5"
        height="13"
        rx="2.2"
        stroke="currentColor"
        strokeWidth="2.2"
      />
      <rect
        x="20.5"
        y="7.5"
        width="5"
        height="13"
        rx="2.2"
        stroke="currentColor"
        strokeWidth="2.2"
      />
      <path
        d="M7.5 11.2H16.5L14.2 8.8M20.5 16.8H11.5L13.8 19.2"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function UserAvatar({
  username,
  profilePic,
  size = "md",
}: {
  username: string;
  profilePic?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const sizeClass =
    size === "lg"
      ? "h-14 w-14 text-base"
      : size === "sm"
        ? "h-8 w-8 text-xs"
        : "h-10 w-10 text-sm";

  const initials = username
    .replace(/[^a-zA-Z0-9]/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "U";

  if (profilePic) {
    return (
      <img
        src={profilePic}
        alt={username}
        className={`${sizeClass} shrink-0 rounded-full object-cover border border-[var(--hevy-border)]`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full bg-[var(--hevy-blue-soft)] font-semibold text-[var(--hevy-blue)] border border-[var(--hevy-blue-soft-border)]`}
    >
      {initials}
    </div>
  );
}

export function EquipmentAvatar({
  equipment,
  highlight = false,
}: {
  equipment: string;
  highlight?: boolean;
}) {
  const iconClass = "h-4 w-4 stroke-[1.8]";

  const renderIcon = () => {
    switch (equipment) {
      case "cable":
        return <Cable className={iconClass} />;
      case "machine":
        return <Cog className={iconClass} />;
      case "none":
        return <User className={iconClass} />;
      case "resistance_band":
      case "suspension":
        return <Activity className={iconClass} />;
      case "plate":
        return <Layers className={iconClass} />;
      default:
        return <Dumbbell className={iconClass} />;
    }
  };

  return (
    <div
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition ${
        highlight
          ? "border-[var(--hevy-blue-soft-border)] bg-[var(--hevy-blue-soft)] text-[var(--hevy-blue)]"
          : "border-[var(--hevy-border)] bg-[var(--hevy-subtle)] text-[var(--hevy-text-secondary)]"
      }`}
    >
      {renderIcon()}
    </div>
  );
}

export function ThemeToggleButton({
  resolved,
  onToggle,
  className = "",
}: {
  resolved: ResolvedTheme;
  onToggle: () => void;
  className?: string;
}) {
  const isDark = resolved === "dark";
  return (
    <button
      type="button"
      onClick={onToggle}
      title={isDark ? "Switch to Light Mode (Hevy Web)" : "Switch to Dark Mode (Hevy App)"}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className={`inline-flex items-center justify-center rounded-full p-2 text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer ${className}`}
    >
      {isDark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
    </button>
  );
}

export function HevyToggle({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
        checked ? "bg-[var(--hevy-blue)]" : "bg-[var(--hevy-hover)]"
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
          checked ? "translate-x-[22px]" : "translate-x-[2px]"
        }`}
      />
    </button>
  );
}

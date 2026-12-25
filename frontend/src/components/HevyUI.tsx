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
      viewBox="52 52 408 408"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M80 184H95C97.2 184 99 185.8 99 188V324C99 326.2 97.2 328 95 328H80C71.2 328 64 320.8 64 312V200C64 191.2 71.2 184 80 184Z"
        fill="currentColor"
      />
      <rect x="114" y="152" width="50" height="208" rx="16" fill="currentColor" />
      <rect x="348" y="152" width="50" height="208" rx="16" fill="currentColor" />
      <path
        d="M417 184H432C440.8 184 448 191.2 448 200V312C448 320.8 440.8 328 432 328H417C414.8 328 413 326.2 413 324V188C413 185.8 414.8 184 417 184Z"
        fill="currentColor"
      />
      <path
        d="M185 203H282V186.5C282 180.4 289.2 177.2 293.7 181.3L326.6 210.8C329.7 213.6 329.7 218.4 326.6 221.2L293.7 250.7C289.2 254.8 282 251.6 282 245.5V229H185C183.3 229 182 227.7 182 226V206C182 204.3 183.3 203 185 203Z"
        fill="currentColor"
      />
      <path
        d="M327 309H230V325.5C230 331.6 222.8 334.8 218.3 330.7L185.4 301.2C182.3 298.4 182.3 293.6 185.4 290.8L218.3 261.3C222.8 257.2 230 260.4 230 266.5V283H327C328.7 283 330 284.3 330 286V306C330 307.7 328.7 309 327 309Z"
        fill="currentColor"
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

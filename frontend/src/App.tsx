import {
  Activity,
  ClipboardList,
  Copy,
  Dumbbell,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
  Shuffle,
  StickyNote,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { type ActiveSnapshot, api, type DashboardResponse, type MeResponse } from "./api/client";
import { DemoQuickstartBanner, type DemoTourProgress } from "./components/DemoQuickstartBanner";
import { BrandMark, ThemeToggleButton, UserAvatar } from "./components/HevyUI";
import { HowItWorksModal } from "./components/HowItWorksModal";
import { Dashboard } from "./pages/Dashboard";
import { Landing } from "./pages/Landing";
import { Privacy } from "./pages/Privacy";
import { RoutineForker } from "./pages/RoutineForker";
import { Settings } from "./pages/Settings";
import { useTheme } from "./theme";

type Tab = "swaps" | "forker" | "settings" | "privacy";

function isPrivacyPath(): boolean {
  return window.location.pathname.replace(/\/+$/, "") === "/privacy";
}

function formatRelativeSync(iso: string | null): string {
  if (!iso) return "Not synced yet";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "Recently synced";
  return dt.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function App() {
  const {
    preference: themePreference,
    resolved: resolvedTheme,
    setPreference: setThemePreference,
    toggleTheme,
  } = useTheme();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [tab, setTab] = useState<Tab>(() => (isPrivacyPath() ? "privacy" : "swaps"));
  const [selectedRoutineId, setSelectedRoutineId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [showPublicPrivacy, setShowPublicPrivacy] = useState<boolean>(() => isPrivacyPath());
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [demoTourDismissed, setDemoTourDismissed] = useState(false);
  const [demoTourProgress, setDemoTourProgress] = useState<DemoTourProgress>({
    inspectedSwap: false,
    syncedNote: false,
    adaptedRoutine: false,
  });
  const [toast, setToast] = useState<{ msg: string; tone: "success" | "error" } | null>(null);

  const urlError = new URLSearchParams(window.location.search).get("error");

  const showToast = useCallback((msg: string, tone: "success" | "error" = "success") => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3800);
  }, []);

  const loadState = useCallback(async () => {
    try {
      const boot = await api.getBootstrap();
      setMe({
        authenticated: boot.authenticated,
        oauth_configured: boot.oauth_configured,
        user: boot.user,
      });
      if (boot.authenticated && boot.dashboard) {
        const dash = boot.dashboard;
        setDashboard(dash);
        setSelectedRoutineId((prev) => {
          if (prev && dash.routines.some((r) => r.routine_id === prev)) return prev;
          return dash.routines[0]?.routine_id ?? "";
        });
      } else {
        setDashboard(null);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load BusyGym", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  useEffect(() => {
    const onPopState = () => {
      const onPrivacy = isPrivacyPath();
      setShowPublicPrivacy(onPrivacy);
      setTab((prev) => (onPrivacy ? "privacy" : prev === "privacy" ? "swaps" : prev));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  function navigateTab(next: Tab) {
    setTab(next);
    if (next === "privacy" && !isPrivacyPath()) {
      window.history.pushState(null, "", "/privacy");
    } else if (next !== "privacy" && isPrivacyPath()) {
      window.history.pushState(null, "", "/");
    }
  }

  function openPublicPrivacy() {
    setShowPublicPrivacy(true);
    if (!isPrivacyPath()) {
      window.history.pushState(null, "", "/privacy");
    }
  }

  function closePublicPrivacy() {
    setShowPublicPrivacy(false);
    if (isPrivacyPath()) {
      window.history.pushState(null, "", "/");
    }
  }

  async function handleEnterDemo() {
    setLoadingDemo(true);
    try {
      await api.enterDemo();
      await loadState();
      setTab("swaps");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to launch demo", "error");
    } finally {
      setLoadingDemo(false);
    }
  }

  async function handleSync() {
    setSyncing(true);
    try {
      await api.syncHevy(false);
      await loadState();
      showToast("Synced with Hevy", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Sync failed", "error");
    } finally {
      setSyncing(false);
    }
  }

  async function handleRestoreSnapshot(routineId: string) {
    setRestoringId(routineId);
    try {
      const res = await api.forkRestore(routineId);
      await loadState();
      showToast(`Restored "${res.restored_title}"`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Restore failed", "error");
    } finally {
      setRestoringId(null);
    }
  }

  async function handleCopySnapshotBackup(snap: ActiveSnapshot) {
    const lines = [
      `Original Routine Backup: ${snap.original_title}`,
      ...snap.original_exercises_summary.map((item) => `- ${item}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      showToast("Copied original routine backup", "success");
    } catch {
      showToast("Could not access clipboard", "error");
    }
  }

  async function handleLogout() {
    await fetch("/auth/logout", { method: "POST", credentials: "include" });
    setMe((prev) => (prev ? { ...prev, authenticated: false, user: null } : null));
    setDashboard(null);
    setShowPublicPrivacy(false);
    navigateTab("swaps");
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--hevy-canvas)] text-sm text-[var(--hevy-text-secondary)]">
        <div className="flex items-center gap-2.5">
          <BrandMark className="h-5 w-5 text-[var(--hevy-blue)] animate-pulse" />
          <span>Loading BusyGym...</span>
        </div>
      </div>
    );
  }

  if (!me?.authenticated || !me.user || !dashboard) {
    if (showPublicPrivacy) {
      return (
        <div className="min-h-screen bg-[var(--hevy-canvas)] px-4 pt-[calc(2rem+env(safe-area-inset-top,0px))] pb-[calc(2rem+env(safe-area-inset-bottom,0px))] text-[var(--hevy-text)]">
          <div className="mx-auto max-w-2xl">
            <Privacy onBack={closePublicPrivacy} />
          </div>
        </div>
      );
    }
    return (
      <>
        <Landing
          oauthConfigured={!!me?.oauth_configured}
          errorMsg={urlError}
          loadingDemo={loadingDemo}
          resolvedTheme={resolvedTheme}
          onToggleTheme={toggleTheme}
          onEnterDemo={handleEnterDemo}
          onOpenPrivacy={openPublicPrivacy}
          onOpenHowItWorks={() => setShowHowItWorks(true)}
        />
        {showHowItWorks && <HowItWorksModal onClose={() => setShowHowItWorks(false)} />}
      </>
    );
  }

  const user = me.user;
  const pageTitle =
    tab === "swaps"
      ? "Swap Notes"
      : tab === "forker"
        ? "Adapt Routine"
        : tab === "settings"
          ? "Settings"
          : "Privacy";

  const pageSubtitle =
    tab === "swaps"
      ? "Backup exercises and weights synced to your Hevy Pinned Notes."
      : tab === "forker"
        ? "Swap out unavailable equipment before you start a workout."
        : null;

  const showRightRail = tab === "swaps" || tab === "forker";

  const navItems: Array<{
    id: Tab;
    label: string;
    icon: typeof StickyNote;
    badge?: number;
  }> = [
    {
      id: "swaps",
      label: "Swap Notes",
      icon: StickyNote,
      badge: dashboard.pending_note_changes > 0 ? dashboard.pending_note_changes : undefined,
    },
    { id: "forker", label: "Adapt Routine", icon: Shuffle },
    { id: "settings", label: "Settings", icon: SettingsIcon },
    { id: "privacy", label: "Privacy", icon: ShieldCheck },
  ];

  return (
    <div className="min-h-screen bg-[var(--hevy-canvas)] text-[var(--hevy-text)] md:flex">
      {/* Desktop Hevy Web Left Sidebar */}
      <aside className="hidden md:flex md:w-[236px] shrink-0 flex-col justify-between border-r border-[var(--hevy-border)] bg-[var(--hevy-surface)] sticky top-0 h-screen">
        <div className="p-4 space-y-4">
          {/* Brand Lockup */}
          <button
            type="button"
            onClick={() => navigateTab("swaps")}
            className="flex items-center gap-2 px-1.5 py-1 text-left cursor-pointer"
          >
            <BrandMark className="h-6 w-6 text-[var(--hevy-text)]" />
            <span className="text-[18px] font-extrabold tracking-[0.04em] text-[var(--hevy-text)]">
              BUSYGYM
            </span>
          </button>

          {/* Search Pill (Hevy Web Sidebar Search) */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--hevy-text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (tab !== "swaps") navigateTab("swaps");
              }}
              placeholder="Search exercises"
              className="w-full rounded-xl bg-[var(--hevy-subtle)] py-2 pl-9 pr-8 text-[13px] text-[var(--hevy-text)] placeholder:text-[var(--hevy-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--hevy-blue)]/30"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--hevy-text-muted)] hover:text-[var(--hevy-text)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Primary Navigation */}
          <nav className="space-y-1 pt-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTab(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-[14px] transition cursor-pointer ${
                    active
                      ? "bg-[var(--hevy-blue-soft)] font-semibold text-[var(--hevy-blue)]"
                      : "font-medium text-[var(--hevy-text)] hover:bg-[var(--hevy-subtle)]"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon
                      className={`h-[18px] w-[18px] stroke-[1.85] ${
                        active ? "text-[var(--hevy-blue)]" : "text-[var(--hevy-text-secondary)]"
                      }`}
                    />
                    {item.label}
                  </span>
                  {item.badge !== undefined && (
                    <span className="rounded-full bg-[var(--hevy-blue)] px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Utility Strip & Profile Footer */}
        <div>
          <div className="px-4 pb-3">
            {user.is_demo && me.oauth_configured ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-inset)] px-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[12px] font-extrabold tracking-wide text-[var(--hevy-text)]">
                      HEVY
                    </span>
                    <span className="rounded bg-[var(--hevy-blue-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--hevy-blue)]">
                      DEMO
                    </span>
                  </div>
                </div>
                <a
                  href="/auth/login"
                  className="shrink-0 rounded-lg bg-[var(--hevy-blue)] px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[var(--hevy-blue-hover)]"
                >
                  Connect
                </a>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-inset)] px-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[12px] font-extrabold tracking-wide text-[var(--hevy-text)]">
                      HEVY
                    </span>
                    <span className="rounded bg-[var(--hevy-blue-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--hevy-blue)]">
                      {user.is_demo ? "DEMO" : "API"}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSync}
                  disabled={syncing}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--hevy-blue)] px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[var(--hevy-blue-hover)] cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} />
                  {syncing ? "Syncing" : "Sync"}
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[var(--hevy-border)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <UserAvatar username={user.username} profilePic={user.profile_pic} size="sm" />
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold text-[var(--hevy-text)]">
                  {user.username}
                </div>
                <div className="text-[11px] text-[var(--hevy-text-secondary)]">
                  {user.weight_unit.toUpperCase()}
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <ThemeToggleButton resolved={resolvedTheme} onToggle={toggleTheme} />
              <button
                type="button"
                onClick={handleLogout}
                title={`Sign out (${user.username})`}
                aria-label="Sign out"
                className="inline-flex items-center justify-center rounded-full p-2 text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
              >
                <LogOut className="h-[17px] w-[17px]" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="min-w-0 flex-1">
        {/* Mobile Hevy iOS Top Header */}
        <header className="sticky top-0 z-30 pt-safe bg-[var(--hevy-canvas)]/90 backdrop-blur-xl md:hidden">
          <div className="flex items-center justify-between px-4 pb-2.5 pt-4">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-[22px] font-bold tracking-tight text-[var(--hevy-text)]">
                {pageTitle}
              </h1>
              {user.is_demo && (
                <span className="rounded-full bg-[var(--hevy-blue-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--hevy-blue)]">
                  Demo
                </span>
              )}
            </div>

            {/* Grouped Pill Toolbar (Hevy iOS top-right style) */}
            <div className="inline-flex items-center gap-0.5 rounded-full border border-[var(--hevy-border)] bg-[var(--hevy-surface)] p-1">
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing}
                title="Sync from Hevy"
                aria-label="Sync from Hevy"
                className="inline-flex items-center justify-center rounded-full p-2 text-[var(--hevy-text)] transition hover:bg-[var(--hevy-subtle)] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-[17px] w-[17px] ${syncing ? "animate-spin text-[var(--hevy-blue)]" : ""}`}
                />
              </button>
              <ThemeToggleButton
                resolved={resolvedTheme}
                onToggle={toggleTheme}
                className="text-[var(--hevy-text)]"
              />
              <button
                type="button"
                onClick={handleLogout}
                title={`Sign out (${user.username})`}
                aria-label="Sign out"
                className="inline-flex items-center justify-center rounded-full p-2 text-[var(--hevy-text)] transition hover:bg-[var(--hevy-subtle)] cursor-pointer"
              >
                <LogOut className="h-[17px] w-[17px]" />
              </button>
            </div>
          </div>
        </header>

        {/* Centered Feed + Optional Desktop Right Rail */}
        <div className="mx-auto flex max-w-[1060px] items-start gap-7 px-4 py-3 sm:px-6 md:py-7">
          <main className="min-w-0 flex-1">
            {/* Desktop Page Heading (Matches Hevy Web "Home") */}
            <div className="mb-5 hidden items-start justify-between gap-4 md:flex">
              <div>
                <h1 className="text-[22px] font-bold tracking-tight text-[var(--hevy-text)]">
                  {pageTitle}
                </h1>
                {pageSubtitle && (
                  <p className="mt-1 text-[13px] text-[var(--hevy-text-secondary)]">
                    {pageSubtitle}
                  </p>
                )}
              </div>
              {tab === "swaps" && searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="shrink-0 pt-1 text-[12px] font-medium text-[var(--hevy-blue)] hover:underline cursor-pointer"
                >
                  Clear filter &ldquo;{searchQuery}&rdquo;
                </button>
              )}
            </div>

            {pageSubtitle && (
              <p className="mb-3.5 text-[13px] leading-snug text-[var(--hevy-text-secondary)] md:hidden">
                {pageSubtitle}
              </p>
            )}

            {/* Guided Demo / Judge Quickstart Strip */}
            {user.is_demo && !demoTourDismissed && (tab === "swaps" || tab === "forker") && (
              <DemoQuickstartBanner
                oauthConfigured={!!me.oauth_configured}
                progress={demoTourProgress}
                onGoSwaps={() => navigateTab("swaps")}
                onGoAdapt={() => navigateTab("forker")}
                onDismiss={() => setDemoTourDismissed(true)}
              />
            )}

            {/* Active Temporary Swap Restore Banner */}
            {dashboard.active_snapshots.length > 0 && (
              <div className="mb-4 space-y-2.5">
                {dashboard.active_snapshots.map((snap) => (
                  <div
                    key={snap.routine_id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--hevy-blue-soft-border)] bg-[var(--hevy-blue-soft)] px-4 py-3.5"
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[var(--hevy-text)]">
                        Temporary swap active: {snap.original_title}
                      </div>
                      <div className="mt-0.5 text-[12px] text-[var(--hevy-text-secondary)]">
                        Start your workout in Hevy with the swapped exercises, then restore the
                        original when you&apos;re done.
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {snap.original_exercises_summary.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleCopySnapshotBackup(snap)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-surface)] px-3 py-2 text-[12px] font-semibold text-[var(--hevy-text)] transition hover:bg-[var(--hevy-subtle)] cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Copy Backup
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRestoreSnapshot(snap.routine_id)}
                        disabled={restoringId === snap.routine_id}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--hevy-blue)] px-3.5 py-2 text-[12px] font-semibold text-white transition hover:bg-[var(--hevy-blue-hover)] cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {restoringId === snap.routine_id ? "Restoring..." : "Restore Original"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tab === "swaps" && (
              <Dashboard
                data={dashboard}
                weightUnit={user.weight_unit}
                gymProfile={user.gym_profile}
                resolvedTheme={resolvedTheme}
                isDemo={user.is_demo}
                selectedRoutineId={selectedRoutineId}
                onSelectRoutine={setSelectedRoutineId}
                searchQuery={searchQuery}
                onRefresh={loadState}
                onOpenHowItWorks={() => setShowHowItWorks(true)}
                onInspectSwap={() =>
                  setDemoTourProgress((prev) =>
                    prev.inspectedSwap ? prev : { ...prev, inspectedSwap: true },
                  )
                }
                onNoteSynced={() =>
                  setDemoTourProgress((prev) =>
                    prev.syncedNote ? prev : { ...prev, syncedNote: true },
                  )
                }
                onToast={showToast}
              />
            )}
            {tab === "forker" && (
              <RoutineForker
                data={dashboard}
                weightUnit={user.weight_unit}
                isDemo={user.is_demo}
                selectedRoutineId={selectedRoutineId}
                onSelectRoutine={setSelectedRoutineId}
                onRefresh={loadState}
                onRoutineAdapted={() =>
                  setDemoTourProgress((prev) =>
                    prev.adaptedRoutine ? prev : { ...prev, adaptedRoutine: true },
                  )
                }
                onToast={showToast}
              />
            )}
            {tab === "settings" && (
              <Settings
                user={user}
                allEquipment={dashboard.all_equipment}
                webhookStatus={dashboard.webhook_status}
                themePreference={themePreference}
                onThemeChange={setThemePreference}
                onRefresh={loadState}
                onLoggedOut={loadState}
                onOpenPrivacy={() => navigateTab("privacy")}
                onOpenHowItWorks={() => setShowHowItWorks(true)}
                onToast={showToast}
              />
            )}
            {tab === "privacy" && <Privacy onBack={() => navigateTab("settings")} />}
          </main>

          {showHowItWorks && <HowItWorksModal onClose={() => setShowHowItWorks(false)} />}

          {/* Desktop Right Rail (Mirrors Hevy Web Profile & Suggested Rail) */}
          {showRightRail && (
            <aside className="hidden w-[292px] shrink-0 space-y-4 xl:block sticky top-7">
              {/* Profile & Stats Card */}
              <div className="hevy-card rounded-2xl p-5">
                <div className="flex flex-col items-center text-center">
                  <UserAvatar username={user.username} profilePic={user.profile_pic} size="lg" />
                  <div className="mt-3 text-[15px] font-bold text-[var(--hevy-text)]">
                    {user.username}
                  </div>
                  <div className="text-[12px] text-[var(--hevy-text-secondary)]">
                    {user.is_demo ? "Demo Account" : "Hevy Connected"} · {user.weight_unit}
                  </div>
                </div>

                {/* 3-Column Hevy Stat Row */}
                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div>
                    <div className="text-[11px] text-[var(--hevy-text-secondary)]">Routines</div>
                    <div className="mt-0.5 text-[15px] font-semibold text-[var(--hevy-text)] tabular-nums">
                      {dashboard.stats.routine_count}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--hevy-text-secondary)]">Exercises</div>
                    <div className="mt-0.5 text-[15px] font-semibold text-[var(--hevy-text)] tabular-nums">
                      {dashboard.stats.tracked_exercises}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--hevy-text-secondary)]">Pending</div>
                    <div className="mt-0.5 text-[15px] font-semibold text-[var(--hevy-text)] tabular-nums">
                      {dashboard.pending_note_changes}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSync}
                  disabled={syncing}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--hevy-subtle)] py-2.5 text-[13px] font-semibold text-[var(--hevy-text)] transition hover:bg-[var(--hevy-hover)] cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                  {syncing ? "Syncing Hevy..." : "Sync from Hevy"}
                </button>

                <div className="mt-5 border-t border-[var(--hevy-divider)] pt-4">
                  <div className="text-[14px] font-bold text-[var(--hevy-text)]">
                    Latest Activity
                  </div>
                  <div className="mt-2 text-[13px] font-medium text-[var(--hevy-text)]">
                    {dashboard.pending_note_changes > 0
                      ? `${dashboard.pending_note_changes} note update${dashboard.pending_note_changes === 1 ? "" : "s"} ready`
                      : "All pinned notes up to date"}
                  </div>
                  <div className="mt-0.5 text-[12px] text-[var(--hevy-text-secondary)]">
                    {formatRelativeSync(user.last_synced_at)}
                  </div>

                  <div className="mt-3.5 rounded-xl bg-[var(--hevy-inset)] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--hevy-text)]">
                        <Activity className="h-3.5 w-3.5 text-[var(--hevy-blue)]" />
                        Webhook Auto-Sync
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                          dashboard.webhook_status.enabled
                            ? "text-[var(--hevy-success-text)]"
                            : "text-[var(--hevy-text-secondary)]"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            dashboard.webhook_status.enabled
                              ? "bg-emerald-500"
                              : "bg-[var(--hevy-text-muted)]"
                          }`}
                        />
                        {dashboard.webhook_status.enabled ? "Active" : "Paused"}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-[var(--hevy-text-secondary)]">
                      {dashboard.webhook_status.last_event
                        ? dashboard.webhook_status.last_event.detail
                        : dashboard.webhook_status.enabled
                          ? "Listening for signed Hevy workout webhooks."
                          : "Enable in Settings for automatic post-workout refreshes."}
                    </p>
                  </div>
                </div>
              </div>

              {/* Routines Quick Switcher Card (Mirrors Hevy Web Suggested Athletes) */}
              {dashboard.routines.length > 0 && (
                <div className="hevy-card rounded-2xl p-5">
                  <div className="text-[14px] font-bold text-[var(--hevy-text)]">Your Routines</div>
                  <div className="mt-3.5 space-y-3">
                    {dashboard.routines.map((r) => {
                      const active = selectedRoutineId === r.routine_id;
                      const isSwapped = dashboard.active_snapshots.some(
                        (s) => s.routine_id === r.routine_id,
                      );
                      return (
                        <div
                          key={r.routine_id}
                          className="flex items-center justify-between gap-2.5"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
                                active
                                  ? "border-[var(--hevy-blue-soft-border)] bg-[var(--hevy-blue-soft)] text-[var(--hevy-blue)]"
                                  : "border-[var(--hevy-border)] bg-[var(--hevy-subtle)] text-[var(--hevy-text-secondary)]"
                              }`}
                            >
                              {isSwapped ? (
                                <ClipboardList className="h-4 w-4" />
                              ) : (
                                <Dumbbell className="h-4 w-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-semibold text-[var(--hevy-text)]">
                                {r.title}
                              </div>
                              <div className="text-[11px] text-[var(--hevy-text-secondary)]">
                                {r.exercises.length} exercise{r.exercises.length === 1 ? "" : "s"}
                                {isSwapped ? " · Swapped" : ""}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedRoutineId(r.routine_id)}
                            className={`shrink-0 text-[13px] font-semibold transition cursor-pointer ${
                              active
                                ? "text-[var(--hevy-text-secondary)]"
                                : "text-[var(--hevy-blue)] hover:underline"
                            }`}
                          >
                            {active ? "Active" : "View"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </aside>
          )}
        </div>
      </div>

      {/* Mobile Floating Glassmorphic Pill Bottom Tab Bar (Hevy iOS App Look) */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-nav-safe left-1/2 z-40 w-[min(320px,calc(100vw-32px))] -translate-x-1/2 md:hidden"
      >
        <div className="hevy-glass-nav grid grid-cols-3 rounded-full p-1.5">
          <button
            type="button"
            onClick={() => navigateTab("swaps")}
            className={`relative flex flex-col items-center justify-center gap-0.5 rounded-full py-2 text-[10px] font-semibold transition cursor-pointer ${
              tab === "swaps"
                ? "bg-[var(--hevy-glass-active)] text-[var(--hevy-blue)]"
                : "text-[var(--hevy-text-secondary)]"
            }`}
          >
            <div className="relative">
              <StickyNote className="h-[19px] w-[19px] stroke-[1.9]" />
              {dashboard.pending_note_changes > 0 && (
                <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--hevy-blue)] px-1 text-[9px] font-bold text-white tabular-nums">
                  {dashboard.pending_note_changes}
                </span>
              )}
            </div>
            <span>Notes</span>
          </button>

          <button
            type="button"
            onClick={() => navigateTab("forker")}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-full py-2 text-[10px] font-semibold transition cursor-pointer ${
              tab === "forker"
                ? "bg-[var(--hevy-glass-active)] text-[var(--hevy-blue)]"
                : "text-[var(--hevy-text-secondary)]"
            }`}
          >
            <Shuffle className="h-[19px] w-[19px] stroke-[1.9]" />
            <span>Adapt</span>
          </button>

          <button
            type="button"
            onClick={() => navigateTab("settings")}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-full py-2 text-[10px] font-semibold transition cursor-pointer ${
              tab === "settings" || tab === "privacy"
                ? "bg-[var(--hevy-glass-active)] text-[var(--hevy-blue)]"
                : "text-[var(--hevy-text-secondary)]"
            }`}
          >
            <SettingsIcon className="h-[19px] w-[19px] stroke-[1.9]" />
            <span>Settings</span>
          </button>
        </div>
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed left-4 right-4 top-toast-safe z-50 mx-auto max-w-sm rounded-2xl border px-4 py-3 text-center text-[13px] font-medium shadow-xl sm:left-auto sm:right-5 sm:text-left ${
            toast.tone === "error"
              ? "border-[var(--hevy-danger-border)] bg-[var(--hevy-danger-bg)] text-[var(--hevy-danger-text)]"
              : "border-[var(--hevy-border)] bg-[var(--hevy-surface)] text-[var(--hevy-text)]"
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default App;

import {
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
import { useCallback, useEffect, useRef, useState } from "react";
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
  const pendingLoginSyncRef = useRef<"full" | "incremental" | null>(
    (() => {
      const param = new URLSearchParams(window.location.search).get("sync");
      return param === "full" || param === "incremental" ? param : null;
    })(),
  );
  const autoSyncStartedRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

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
    const params = new URLSearchParams(window.location.search);
    if (params.has("sync")) {
      params.delete("sync");
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}`;
      window.history.replaceState(null, "", nextUrl);
    }
    loadState();
  }, [loadState]);

  useEffect(() => {
    const currentUser = me?.authenticated ? me.user : null;
    if (!currentUser || currentUser.is_demo || autoSyncStartedRef.current) return;

    const needsInitialSync = !currentUser.last_synced_at;
    const loginSyncMode = pendingLoginSyncRef.current;
    if (!needsInitialSync && !loginSyncMode) return;

    autoSyncStartedRef.current = true;
    pendingLoginSyncRef.current = null;
    const runFull = needsInitialSync || loginSyncMode === "full";

    setSyncing(true);
    api
      .syncHevy(runFull)
      .then(() => loadState())
      .then(() => {
        if (mountedRef.current && needsInitialSync) {
          showToast("Synced with Hevy", "success");
        }
      })
      .catch((err) => {
        if (mountedRef.current) {
          showToast(err instanceof Error ? err.message : "Sync failed", "error");
        }
      })
      .finally(() => {
        if (mountedRef.current) {
          setSyncing(false);
        }
      });
  }, [me, loadState, showToast]);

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
    autoSyncStartedRef.current = false;
    pendingLoginSyncRef.current = null;
    setMe((prev) => (prev ? { ...prev, authenticated: false, user: null } : null));
    setDashboard(null);
    setShowPublicPrivacy(false);
    navigateTab("swaps");
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--hevy-canvas)] text-sm text-[var(--hevy-text-secondary)]">
        <div className="flex items-center gap-2.5">
          <BrandMark className="h-5 w-5 text-[var(--hevy-text-secondary)] animate-pulse" />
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
    tab === "forker"
      ? "Swap out unavailable equipment before you start a workout."
      : tab === "settings"
        ? "Gym equipment, weight increments, and sync preferences."
        : null;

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
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-[232px] shrink-0 flex-col justify-between border-r border-[var(--hevy-border)] bg-[var(--hevy-surface)] sticky top-0 h-screen">
        <div className="p-4 space-y-4">
          <button
            type="button"
            onClick={() => navigateTab("swaps")}
            className="flex items-center gap-2 px-1.5 py-1 text-left cursor-pointer"
          >
            <BrandMark className="h-[22px] w-[22px] text-[var(--hevy-text)]" />
            <span className="text-[16px] font-extrabold tracking-[0.05em] text-[var(--hevy-text)]">
              BUSYGYM
            </span>
          </button>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--hevy-text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (tab !== "swaps") navigateTab("swaps");
              }}
              placeholder="Filter routine..."
              className="w-full rounded-xl bg-[var(--hevy-subtle)] py-2 pl-8.5 pr-8 text-[13px] text-[var(--hevy-text)] placeholder:text-[var(--hevy-text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--hevy-blue)]/30"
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

          <nav className="space-y-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTab(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13.5px] transition cursor-pointer ${
                    active
                      ? "bg-[var(--hevy-blue-soft)] font-semibold text-[var(--hevy-blue-text)]"
                      : "font-medium text-[var(--hevy-text-secondary)] hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-[17px] w-[17px] stroke-[1.85] ${
                        active ? "text-[var(--hevy-blue-text)]" : "text-[var(--hevy-text-muted)]"
                      }`}
                    />
                    {item.label}
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`text-[12px] font-semibold tabular-nums ${
                        active ? "text-[var(--hevy-blue-text)]" : "text-[var(--hevy-text-muted)]"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Account & Sync Footer */}
        <div className="border-t border-[var(--hevy-border)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="truncate text-[var(--hevy-text-secondary)]">
              {user.is_demo ? "Demo sandbox" : formatRelativeSync(user.last_synced_at)}
            </span>
            {user.is_demo && me.oauth_configured ? (
              <a
                href="/auth/login"
                className="shrink-0 font-semibold text-[var(--hevy-blue-text)] hover:underline"
              >
                Connect Hevy
              </a>
            ) : (
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing}
                className="inline-flex shrink-0 items-center gap-1 font-medium text-[var(--hevy-text-secondary)] transition hover:text-[var(--hevy-text)] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} />
                {syncing ? "Syncing" : "Refresh"}
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <UserAvatar username={user.username} profilePic={user.profile_pic} size="sm" />
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold text-[var(--hevy-text)]">
                  {user.username}
                </div>
                <div className="text-[11px] text-[var(--hevy-text-muted)]">
                  {dashboard.stats.routine_count} routines · {user.weight_unit.toUpperCase()}
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center">
              <ThemeToggleButton resolved={resolvedTheme} onToggle={toggleTheme} />
              <button
                type="button"
                onClick={handleLogout}
                title={`Sign out (${user.username})`}
                aria-label="Sign out"
                className="inline-flex items-center justify-center rounded-lg p-2 text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
              >
                <LogOut className="h-[16px] w-[16px]" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="min-w-0 flex-1">
        {/* Mobile Top Header */}
        <header className="sticky top-0 z-30 border-b border-[var(--hevy-border)] bg-[var(--hevy-canvas)]/92 pt-safe backdrop-blur-xl md:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <div className="flex min-w-0 items-baseline gap-2">
              <h1 className="truncate text-[20px] font-bold tracking-tight text-[var(--hevy-text)]">
                {pageTitle}
              </h1>
              {user.is_demo && (
                <span className="text-[12px] font-medium text-[var(--hevy-text-muted)]">Demo</span>
              )}
            </div>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing}
                title="Sync from Hevy"
                aria-label="Sync from Hevy"
                className="inline-flex items-center justify-center rounded-lg p-2 text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-[17px] w-[17px] ${syncing ? "animate-spin text-[var(--hevy-blue-text)]" : ""}`}
                />
              </button>
              <ThemeToggleButton resolved={resolvedTheme} onToggle={toggleTheme} />
              <button
                type="button"
                onClick={handleLogout}
                title={`Sign out (${user.username})`}
                aria-label="Sign out"
                className="inline-flex items-center justify-center rounded-lg p-2 text-[var(--hevy-text-secondary)] transition hover:bg-[var(--hevy-subtle)] hover:text-[var(--hevy-text)] cursor-pointer"
              >
                <LogOut className="h-[17px] w-[17px]" />
              </button>
            </div>
          </div>
        </header>

        {/* Centered Single-Column Workspace */}
        <div className="mx-auto max-w-[820px] px-4 py-4 sm:px-6 md:py-8">
          <main className="min-w-0">
            {/* Desktop Page Heading for non-Dashboard tabs (Dashboard renders its own unified action header) */}
            {tab !== "swaps" && (
              <div className="mb-6 hidden md:block">
                <h1 className="text-[24px] font-bold tracking-tight text-[var(--hevy-text)]">
                  {pageTitle}
                </h1>
                {pageSubtitle && (
                  <p className="mt-1 text-[13.5px] text-[var(--hevy-text-secondary)]">
                    {pageSubtitle}
                  </p>
                )}
              </div>
            )}

            {tab !== "swaps" && pageSubtitle && (
              <p className="mb-4 text-[13px] leading-snug text-[var(--hevy-text-secondary)] md:hidden">
                {pageSubtitle}
              </p>
            )}

            {/* Guided Demo Walkthrough */}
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
              <div className="mb-5 space-y-2.5">
                {dashboard.active_snapshots.map((snap) => (
                  <div
                    key={snap.routine_id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--hevy-blue-soft-border)] bg-[var(--hevy-blue-soft)] px-4 py-3.5"
                  >
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-[var(--hevy-text)]">
                        Temporary swap active: {snap.original_title}
                      </div>
                      <div className="mt-0.5 text-[12px] text-[var(--hevy-text-secondary)]">
                        Finish your workout in Hevy, then restore your original routine.
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {snap.original_exercises_summary.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleCopySnapshotBackup(snap)}
                          className="rounded-xl border border-[var(--hevy-border)] bg-[var(--hevy-surface)] px-3 py-1.5 text-[12px] font-semibold text-[var(--hevy-text)] transition hover:bg-[var(--hevy-subtle)] cursor-pointer"
                        >
                          Copy Backup
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRestoreSnapshot(snap.routine_id)}
                        disabled={restoringId === snap.routine_id}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--hevy-blue)] px-3.5 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[var(--hevy-blue-hover)] cursor-pointer disabled:opacity-50"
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
                initialSyncing={syncing && !user.last_synced_at}
                needsInitialSync={!user.is_demo && !user.last_synced_at}
                selectedRoutineId={selectedRoutineId}
                onSelectRoutine={setSelectedRoutineId}
                searchQuery={searchQuery}
                onClearSearch={() => setSearchQuery("")}
                onRefresh={loadState}
                onSync={handleSync}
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
        </div>
      </div>

      {/* Grounded Edge-to-Edge Mobile Bottom Tab Bar */}
      <nav
        aria-label="Primary navigation"
        className="hevy-bottom-bar fixed inset-x-0 bottom-0 z-40 pb-safe md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-3">
          <button
            type="button"
            onClick={() => navigateTab("swaps")}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium transition cursor-pointer ${
              tab === "swaps"
                ? "text-[var(--hevy-blue-text)] font-semibold"
                : "text-[var(--hevy-text-secondary)]"
            }`}
          >
            <div className="relative">
              <StickyNote className="h-[19px] w-[19px] stroke-[1.85]" />
              {dashboard.pending_note_changes > 0 && (
                <span className="absolute -right-2.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--hevy-blue)] px-1 text-[9px] font-bold text-white tabular-nums">
                  {dashboard.pending_note_changes}
                </span>
              )}
            </div>
            <span>Notes</span>
          </button>

          <button
            type="button"
            onClick={() => navigateTab("forker")}
            className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium transition cursor-pointer ${
              tab === "forker"
                ? "text-[var(--hevy-blue-text)] font-semibold"
                : "text-[var(--hevy-text-secondary)]"
            }`}
          >
            <Shuffle className="h-[19px] w-[19px] stroke-[1.85]" />
            <span>Adapt</span>
          </button>

          <button
            type="button"
            onClick={() => navigateTab("settings")}
            className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium transition cursor-pointer ${
              tab === "settings" || tab === "privacy"
                ? "text-[var(--hevy-blue-text)] font-semibold"
                : "text-[var(--hevy-text-secondary)]"
            }`}
          >
            <SettingsIcon className="h-[19px] w-[19px] stroke-[1.85]" />
            <span>Settings</span>
          </button>
        </div>
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed left-4 right-4 top-toast-safe z-50 mx-auto max-w-sm rounded-xl border px-4 py-3 text-center text-[13px] font-medium shadow-xl sm:left-auto sm:right-5 sm:text-left ${
            toast.tone === "error"
              ? "border-[var(--hevy-danger-border)] bg-[var(--hevy-danger-bg)] text-[var(--hevy-danger-text)]"
              : "border-[var(--hevy-border-strong)] bg-[var(--hevy-surface)] text-[var(--hevy-text)]"
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default App;

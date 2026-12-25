import { useCallback, useEffect, useState } from "react";
import {
  Dumbbell,
  GitFork,
  LogOut,
  RefreshCw,
  RotateCcw,
  Settings as SettingsIcon,
  StickyNote,
} from "lucide-react";
import { DashboardResponse, MeResponse, api } from "./api/client";
import { Dashboard } from "./pages/Dashboard";
import { Landing } from "./pages/Landing";
import { Privacy } from "./pages/Privacy";
import { RoutineForker } from "./pages/RoutineForker";
import { Settings } from "./pages/Settings";

type Tab = "swaps" | "forker" | "settings" | "privacy";

export function App() {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [tab, setTab] = useState<Tab>("swaps");
  const [showPublicPrivacy, setShowPublicPrivacy] = useState(false);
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
      const meRes = await api.getMe();
      setMe(meRes);
      if (meRes.authenticated) {
        const dash = await api.getDashboard();
        setDashboard(dash);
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

  async function handleLogout() {
    await fetch("/auth/logout", { method: "POST", credentials: "include" });
    setMe((prev) => (prev ? { ...prev, authenticated: false, user: null } : null));
    setDashboard(null);
    setTab("swaps");
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0A0A0A] text-sm text-zinc-400">
        Loading BusyGym...
      </div>
    );
  }

  if (!me?.authenticated || !me.user || !dashboard) {
    if (showPublicPrivacy) {
      return (
        <div className="min-h-screen bg-[#0A0A0A] px-4 py-6 text-white">
          <Privacy onBack={() => setShowPublicPrivacy(false)} />
        </div>
      );
    }
    return (
      <Landing
        oauthConfigured={!!me?.oauth_configured}
        errorMsg={urlError}
        loadingDemo={loadingDemo}
        onEnterDemo={handleEnterDemo}
        onOpenPrivacy={() => setShowPublicPrivacy(true)}
      />
    );
  }

  const user = me.user;

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white">
      {/* Compact Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-[#222226] bg-[#0A0A0A]/90 backdrop-blur-md">
        <div className="mx-auto flex h-13 max-w-4xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1780EA] text-white">
              <Dumbbell className="h-4 w-4 stroke-[2.25]" />
            </div>
            <span className="text-sm font-bold tracking-tight">BusyGym</span>
            {user.is_demo && (
              <span className="rounded-md bg-[#1780EA]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#58A9FF]">
                Demo
              </span>
            )}
          </div>

          {/* Desktop Navigation Tabs */}
          <nav className="hidden items-center gap-1 rounded-xl bg-[#161618] p-1 text-xs font-semibold md:flex">
            <button
              onClick={() => setTab("swaps")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                tab === "swaps" ? "bg-[#1780EA] text-white" : "text-zinc-400 hover:text-white"
              }`}
            >
              <StickyNote className="h-3.5 w-3.5" />
              Swaps
              {dashboard.pending_note_changes > 0 && (
                <span
                  className={`rounded-full px-1.5 text-[10px] font-bold ${
                    tab === "swaps" ? "bg-white text-[#1780EA]" : "bg-[#1780EA] text-white"
                  }`}
                >
                  {dashboard.pending_note_changes}
                </span>
              )}
            </button>
            <button
              onClick={() => setTab("forker")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                tab === "forker" ? "bg-[#1780EA] text-white" : "text-zinc-400 hover:text-white"
              }`}
            >
              <GitFork className="h-3.5 w-3.5" />
              Forker
            </button>
            <button
              onClick={() => setTab("settings")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                tab === "settings" || tab === "privacy"
                  ? "bg-[#1780EA] text-white"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <SettingsIcon className="h-3.5 w-3.5" />
              Settings
            </button>
          </nav>

          {/* Compact Right Actions */}
          <div className="flex items-center gap-1.5">
            {user.is_demo && me.oauth_configured && (
              <a
                href="/auth/login"
                className="rounded-lg bg-[#1780EA] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#2B8FF5]"
              >
                Connect
              </a>
            )}
            <button
              onClick={handleSync}
              disabled={syncing}
              title="Sync from Hevy"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A2A2E] bg-[#161618] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-[#1E1E22] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">{syncing ? "Syncing" : "Sync"}</span>
            </button>
            <button
              onClick={handleLogout}
              title={`Sign out (${user.username})`}
              className="rounded-lg border border-[#2A2A2E] bg-[#161618] p-1.5 text-zinc-400 transition hover:text-white cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-4 sm:px-6 sm:py-6">
        {dashboard.active_snapshots.length > 0 && (
          <div className="mb-4 space-y-2">
            {dashboard.active_snapshots.map((snap) => (
              <div
                key={snap.routine_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#1780EA]/40 bg-[#1780EA]/12 px-4 py-3"
              >
                <div className="min-w-0 text-xs">
                  <div className="font-semibold text-white">
                    Temporary swap active: {snap.original_title}
                  </div>
                  <div className="text-sky-200/80">
                    Open Hevy to train with backups pre-filled, then tap Restore when done.
                  </div>
                </div>
                <button
                  onClick={() => handleRestoreSnapshot(snap.routine_id)}
                  disabled={restoringId === snap.routine_id}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1780EA] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#2B8FF5] cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {restoringId === snap.routine_id ? "Restoring..." : "Restore Original"}
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === "swaps" && (
          <Dashboard
            data={dashboard}
            weightUnit={user.weight_unit}
            isDemo={user.is_demo}
            onRefresh={loadState}
            onToast={showToast}
          />
        )}
        {tab === "forker" && (
          <RoutineForker
            data={dashboard}
            isDemo={user.is_demo}
            onRefresh={loadState}
            onToast={showToast}
          />
        )}
        {tab === "settings" && (
          <Settings
            user={user}
            allEquipment={dashboard.all_equipment}
            onRefresh={loadState}
            onLoggedOut={loadState}
            onOpenPrivacy={() => setTab("privacy")}
            onToast={showToast}
          />
        )}
        {tab === "privacy" && <Privacy onBack={() => setTab("settings")} />}
      </main>

      {/* Mobile Hevy-Style Bottom Tab Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[#222226] bg-[#0E0E10]/95 backdrop-blur-md md:hidden">
        <div className="grid h-16 grid-cols-3">
          <button
            onClick={() => setTab("swaps")}
            className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
              tab === "swaps" ? "text-[#3B97F2]" : "text-zinc-500"
            }`}
          >
            <div className="relative">
              <StickyNote className="h-5 w-5" />
              {dashboard.pending_note_changes > 0 && (
                <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#1780EA] px-1 text-[9px] font-bold text-white">
                  {dashboard.pending_note_changes}
                </span>
              )}
            </div>
            Swaps
          </button>

          <button
            onClick={() => setTab("forker")}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
              tab === "forker" ? "text-[#3B97F2]" : "text-zinc-500"
            }`}
          >
            <GitFork className="h-5 w-5" />
            Forker
          </button>

          <button
            onClick={() => setTab("settings")}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
              tab === "settings" || tab === "privacy" ? "text-[#3B97F2]" : "text-zinc-500"
            }`}
          >
            <SettingsIcon className="h-5 w-5" />
            Settings
          </button>
        </div>
      </nav>

      {toast && (
        <div
          className={`fixed left-4 right-4 top-16 z-50 mx-auto max-w-sm rounded-xl border px-4 py-2.5 text-center text-xs font-medium shadow-2xl sm:left-auto sm:right-5 sm:top-auto sm:bottom-5 sm:text-left ${
            toast.tone === "error"
              ? "border-rose-500/40 bg-[#1A1214] text-rose-200"
              : "border-[#1780EA]/40 bg-[#161618] text-white"
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default App;

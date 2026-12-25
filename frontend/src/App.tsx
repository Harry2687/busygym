import { useCallback, useEffect, useState } from "react";
import {
  Dumbbell,
  GitFork,
  LogOut,
  RefreshCw,
  Settings as SettingsIcon,
  ShieldCheck,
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
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [tab, setTab] = useState<Tab>("swaps");
  const [showPublicPrivacy, setShowPublicPrivacy] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: "success" | "error" } | null>(null);

  const urlError = new URLSearchParams(window.location.search).get("error");

  const showToast = useCallback((msg: string, tone: "success" | "error" = "success") => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4200);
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
      showToast("Synced latest data from Hevy", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Sync failed", "error");
    } finally {
      setSyncing(false);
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
      <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-sm text-zinc-400">
        Loading BusyGym...
      </div>
    );
  }

  if (!me?.authenticated || !me.user || !dashboard) {
    if (showPublicPrivacy) {
      return (
        <div className="min-h-screen bg-zinc-950 px-5 py-8 text-zinc-100">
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
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400 text-zinc-950">
              <Dumbbell className="h-4 w-4 stroke-[2.25]" />
            </div>
            <span className="text-base font-bold tracking-tight">BusyGym</span>
            {user.is_demo && (
              <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                Demo Mode
              </span>
            )}
          </div>

          <nav className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-900/80 p-1 text-xs font-medium">
            <button
              onClick={() => setTab("swaps")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                tab === "swaps" ? "bg-zinc-100 text-zinc-950" : "text-zinc-400 hover:text-white"
              }`}
            >
              <StickyNote className="h-3.5 w-3.5" />
              Swap Sheet
              {dashboard.pending_note_changes > 0 && (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.2 text-[10px] font-bold text-zinc-950">
                  {dashboard.pending_note_changes}
                </span>
              )}
            </button>
            <button
              onClick={() => setTab("forker")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                tab === "forker" ? "bg-zinc-100 text-zinc-950" : "text-zinc-400 hover:text-white"
              }`}
            >
              <GitFork className="h-3.5 w-3.5" />
              Outage Forker
            </button>
            <button
              onClick={() => setTab("settings")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                tab === "settings" ? "bg-zinc-100 text-zinc-950" : "text-zinc-400 hover:text-white"
              }`}
            >
              <SettingsIcon className="h-3.5 w-3.5" />
              Settings
            </button>
            <button
              onClick={() => setTab("privacy")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                tab === "privacy" ? "bg-zinc-100 text-zinc-950" : "text-zinc-400 hover:text-white"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Privacy
            </button>
          </nav>

          <div className="flex items-center gap-2">
            {user.is_demo && me.oauth_configured && (
              <a
                href="/auth/login"
                className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-300"
              >
                Connect Real Hevy
              </a>
            )}
            <button
              onClick={handleSync}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing..." : "Sync"}
            </button>
            <button
              onClick={handleLogout}
              title={`Sign out (${user.username})`}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-400 transition hover:text-white cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{user.username}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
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
            onToast={showToast}
          />
        )}
        {tab === "privacy" && <Privacy />}
      </main>

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border px-4 py-3 text-sm shadow-2xl ${
            toast.tone === "error"
              ? "border-rose-500/40 bg-zinc-900 text-rose-200"
              : "border-emerald-500/40 bg-zinc-900 text-emerald-200"
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default App;

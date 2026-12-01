import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type AppSettings, type LockState, type PlanView, type SessionView } from "./api";
import { chapterLookup, type ChapterLookup } from "./plan";

export type Route =
  | { name: "today" }
  | { name: "plan" }
  | { name: "courses"; courseId?: string; chapterId?: string }
  | { name: "journal"; date?: string }
  | { name: "exams" }
  | { name: "settings" }
  | { name: "builder"; mode: "new" | "edit" };

type ConfirmOpts = { title: string; body?: string; confirm?: string; danger?: boolean };
type Toast = { id: number; text: string; tone?: "error" | "ok" };

type Ctx = {
  view: PlanView | null;
  loading: boolean;
  lookup: ChapterLookup;
  refresh: () => Promise<void>;
  settings: AppSettings | null;
  saveSettings: (s: AppSettings) => Promise<void>;
  route: Route;
  go: (r: Route) => void;
  confirm: (o: ConfirmOpts) => Promise<boolean>;
  toast: (text: string, tone?: Toast["tone"]) => void;
  paletteOpen: boolean;
  setPaletteOpen: (b: boolean) => void;
  lock: LockState | null;
  refreshLock: () => Promise<void>;
  session: SessionView | null;
};

const AppCtx = createContext<Ctx | null>(null);

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("no app context");
  return c;
}

export function applyTheme(theme: AppSettings["theme"] | undefined) {
  const dark = theme === "dark" || ((theme ?? "system") === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export function useThemeSync(theme: AppSettings["theme"] | undefined) {
  useEffect(() => {
    applyTheme(theme);
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => applyTheme(theme);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [theme]);
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<PlanView | null>(null);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [route, setRoute] = useState<Route>({ name: "today" });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<(ConfirmOpts & { resolve: (b: boolean) => void }) | null>(null);
  const [lock, setLock] = useState<LockState | null>(null);
  const [session, setSession] = useState<SessionView | null>(null);
  const toastId = useRef(0);

  const toast = useCallback((text: string, tone?: Toast["tone"]) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 6000 : 3000);
  }, []);

  const refresh = useCallback(async () => {
    try {
      setView(await api.planView());
      setSession(await api.activeSession());
    } catch (e) {
      toast(String(e), "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const loadSettings = useCallback(async () => setSettings(await api.getSettings()), []);
  const refreshLock = useCallback(async () => setLock(await api.lockState()), []);

  useEffect(() => {
    refresh();
    loadSettings();
    refreshLock();
    const un = [
      listen("locked", () => setLock((l) => (l ? { ...l, locked: true } : l))),
      listen("data-changed", () => refresh()),
      listen("settings-changed", () => loadSettings()),
      listen<string>("navigate", (e) => setRoute({ name: e.payload as "today" })),
      listen("settings-changed", () => refreshLock()),
    ];
    // Day rollover / waking from sleep: refresh when the window regains focus.
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      un.forEach((p) => p.then((f) => f()));
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh, loadSettings, refreshLock]);

  useThemeSync(settings?.theme);

  const saveSettings = useCallback(
    async (s: AppSettings) => {
      setSettings(s);
      try {
        await api.saveSettings(s);
      } catch (e) {
        toast(String(e), "error");
        loadSettings();
      }
    },
    [toast, loadSettings],
  );

  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setDialog({ ...o, resolve })), []);

  const lookup = useMemo(() => (view ? chapterLookup(view) : new Map()), [view]);

  const value: Ctx = {
    view,
    loading,
    lookup,
    refresh,
    settings,
    saveSettings,
    route,
    go: setRoute,
    confirm,
    toast,
    paletteOpen,
    setPaletteOpen,
    lock,
    refreshLock,
    session,
  };

  return (
    <AppCtx.Provider value={value}>
      {children}
      {dialog && (
        <ConfirmDialog
          {...dialog}
          onClose={(b) => {
            dialog.resolve(b);
            setDialog(null);
          }}
        />
      )}
      <div className="pointer-events-none fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`rise pointer-events-auto max-w-[560px] rounded-lg px-4 py-2.5 text-[13px] shadow-lg ${
              t.tone === "error" ? "bg-danger text-white" : "bg-ink text-paper"
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </AppCtx.Provider>
  );
}

function ConfirmDialog({ title, body, confirm, danger, onClose }: ConfirmOpts & { onClose: (b: boolean) => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/30 p-6" onMouseDown={() => onClose(false)}>
      <div
        role="alertdialog"
        aria-modal
        className="rise w-full max-w-[400px] rounded-xl border border-line bg-surface p-5 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 className="font-serif text-[17px] font-semibold">{title}</h2>
        {body && <p className="mt-2 text-[13px] text-ink-2">{body}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button className="rounded-md px-3 py-1.5 text-[13px] text-ink-2 hover:bg-sunken" onClick={() => onClose(false)}>
            Cancel
          </button>
          <button
            ref={ref}
            className={`rounded-md px-3 py-1.5 text-[13px] font-medium ${danger ? "bg-danger text-white" : "bg-accent text-accent-ink"}`}
            onClick={() => onClose(true)}
          >
            {confirm ?? "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}

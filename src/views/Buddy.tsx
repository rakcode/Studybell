import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type AppSettings, type PlanView, type SessionView } from "../lib/api";
import { localDate } from "../lib/format";
import { useThemeSync } from "../lib/store";
import { MascotSvg, type Mood } from "../components/Mascot";
import { NotesEditor } from "../components/notes";
import { FinishSession, fmtMins, useElapsed } from "../components/Session";
import { Icon } from "../components/ui";
import { Roam } from "../components/Roam";
import { dragUntilDropped } from "../lib/drag";

/**
 * Desktop buddy (window label `buddy`): a small transparent, always-on-top buddy
 * that keeps you company during a study session. Drag to move; click to open
 * today's notes or finish the session.
 */
export function Buddy() {
  const [session, setSession] = useState<SessionView | null>(null);
  const [view, setView] = useState<PlanView | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<"notes" | "finish">("notes");
  const [mood, setMood] = useState<Mood>("focus");
  const [act, setAct] = useState<string | undefined>(undefined);
  // Roam mode: >0 while a show plays (a new number restarts it).
  const [roam, setRoam] = useState(0);
  const [roamPack, setRoamPack] = useState<string | null>(null);
  const [bubble, setBubble] = useState<string | null>(null);
  const [today, setToday] = useState(localDate());
  const [log, setLog] = useState<{ body: string; at: string | null } | null>(null);
  const mins = useElapsed(session?.startedAt);
  const lastMilestone = useRef(0);

  const load = useCallback(async () => {
    setSession(await api.activeSession());
    setView(await api.planView());
    setSettings(await api.getSettings());
    const d = localDate();
    setToday(d);
    const l = await api.getLog(d).catch(() => null);
    setLog(l ? { body: l.bodyMd, at: l.updatedAt } : { body: "", at: null });
  }, []);

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    load();
    const un = [
      listen<string | null>("buddy:roam", (e) => {
        setRoamPack(e.payload ?? null);
        setRoam((n) => n + 1);
      }),
      listen("buddy:show", () => {
        setRoam(0);
        setExpanded(false);
        setTab("notes");
        setMood("cheer");
        setBubble("Let's do this!");
        setTimeout(() => (setMood("focus"), setBubble(null)), 3500);
        load();
      }),
      listen("data-changed", () => load()),
    ];
    return () => un.forEach((p) => p.then((f) => f()));
  }, [load]);

  useThemeSync(settings?.theme);

  // A gentle cheer every 25 minutes; never more than that.
  useEffect(() => {
    if (mins > 0 && mins % 25 === 0 && mins !== lastMilestone.current) {
      lastMilestone.current = mins;
      setMood("cheer");
      setAct("stretch");
      setBubble(`${fmtMins(mins)} of focus. Quick stretch?`);
      const t = setTimeout(() => (setMood("focus"), setAct(undefined), setBubble(null)), 6000);
      return () => clearTimeout(t);
    }
  }, [mins]);

  const setOpen = async (open: boolean) => {
    await api.buddyExpand(open);
    setExpanded(open);
  };

  // Click opens; press-and-move drags the window.
  const down = useRef<{ x: number; y: number } | null>(null);
  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button === 0) down.current = { x: e.screenX, y: e.screenY };
  };
  // The buddy dangles while you drag it, and settles back once you let go.
  const [dragging, setDragging] = useState(false);
  const onMouseMove = (e: React.MouseEvent) => {
    const d = down.current;
    if (d && Math.hypot(e.screenX - d.x, e.screenY - d.y) > 4) {
      down.current = null;
      setDragging(true);
      dragUntilDropped().then(() => setDragging(false));
    }
  };
  const onMouseUp = () => {
    if (down.current) {
      down.current = null;
      setOpen(true);
    }
  };

  if (roam) {
    return (
      <Roam
        key={roam}
        packId={roamPack}
        onDone={() => {
          setRoam(0);
          api.buddyRoamEnd();
        }}
      />
    );
  }

  if (!expanded) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-end pb-1 select-none" onMouseMove={onMouseMove}>
        {bubble && <div className="rise mb-1 max-w-[130px] rounded-lg bg-ink px-2 py-1 text-center text-[11.5px] leading-tight text-paper shadow">{bubble}</div>}
        <button title="Click for notes, drag to move" onMouseDown={onMouseDown} onMouseUp={onMouseUp} className="cursor-grab active:cursor-grabbing">
          <MascotSvg mood={mood} action={dragging ? "dragged" : act} size={92} />
        </button>
        <div className="mt-0.5 rounded-full bg-ink/85 px-2.5 py-0.5 text-[11.5px] font-medium text-paper tabular shadow">{session ? fmtMins(mins) : "…"}</div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2" data-tauri-drag-region>
        <span className="pointer-events-none">
          <MascotSvg mood="focus" action={tab === "notes" ? "write" : undefined} size={34} />
        </span>
        <div className="min-w-0 flex-1" data-tauri-drag-region>
          <div className="text-[13px] font-semibold" data-tauri-drag-region>
            Studying · {fmtMins(mins)}
          </div>
          <div className="truncate text-[11.5px] text-ink-3" data-tauri-drag-region>
            {view?.nextUp ? view.nextUp.title : view?.title}
          </div>
        </div>
        <button title="Open Studybell" onClick={() => api.openMain("today")} className="grid h-7 w-7 place-items-center rounded text-ink-3 hover:bg-sunken hover:text-ink">
          <Icon name="today" size={15} />
        </button>
        <button title="Shrink" onClick={() => setOpen(false)} className="grid h-7 w-7 place-items-center rounded text-ink-3 hover:bg-sunken hover:text-ink">
          <Icon name="close" size={15} />
        </button>
      </div>
      <div className="flex gap-1 px-3 pt-2" role="tablist">
        {(
          [
            ["notes", "Today's notes"],
            ["finish", "Done for today"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`rounded-md px-2.5 py-1 text-[12.5px] ${tab === k ? "bg-accent-soft font-medium text-accent" : "text-ink-2 hover:bg-sunken"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-3 pt-2 pb-3">
        {tab === "notes" ? (
          log && (
            <NotesEditor
              key={today}
              initial={log.body}
              updatedAt={log.at}
              minRows={11}
              autoFocus
              placeholder="Jot down what you're learning in this session…"
              onSave={(v) => api.saveLog(today, v)}
            />
          )
        ) : view ? (
          <FinishSession
            view={view}
            onFinished={() => setOpen(false)}
            onCancel={async () => {
              await api.cancelSession();
              setExpanded(false);
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

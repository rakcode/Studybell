import { useEffect, useRef } from "react";
import { useApp, type Route } from "./lib/store";
import { displayWeek, planProgress, planStatus } from "./lib/plan";
import { Icon, Progress, type IconName } from "./components/ui";
import { CommandPalette } from "./components/CommandPalette";
import { Today } from "./views/Today";
import { Plan } from "./views/Plan";
import { Courses } from "./views/Courses";
import { Journal } from "./views/Journal";
import { Exams } from "./views/Exams";
import { Settings } from "./views/Settings";
import { FirstRun } from "./views/FirstRun";
import { Builder } from "./views/Builder";
import { LockScreen } from "./components/Lock";
import { RecallHost } from "./components/Recall";

const NAV: { name: Route["name"]; label: string; icon: IconName }[] = [
  { name: "today", label: "Today", icon: "today" },
  { name: "plan", label: "Plan", icon: "plan" },
  { name: "courses", label: "Courses", icon: "courses" },
  { name: "journal", label: "Journal", icon: "journal" },
  { name: "exams", label: "Exams", icon: "clock" },
  { name: "settings", label: "Settings", icon: "settings" },
];

function Sidebar() {
  const { route, go, view, setPaletteOpen } = useApp();
  const pl = view ? planProgress(view) : null;
  const status = view ? planStatus(view) : null;
  return (
    <aside className="flex w-[220px] shrink-0 flex-col border-r border-line bg-paper px-3 py-4">
      <div className="mb-5 flex items-center gap-2.5 px-2">
        <img src="/icon.png" alt="" className="h-7 w-7" />
        <span className="font-serif text-[17px] font-semibold tracking-[-0.01em]">Studybell</span>
      </div>
      <button
        onClick={() => setPaletteOpen(true)}
        className="mb-4 flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12.5px] text-ink-3 hover:border-line-strong"
      >
        <Icon name="search" size={14} />
        <span className="flex-1 text-left">Search</span>
        <kbd className="font-sans text-[11px]">Ctrl K</kbd>
      </button>
      <nav className="space-y-0.5">
        {NAV.map((n) => {
          const active = route.name === n.name || (n.name === "plan" && route.name === "builder");
          return (
            <button
              key={n.name}
              onClick={() => go({ name: n.name } as Route)}
              aria-current={active ? "page" : undefined}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13.5px] transition-colors ${
                active ? "bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--line)]" : "text-ink-2 hover:bg-sunken hover:text-ink"
              }`}
            >
              <Icon name={n.icon} size={16} className={active ? "text-accent" : ""} />
              {n.label}
            </button>
          );
        })}
      </nav>
      {view && pl && (
        <div className="mt-auto rounded-lg px-2.5 py-3">
          <div className="truncate text-[12px] font-medium text-ink-2" title={view.title}>
            {view.title}
          </div>
          <div className="mt-0.5 mb-2 text-[11.5px] text-ink-3 tabular">
            {status === "before" ? "Not started yet" : status === "after" ? "Finished" : `Week ${displayWeek(view)} of ${view.totalWeeks}`} · {pl.pct}%
          </div>
          <Progress value={pl.done} total={pl.total} />
        </div>
      )}
    </aside>
  );
}

export default function App() {
  const { route, go, view, loading, settings, setPaletteOpen, paletteOpen, lock } = useApp();
  const main = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(!paletteOpen);
      }
      if (e.ctrlKey && /^[1-6]$/.test(e.key)) {
        e.preventDefault();
        go({ name: NAV[Number(e.key) - 1].name } as Route);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [paletteOpen, setPaletteOpen, go]);

  useEffect(() => {
    if (route.name !== "plan") main.current?.scrollTo({ top: 0 });
  }, [route]);

  if (loading || !settings || !lock) return <div className="h-full bg-paper" />;
  if (lock.locked) return <LockScreen />;
  if (route.name === "builder" && (!view || !settings.onboarded)) {
    return (
      <div className="h-full overflow-auto">
        <div className="mx-auto max-w-[1040px] px-10 pt-9 pb-16">
          <Builder mode={route.mode} />
        </div>
      </div>
    );
  }
  if (!lock.profile || !view || !settings.onboarded) {
    return (
      <div className="h-full overflow-auto">
        <FirstRun />
      </div>
    );
  }

  return (
    <div className="flex h-full">
      <Sidebar />
      <main ref={main} className="min-w-0 flex-1 overflow-y-auto">
        <div key={route.name === "builder" ? "builder-" + route.mode : route.name} className="rise mx-auto max-w-[1040px] px-10 pt-9 pb-16">
          {route.name === "today" && <Today />}
          {route.name === "plan" && <Plan />}
          {route.name === "courses" && <Courses courseId={route.courseId} chapterId={route.chapterId} />}
          {route.name === "journal" && <Journal />}
          {route.name === "exams" && <Exams />}
          {route.name === "settings" && <Settings />}
          {route.name === "builder" && <Builder mode={route.mode} />}
        </div>
      </main>
      <CommandPalette />
      <RecallHost />
    </div>
  );
}

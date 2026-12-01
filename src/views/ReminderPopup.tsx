import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type AppSettings, type PlanView } from "../lib/api";
import { chapterLookup, displayWeek, key, weekItems } from "../lib/plan";
import { fmtDuration } from "../lib/format";
import { useThemeSync } from "../lib/store";
import { Checkbox, Icon } from "../components/ui";
import { MascotSvg, type Mood } from "../components/Mascot";

/** Small always-on-top window (label `reminder`). Created once, shown/hidden by Rust. */
export function ReminderPopup() {
  const [kind, setKind] = useState("daily");
  const [v, setV] = useState<PlanView | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  // Bumped each time the popup is shown, so the buddy's wave starts over.
  const [shown, setShown] = useState(0);

  const load = useCallback(async () => {
    setV(await api.planView());
    setSettings(await api.getSettings());
  }, []);

  useEffect(() => {
    api.popupKind().then(setKind);
    load();
    const un = [
      listen<string>("reminder:show", (e) => {
        setKind(e.payload);
        setShown((n) => n + 1);
        load();
      }),
      listen("data-changed", () => load()),
      listen("settings-changed", () => load()),
    ];
    const esc = (e: KeyboardEvent) => e.key === "Escape" && api.reminderAction("close");
    window.addEventListener("keydown", esc);
    return () => {
      un.forEach((p) => p.then((f) => f()));
      window.removeEventListener("keydown", esc);
    };
  }, [load]);

  useThemeSync(settings?.theme);

  const act = (a: "start" | "open" | "snooze" | "skip" | "close") => api.reminderAction(a);
  // Snooze and skip get a short goodbye from the buddy before the popup hides.
  const [bye, setBye] = useState<string | null>(null);
  const leave = (a: "snooze" | "skip", action: string) => {
    if (bye) return;
    setBye(action);
    setTimeout(() => {
      setBye(null);
      act(a);
    }, 1400);
  };
  const weekly = kind === "weekly";
  const behind = kind === "behind";
  const n = v?.nextUp;
  const wk = v ? displayWeek(v) : 0;
  const week = v?.phases.flatMap((p) => p.weeks).find((w) => w.week === wk);
  const lookup = v ? chapterLookup(v) : new Map();
  const items = week ? weekItems(week, lookup) : null;
  const behindCount = v?.behindCount ?? 0;

  const mood: Mood = behind ? (behindCount >= 6 ? "stern" : "worried") : weekly ? "curious" : v?.doneToday ? "cheer" : "happy";
  const headline = behind
    ? behindCount
      ? `You're ${behindCount} item${behindCount === 1 ? "" : "s"} behind`
      : "Nothing overdue. You're on track!"
    : weekly
      ? "Weekly review time"
      : v?.streak
        ? `Day ${v.streak + (v.doneToday ? 0 : 1)} of your streak. Keep it going!`
        : "Ding! Time to learn";

  // Overdue items for the "behind" view.
  const overdue = v
    ? v.phases
        .flatMap((p) => p.weeks)
        .filter((w) => w.endDate < v.today)
        .flatMap((w) => [
          ...w.chapters.map((r) => lookup.get(key(r.courseId, r.chapterId))).filter((x) => x && !x.chapter.completedAt).map((x) => ({ k: x!.chapter.id, text: x!.chapter.title, week: w.week })),
          ...w.tasks.filter((t) => !t.completedAt).map((t) => ({ k: t.id, text: t.text, week: w.week })),
        ])
    : [];

  return (
    <div className="flex h-screen flex-col overflow-hidden border border-line bg-surface">
      <div data-tauri-drag-region className="flex items-start gap-3 px-4 pt-3">
        <div className="pointer-events-none -mt-1 -ml-1 shrink-0">
          <MascotSvg key={shown} mood={mood} action={bye ?? (kind === "daily" && !v?.doneToday ? "timesup" : mood === "happy" ? "wave" : undefined)} size={64} />
        </div>
        <div className="min-w-0 flex-1 pt-1" data-tauri-drag-region>
          <div data-tauri-drag-region className="truncate text-[10.5px] font-semibold tracking-[0.08em] text-ink-3 uppercase">
            Studybell · Week {wk}
            {v ? ` of ${v.totalWeeks}` : ""}
          </div>
          <div data-tauri-drag-region className="mt-0.5 font-serif text-[16px] leading-snug font-semibold">
            {headline}
          </div>
        </div>
        <button onClick={() => act("close")} aria-label="Close" className="grid h-6 w-6 shrink-0 place-items-center rounded text-ink-3 hover:bg-sunken hover:text-ink">
          <Icon name="close" size={14} />
        </button>
      </div>

      {!v ? (
        <div className="flex-1 px-4 py-6 text-[13px] text-ink-3">No active plan.</div>
      ) : behind ? (
        <div className="min-h-0 flex-1 overflow-auto px-4 pt-1 pb-2">
          <p className="mb-1.5 text-[12.5px] text-ink-2">{behindCount ? "These are still open from past weeks. One short session today makes a dent." : "When past weeks have open items, I'll let you know here once a day."}</p>
          <ul className="space-y-0.5">
            {overdue.slice(0, 5).map((o) => (
              <li key={o.k} className="flex gap-2 truncate text-[13px]">
                <span className="shrink-0 text-[11px] text-amber tabular">wk {o.week}</span>
                <span className="truncate">{o.text}</span>
              </li>
            ))}
            {overdue.length > 5 && <li className="text-[12px] text-ink-3">+ {overdue.length - 5} more</li>}
          </ul>
        </div>
      ) : weekly ? (
        <div className="min-h-0 flex-1 overflow-auto px-4 pt-1 pb-2">
          <p className="mb-2 text-[12.5px] text-ink-2">
            {items && items.total - items.done > 0 ? `${items.total - items.done} open this week. Tick what's done; carry the rest over.` : "Everything this week is done. Nice!"}
          </p>
          <div className="space-y-1">
            {items?.chapters.map(({ course, chapter }) => (
              <div key={course.id + chapter.id} className="flex items-center gap-2.5 text-[13px]">
                <Checkbox size={16} checked={!!chapter.completedAt} onChange={(d) => api.setChapterComplete(course.id, chapter.id, d).then(load)} label={chapter.title} />
                <span className={`truncate ${chapter.completedAt ? "text-ink-3 line-through" : ""}`}>{chapter.title}</span>
              </div>
            ))}
            {week?.tasks.map((t) => (
              <div key={t.id} className="flex items-center gap-2.5 text-[13px]">
                <Checkbox size={16} checked={!!t.completedAt} onChange={(d) => api.setTaskComplete(t.id, d).then(load)} label={t.text} />
                <span className={`truncate ${t.completedAt ? "text-ink-3 line-through" : ""}`}>{t.text}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 px-4 pt-2">
          {n ? (
            <div className="rounded-lg bg-paper px-3 py-2.5">
              <div className="truncate text-[11.5px] text-ink-3">
                Up next · {n.courseTitle}
                {n.overdue ? ` · from week ${n.week}` : ""}
              </div>
              <div className="line-clamp-2 text-[14.5px] leading-snug font-medium">{n.title}</div>
              {n.durationMinutes ? <div className="mt-0.5 text-[12px] text-ink-3 tabular">{fmtDuration(n.durationMinutes)}</div> : null}
            </div>
          ) : (
            <div className="rounded-lg bg-paper px-3 py-2.5 text-[13px] text-ink-2">All scheduled chapters are done. Tasks or today's notes?</div>
          )}
          {v.reviews.length > 0 ? (
            <p className="mt-2 line-clamp-1 text-[12px] text-ink-2">
              Plus {v.reviews.length} quick review{v.reviews.length === 1 ? "" : "s"} to keep it fresh
            </p>
          ) : (
            <p className="mt-2 line-clamp-1 text-[12px] text-ink-3 italic">{week?.focus}</p>
          )}
        </div>
      )}

      <div className="flex items-center gap-2 border-t border-line bg-paper/60 px-4 py-2.5">
        {weekly ? (
          <button onClick={() => act("close")} className="rounded-md bg-accent px-3 py-1.5 text-[13px] font-medium text-accent-ink hover:opacity-90">
            Done reviewing
          </button>
        ) : (
          <button onClick={() => act("start")} className="rounded-md bg-accent px-3 py-1.5 text-[13px] font-medium text-accent-ink hover:opacity-90">
            {behind ? "Let's catch up" : "OK, I started learning"}
          </button>
        )}
        <button onClick={() => leave("snooze", "coffee")} className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] hover:border-line-strong">
          Snooze {settings?.reminder.snoozeMinutes ?? 30}m
        </button>
        <button onClick={() => leave("skip", "sad")} className="ml-auto rounded-md px-2 py-1.5 text-[12.5px] text-ink-3 hover:bg-sunken hover:text-ink">
          Skip today
        </button>
      </div>
    </div>
  );
}

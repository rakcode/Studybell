import { useEffect, useMemo, useState } from "react";
import { api, type ItemRef, type PlanView, type SessionView } from "../lib/api";
import { chapterLookup, displayWeek, key } from "../lib/plan";
import { Button, Checkbox, Icon } from "./ui";

export function useElapsed(startedAt: string | null | undefined) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, [startedAt]);
  if (!startedAt) return 0;
  return Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 60000));
}

export const fmtMins = (m: number) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`);

/**
 * "What did you get done?" Pick chapters (or a whole course) and tasks, then
 * finish the session. Everything picked is marked complete with today's date.
 */
export function FinishSession({ view, onFinished, onCancel }: { view: PlanView; onFinished: (s: SessionView) => void; onCancel?: () => void }) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [showOther, setShowOther] = useState(false);
  const [busy, setBusy] = useState(false);
  const cur = Math.min(Math.max(view.currentWeek, 1), view.totalWeeks);
  const lookup = useMemo(() => chapterLookup(view), [view]);

  // Courses with chapters scheduled up to next week come first: that's where you are.
  const { nowCourses, otherCourses, tasks } = useMemo(() => {
    const relevant = new Set<string>();
    for (const p of view.phases)
      for (const w of p.weeks) if (w.week <= cur + 1) for (const r of w.chapters) if (!lookup.get(key(r.courseId, r.chapterId))?.chapter.completedAt) relevant.add(r.courseId);
    const open = view.courses.filter((c) => c.chapters.some((ch) => !ch.completedAt));
    const tasks = view.phases.flatMap((p) => p.weeks.filter((w) => w.week <= displayWeek(view) + 1).flatMap((w) => w.tasks.filter((t) => !t.completedAt).map((t) => ({ ...t, week: w.week }))));
    return { nowCourses: open.filter((c) => relevant.has(c.id)), otherCourses: open.filter((c) => !relevant.has(c.id)), tasks };
  }, [view, cur, lookup]);

  const toggle = (k: string, on: boolean) =>
    setPicked((p) => {
      const n = new Set(p);
      if (on) n.add(k);
      else n.delete(k);
      return n;
    });

  const finish = async () => {
    setBusy(true);
    const items: ItemRef[] = [...picked].map((k) => {
      const [kind, a, b] = k.split("|");
      return kind === "t" ? { kind: "task", taskId: a } : { kind: "chapter", courseId: a, chapterId: b };
    });
    try {
      onFinished(await api.finishSession(items));
    } finally {
      setBusy(false);
    }
  };

  const CourseBlock = ({ c }: { c: (typeof view.courses)[number] }) => {
    const open = c.chapters.filter((ch) => !ch.completedAt);
    const keys = open.map((ch) => `c|${c.id}|${ch.id}`);
    const all = keys.every((k) => picked.has(k));
    return (
      <div className="rounded-lg border border-line">
        <div className="flex items-center gap-2 border-b border-line bg-paper/60 px-3 py-1.5">
          <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{c.title}</span>
          <label className="flex shrink-0 items-center gap-1.5 text-[11.5px] text-ink-2">
            <Checkbox size={15} checked={all} label={`Finished all of ${c.title}`} onChange={(v) => setPicked((p) => { const n = new Set(p); keys.forEach((k) => (v ? n.add(k) : n.delete(k))); return n; })} />
            Finished the course
          </label>
        </div>
        <div className="max-h-[180px] overflow-auto px-1 py-1">
          {open.map((ch) => {
            const k = `c|${c.id}|${ch.id}`;
            return (
              <label key={k} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1 hover:bg-paper">
                <span className="pt-0.5">
                  <Checkbox size={15} checked={picked.has(k)} label={ch.title} onChange={(v) => toggle(k, v)} />
                </span>
                <span className="text-[13px] leading-snug">
                  {ch.title}
                  {ch.week && <span className="ml-1.5 text-[11px] text-ink-3">wk {ch.week}{ch.week < cur ? " · overdue" : ""}</span>}
                </span>
              </label>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-2.5 overflow-auto pr-1">
        {nowCourses.map((c) => (
          <CourseBlock key={c.id} c={c} />
        ))}
        {otherCourses.length > 0 && (
          <button className="flex items-center gap-1 text-[12px] text-ink-3 hover:text-ink" onClick={() => setShowOther(!showOther)}>
            <Icon name="chevron" size={12} className={showOther ? "rotate-90" : ""} />
            {showOther ? "Hide" : "Show"} other courses ({otherCourses.length})
          </button>
        )}
        {showOther && otherCourses.map((c) => <CourseBlock key={c.id} c={c} />)}
        {tasks.length > 0 && (
          <div className="rounded-lg border border-line px-1 py-1">
            <div className="px-2 pt-1 pb-0.5 text-[11px] font-semibold tracking-[0.08em] text-ink-3 uppercase">Tasks</div>
            {tasks.map((t) => {
              const k = `t|${t.id}`;
              return (
                <label key={k} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1 hover:bg-paper">
                  <span className="pt-0.5">
                    <Checkbox size={15} checked={picked.has(k)} label={t.text} onChange={(v) => toggle(k, v)} />
                  </span>
                  <span className="text-[13px] leading-snug">{t.text}</span>
                </label>
              );
            })}
          </div>
        )}
        {nowCourses.length + otherCourses.length + tasks.length === 0 && <p className="py-6 text-center text-[13px] text-ink-3">Nothing open. You're all caught up!</p>}
      </div>
      <div className="mt-3 flex items-center gap-2 border-t border-line pt-3">
        <Button variant="primary" icon="check" disabled={busy} onClick={finish}>
          {picked.size ? `Finish · ${picked.size} done` : "Finish session"}
        </Button>
        {onCancel && (
          <button className="ml-auto text-[12px] text-ink-3 hover:text-danger" onClick={onCancel}>
            Discard session
          </button>
        )}
      </div>
    </div>
  );
}

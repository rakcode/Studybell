import { useEffect, useState } from "react";
import { api, type LogDay } from "../lib/api";
import { useApp } from "../lib/store";
import { Icon } from "./ui";
import { NotesEditor } from "./notes";

export function CompletionList({ day }: { day: LogDay }) {
  const { go } = useApp();
  if (!day.completions.length) return null;
  return (
    <ul className="space-y-1">
      {day.completions.map((c, i) => (
        <li key={i} className="flex items-baseline gap-2 text-[13px]">
          <Icon name="check" size={13} className="translate-y-0.5 text-accent" />
          {c.kind === "chapter" && c.courseId && c.chapterId ? (
            <button className="text-left hover:text-accent" onClick={() => go({ name: "courses", courseId: c.courseId!, chapterId: c.chapterId! })}>
              <span className="text-ink-3">{c.courseTitle} · </span>
              {c.title}
              {c.hasNotes && <Icon name="note" size={12} className="ml-1.5 inline text-ink-3" />}
            </button>
          ) : (
            <span>
              <span className="text-ink-3">Task · </span>
              {c.title}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

export function DailyLog({ date, minRows = 5, hideCompletions }: { date: string; minRows?: number; hideCompletions?: boolean }) {
  const { view } = useApp();
  const [day, setDay] = useState<LogDay | null>(null);
  useEffect(() => {
    const load = () => api.getLog(date).then(setDay).catch(() => setDay(null));
    load();
    // Notes may also be written from the desktop buddy: pick them up on focus.
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [date, view]);
  if (!day) return null;
  return (
    <div className="space-y-3">
      {!hideCompletions && day.completions.length > 0 && (
        <div className="rounded-lg bg-paper px-3 py-2.5">
          <CompletionList day={day} />
        </div>
      )}
      <NotesEditor
        key={date + (day.updatedAt ?? "")}
        initial={day.bodyMd}
        updatedAt={day.updatedAt}
        minRows={minRows}
        placeholder="3–5 lines in your own words. If you can't explain it, rewatch it."
        onSave={(v) => api.saveLog(date, v)}
      />
    </div>
  );
}

import { useEffect, useState } from "react";
import { api, type LogDay, type SearchHit } from "../lib/api";
import { useApp } from "../lib/store";
import { fmtLongDate, localDate } from "../lib/format";
import { Button, Card, Eyebrow, Icon, PageHeader } from "../components/ui";
import { CompletionList, DailyLog } from "../components/DailyLog";
import { Markdown } from "../components/notes";

const selectCls = "rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink outline-none focus:border-line-strong";

function Day({ day, editing, onEdit }: { day: LogDay; editing: boolean; onEdit: () => void }) {
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-5">
      <div className="pt-0.5 text-right">
        <div className="font-serif text-[15px] font-semibold">{new Date(day.date + "T00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" })}</div>
        <div className="text-[11.5px] text-ink-3">{new Date(day.date + "T00:00").toLocaleDateString(undefined, { weekday: "long" })}</div>
      </div>
      <Card className="p-4">
        {editing ? (
          <DailyLog date={day.date} />
        ) : (
          <>
            <CompletionList day={day} />
            {day.bodyMd.trim() ? (
              <div className={`selectable ${day.completions.length ? "mt-3 border-t border-line pt-3" : ""}`}>
                <Markdown text={day.bodyMd} />
              </div>
            ) : null}
            <div className="mt-2 flex justify-end">
              <button className="flex items-center gap-1 text-[12px] text-ink-3 hover:text-accent" onClick={onEdit}>
                <Icon name="note" size={12} /> {day.bodyMd.trim() ? "Edit log" : "Add log"}
              </button>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

export function Journal() {
  const { view: v, go } = useApp();
  const [courseId, setCourse] = useState("");
  const [phaseId, setPhase] = useState("");
  const [query, setQuery] = useState("");
  const [days, setDays] = useState<LogDay[] | null>(null);
  const [notes, setNotes] = useState<SearchHit[]>([]);
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      api.journal({ courseId: courseId || null, phaseId: phaseId || null, query: query || null }).then(setDays);
      if (query.trim()) api.search(query).then((h) => setNotes(h.filter((x) => x.kind === "note")));
      else setNotes([]);
    }, 150);
    return () => clearTimeout(t);
  }, [courseId, phaseId, query, v]);

  if (!v) return null;
  const today = localDate();
  const hasToday = days?.some((d) => d.date === today);
  const list = days ?? [];
  const shown = !hasToday && !query && !courseId && !phaseId ? [{ date: today, bodyMd: "", updatedAt: null, completions: [], sessions: [] } as LogDay, ...list] : list;

  return (
    <>
      <PageHeader eyebrow="Journal" title="Learning log" sub="What you finished each day, and what you wrote about it." />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[240px] flex-1">
          <Icon name="search" size={15} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-3" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search logs and chapter notes…" className={`${selectCls} w-full pl-8`} />
        </div>
        <select value={courseId} onChange={(e) => setCourse(e.target.value)} className={selectCls} aria-label="Filter by course">
          <option value="">All courses</option>
          {v.courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
        <select value={phaseId} onChange={(e) => setPhase(e.target.value)} className={selectCls} aria-label="Filter by phase">
          <option value="">All phases</option>
          {v.phases.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        {(courseId || phaseId || query) && (
          <Button variant="ghost" onClick={() => (setCourse(""), setPhase(""), setQuery(""))}>
            Clear
          </Button>
        )}
      </div>

      {notes.length > 0 && (
        <div className="mb-8">
          <Eyebrow className="mb-2">Chapter notes matching “{query}”</Eyebrow>
          <Card className="divide-y divide-line">
            {notes.map((h, i) => (
              <button key={i} className="block w-full px-4 py-2.5 text-left hover:bg-paper" onClick={() => go({ name: "courses", courseId: h.courseId!, chapterId: h.chapterId! })}>
                <div className="text-[13.5px] font-medium">
                  {h.title} <span className="font-normal text-ink-3">· {h.subtitle}</span>
                </div>
                <div className="text-[12.5px] text-ink-2">{h.snippet}</div>
              </button>
            ))}
          </Card>
        </div>
      )}

      {days && shown.length === 0 && (
        <div className="py-16 text-center text-ink-3">
          {query || courseId || phaseId ? "Nothing matches these filters." : "No entries yet. Complete a chapter or write today's log."}
        </div>
      )}
      <div className="space-y-4">
        {shown.map((d) => (
          <Day key={d.date} day={d} editing={editing === d.date || (d.date === today && !d.bodyMd && !query)} onEdit={() => setEditing(d.date)} />
        ))}
      </div>
      {shown.length > 0 && <p className="mt-6 text-center text-[11.5px] text-ink-3">Started {fmtLongDate(v.startDate)}</p>}
    </>
  );
}

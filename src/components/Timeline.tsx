import { useEffect, useRef, useState } from "react";
import { api, type LogDay, type SessionView } from "../lib/api";
import { parseDuration } from "../lib/builder";
import { useApp } from "../lib/store";
import { localDate } from "../lib/format";
import { Icon } from "./ui";
import { CompletionList, DailyLog } from "./DailyLog";
import { Markdown } from "./notes";
import { fmtMins } from "./Session";

const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

function dayLabel(date: string, today: string) {
  const d = new Date(date + "T00:00");
  const diff = Math.round((new Date(today + "T00:00").getTime() - d.getTime()) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long" });
}

/** Session length you can fix inline: hover shows a pencil, click to type e.g. 45, 1h20m or 1:20. */
function EditableMinutes({ session }: { session: SessionView }) {
  const { refresh, toast } = useApp();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState(false);
  const cancelled = useRef(false);

  const open = () => {
    setText(String(session.minutes ?? 0));
    setError(false);
    cancelled.current = false;
    setEditing(true);
  };
  const save = async () => {
    if (cancelled.current) return setEditing(false);
    const m = parseDuration(text);
    if (m == null || m < 1 || m > 1440) {
      setError(true);
      return;
    }
    if (m === session.minutes) return setEditing(false);
    try {
      await api.setSessionMinutes(session.id, m);
      setEditing(false);
      refresh();
    } catch (e) {
      toast(String(e), "error");
    }
  };

  if (editing) {
    return (
      <span className="inline-flex items-center gap-1.5">
        Studied
        <input
          autoFocus
          aria-label="Session length"
          value={text}
          onChange={(e) => (setText(e.target.value), setError(false))}
          onFocus={(e) => e.target.select()}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              cancelled.current = true;
              e.currentTarget.blur();
            }
          }}
          className={`w-[76px] rounded border bg-surface px-1.5 py-0 text-[13px] font-medium outline-none ${error ? "border-danger" : "border-accent"}`}
        />
        <span className={`text-[11.5px] font-normal ${error ? "text-danger" : "text-ink-3"}`}>{error ? "try 45, 1h20m or 1:20" : "Enter to save · Esc to cancel"}</span>
      </span>
    );
  }
  return (
    <button onClick={open} title="Edit how long you studied" className="group/edit inline-flex items-center gap-1 rounded px-0.5 -mx-0.5 hover:bg-sunken">
      Studied {fmtMins(session.minutes ?? 0)}
      <Icon name="note" size={12} className="text-ink-3 opacity-0 transition-opacity group-hover/edit:opacity-100" />
    </button>
  );
}

function Sessions({ day }: { day: LogDay }) {
  if (!day.sessions.length) return null;
  return (
    <ul className="space-y-1.5">
      {day.sessions.map((s) => (
        <li key={s.id} className="flex items-start gap-2 text-[13px]">
          <Icon name="clock" size={14} className="mt-0.5 text-amber" />
          <div>
            <span className="font-medium">{s.endedAt ? <EditableMinutes session={s} /> : "Studying now"}</span>
            <span className="text-ink-3">
              {" "}
              · {time(s.startedAt)}
              {s.endedAt ? `–${time(s.endedAt)}` : ""}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The home timeline: every day you showed up, newest first. */
export function Timeline() {
  const { view } = useApp();
  const [days, setDays] = useState<LogDay[] | null>(null);
  const [limit, setLimit] = useState(14);
  const [editing, setEditing] = useState<string | null>(null);
  const today = localDate();

  useEffect(() => {
    api.journal({}).then(setDays).catch(() => setDays([]));
  }, [view]);

  if (!days) return null;
  const list = days.some((d) => d.date === today) ? days : [{ date: today, bodyMd: "", updatedAt: null, completions: [], sessions: [] } as LogDay, ...days];

  return (
    <ol className="relative">
      <span className="absolute top-2 bottom-2 left-[7px] w-px bg-line" aria-hidden />
      {list.slice(0, limit).map((d) => {
        const isToday = d.date === today;
        const empty = !d.completions.length && !d.sessions.length && !d.bodyMd.trim();
        return (
          <li key={d.date} className="relative mb-6 pl-8">
            <span className={`absolute top-[5px] left-0 h-[15px] w-[15px] rounded-full border-2 ${isToday ? "border-accent bg-accent" : empty ? "border-line-strong bg-paper" : "border-accent bg-surface"}`} />
            <div className="mb-2 flex items-baseline gap-2">
              <span className="font-serif text-[16px] font-semibold">{dayLabel(d.date, today)}</span>
              <span className="text-[12px] text-ink-3">{new Date(d.date + "T00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</span>
            </div>
            <div className="space-y-3 rounded-xl border border-line bg-surface p-4">
              <Sessions day={d} />
              <CompletionList day={d} />
              {isToday || editing === d.date ? (
                <div className={d.sessions.length || d.completions.length ? "border-t border-line pt-3" : ""}>
                  <DailyLog date={d.date} minRows={4} hideCompletions />
                </div>
              ) : d.bodyMd.trim() ? (
                <div className={`selectable ${d.sessions.length || d.completions.length ? "border-t border-line pt-3" : ""}`}>
                  <Markdown text={d.bodyMd} />
                </div>
              ) : null}
              {!isToday && editing !== d.date && (
                <div className="flex justify-end">
                  <button className="flex items-center gap-1 text-[12px] text-ink-3 hover:text-accent" onClick={() => setEditing(d.date)}>
                    <Icon name="note" size={12} /> {d.bodyMd.trim() ? "Edit notes" : "Add notes"}
                  </button>
                </div>
              )}
            </div>
          </li>
        );
      })}
      {list.length > limit && (
        <li className="pl-8">
          <button className="text-[12.5px] text-accent hover:underline" onClick={() => setLimit(limit + 30)}>
            Show older days
          </button>
        </li>
      )}
      {list.length === 1 && (
        <li className="pl-8 text-[12.5px] text-ink-3">Your timeline grows as you study. Every session, finished chapter and note shows up here.</li>
      )}
    </ol>
  );
}

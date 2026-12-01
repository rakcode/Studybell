import { useState } from "react";
import { api, type ChapterView, type CourseView, type TaskView } from "../lib/api";
import { useApp } from "../lib/store";
import { fmtDate, fmtDuration } from "../lib/format";
import { Checkbox, Icon } from "./ui";
import { useAutosave } from "./notes";
import { openRecall } from "./Recall";
import { key } from "../lib/plan";

export function useToggles() {
  const { refresh, confirm, toast } = useApp();
  const chapter = async (course: CourseView, ch: ChapterView, done: boolean) => {
    if (!done) {
      const ok = await confirm({
        title: "Mark as not done?",
        body: `“${ch.title}” will lose its completion date. Your notes are kept.`,
        confirm: "Uncheck",
      });
      if (!ok) return;
    }
    try {
      await api.setChapterComplete(course.id, ch.id, done);
      await refresh();
      // Straight after finishing is the best moment for a first recall check.
      if (done) openRecall([key(course.id, ch.id)]);
    } catch (e) {
      toast(String(e), "error");
    }
  };
  const task = async (t: TaskView, done: boolean) => {
    if (!done) {
      const ok = await confirm({ title: "Mark task as not done?", body: `“${t.text}” will lose its completion date.`, confirm: "Uncheck" });
      if (!ok) return;
    }
    try {
      await api.setTaskComplete(t.id, done);
      await refresh();
    } catch (e) {
      toast(String(e), "error");
    }
  };
  return { chapter, task };
}

export function LinkButton({ url, label }: { url: string | null | undefined; label: string }) {
  if (!url) return null;
  return (
    <button
      title={`Open ${url}`}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        api.openUrl(url);
      }}
      className="grid h-6 w-6 place-items-center rounded text-ink-3 hover:bg-sunken hover:text-accent"
    >
      <Icon name="link" size={14} />
    </button>
  );
}

export function ChapterRow({ course, chapter, showCourse = true }: { course: CourseView; chapter: ChapterView; showCourse?: boolean }) {
  const t = useToggles();
  const { go } = useApp();
  const done = !!chapter.completedAt;
  return (
    <div className="group flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-paper">
      <div className="pt-0.5">
        <Checkbox checked={done} onChange={(v) => t.chapter(course, chapter, v)} label={`Mark ${chapter.title} done`} />
      </div>
      <button className="min-w-0 flex-1 text-left" onClick={() => go({ name: "courses", courseId: course.id, chapterId: chapter.id })}>
        {showCourse && <div className="truncate text-[11.5px] text-ink-3">{course.title}</div>}
        <div className={`text-[14px] leading-snug ${done ? "text-ink-3 line-through decoration-line-strong" : "text-ink"}`}>{chapter.title}</div>
      </button>
      <div className="flex shrink-0 items-center gap-2 pt-0.5 text-[12px] text-ink-3 tabular">
        {chapter.notesMd.trim() && <Icon name="note" size={13} className="text-ink-3" />}
        {done ? <span>{fmtDate(chapter.completedAt)}</span> : chapter.durationMinutes ? <span>{fmtDuration(chapter.durationMinutes)}</span> : null}
        <LinkButton url={chapter.url ?? course.url} label={`Open ${chapter.title}`} />
      </div>
    </div>
  );
}

export function TaskRow({ task }: { task: TaskView }) {
  const t = useToggles();
  const done = !!task.completedAt;
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(task.note);
  useAutosave(note, task.note, (v) => api.saveTaskNote(task.id, v));
  return (
    <div className="group rounded-lg px-2 py-2 hover:bg-paper">
      <div className="flex items-start gap-3">
        <div className="pt-0.5">
          <Checkbox checked={done} onChange={(v) => t.task(task, v)} label={`Mark task done: ${task.text}`} />
        </div>
        <div className={`min-w-0 flex-1 text-[14px] leading-snug ${done ? "text-ink-3 line-through decoration-line-strong" : ""}`}>{task.text}</div>
        <div className="flex shrink-0 items-center gap-2 pt-0.5 text-[12px] text-ink-3 tabular">
          {done && <span>{fmtDate(task.completedAt)}</span>}
          <button
            onClick={() => setOpen(!open)}
            title={note ? "Edit note" : "Add a note"}
            aria-label="Task note"
            className={`grid h-6 w-6 place-items-center rounded hover:bg-sunken hover:text-accent ${note || open ? "text-ink-2" : "text-ink-3 opacity-0 group-hover:opacity-100 focus:opacity-100"}`}
          >
            <Icon name="note" size={13} />
          </button>
        </div>
      </div>
      {open && (
        <input
          autoFocus
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape") && setOpen(false)}
          placeholder="Short note…"
          className="mt-1.5 ml-[30px] w-[calc(100%-30px)] rounded-md border border-line bg-surface px-2.5 py-1 text-[13px] outline-none focus:border-line-strong"
        />
      )}
      {!open && note && <div className="mt-0.5 ml-[30px] text-[12.5px] text-ink-3 italic">{note}</div>}
    </div>
  );
}

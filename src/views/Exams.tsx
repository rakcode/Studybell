import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type Exam, type ExamKind } from "../lib/api";
import { useApp } from "../lib/store";
import { daysBetween, fmtDate, localDate } from "../lib/format";
import { Badge, Button, Card, Eyebrow, Icon, PageHeader } from "../components/ui";
import { input } from "../components/settings-ui";
import { Mascot } from "../components/Mascot";

export const KINDS: { k: ExamKind; label: string }[] = [
  { k: "exam", label: "Exam" },
  { k: "quiz", label: "Quiz" },
  { k: "assignment", label: "Assignment" },
  { k: "other", label: "Other" },
];
const REMINDERS: { d: number; label: string }[] = [
  { d: 7, label: "1 week before" },
  { d: 3, label: "3 days before" },
  { d: 1, label: "The day before" },
  { d: 0, label: "On the day" },
];

/** All exams, kept fresh when anything changes. */
export function useExams() {
  const [exams, setExams] = useState<Exam[] | null>(null);
  useEffect(() => {
    const load = () => api.listExams().then(setExams).catch(() => setExams([]));
    load();
    const un = listen("data-changed", load);
    return () => {
      un.then((f) => f());
    };
  }, []);
  return exams;
}

/** "today", "tomorrow", "in 5 days", "3 days ago". */
export function countdown(date: string, today = localDate()) {
  const d = daysBetween(today, date);
  if (d === 0) return "today";
  if (d === 1) return "tomorrow";
  if (d === -1) return "yesterday";
  return d > 0 ? `in ${d} days` : `${-d} days ago`;
}

const blank = (): Exam => ({ id: 0, title: "", kind: "exam", date: "", time: null, courseId: null, notes: "", remind: [7, 1, 0], result: "" });

function ExamForm({ initial, onDone }: { initial: Exam; onDone: () => void }) {
  const { view, toast } = useApp();
  const [e, setE] = useState(initial);
  const set = (p: Partial<Exam>) => setE({ ...e, ...p });
  const past = !!e.date && e.date < localDate();
  const save = async () => {
    try {
      await api.saveExam(e);
      toast(initial.id ? "Saved" : `Added. I'll remind you before it.`);
      onDone();
    } catch (err) {
      toast(String(err), "error");
    }
  };
  return (
    <Card className="rise space-y-3 p-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_140px]">
        <input autoFocus className={input} placeholder="What is it? e.g. Rust midterm" value={e.title} onChange={(x) => set({ title: x.target.value })} />
        <select className={input} value={e.kind} onChange={(x) => set({ kind: x.target.value as ExamKind })}>
          {KINDS.map((k) => (
            <option key={k.k} value={k.k}>
              {k.label}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-[12px] text-ink-3">
          Date
          <input type="date" className={`${input} mt-1 w-full`} value={e.date} onChange={(x) => set({ date: x.target.value })} />
        </label>
        <label className="text-[12px] text-ink-3">
          Time (optional)
          <input type="time" className={`${input} mt-1 w-full`} value={e.time ?? ""} onChange={(x) => set({ time: x.target.value || null })} />
        </label>
        <label className="text-[12px] text-ink-3">
          Course (optional)
          <select className={`${input} mt-1 w-full`} value={e.courseId ?? ""} onChange={(x) => set({ courseId: x.target.value || null })}>
            <option value="">None</option>
            {view?.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <textarea
        rows={2}
        className={`${input} w-full resize-none`}
        placeholder="Notes: topics covered, room, what to bring…"
        value={e.notes}
        onChange={(x) => set({ notes: x.target.value })}
      />
      <div>
        <div className="mb-1 text-[12px] text-ink-3">Remind me</div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {REMINDERS.map((r) => (
            <label key={r.d} className="flex items-center gap-1.5 text-[13px]">
              <input
                type="checkbox"
                checked={e.remind.includes(r.d)}
                onChange={(x) => set({ remind: x.target.checked ? [...e.remind, r.d].sort((a, b) => b - a) : e.remind.filter((d) => d !== r.d) })}
              />
              {r.label}
            </label>
          ))}
        </div>
      </div>
      {past && (
        <input className={`${input} w-full`} placeholder="How did it go? Score or a short note" value={e.result} onChange={(x) => set({ result: x.target.value })} />
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button variant="primary" onClick={save}>
          {initial.id ? "Save" : "Add"}
        </Button>
      </div>
    </Card>
  );
}

function ExamRow({ e, onEdit }: { e: Exam; onEdit: () => void }) {
  const { view, confirm, toast } = useApp();
  const course = view?.courses.find((c) => c.id === e.courseId);
  const today = localDate();
  const days = daysBetween(today, e.date);
  const soon = days >= 0 && days <= 3;
  const remove = async () => {
    if (!(await confirm({ title: `Delete “${e.title}”?`, body: "Its reminders are cancelled too.", confirm: "Delete", danger: true }))) return;
    await api.deleteExam(e.id).catch((x) => toast(String(x), "error"));
  };
  return (
    <div className="group flex items-start gap-4 rounded-lg px-3 py-2.5 hover:bg-paper">
      <div className="w-[64px] shrink-0 text-center">
        <div className="font-serif text-[20px] leading-none font-semibold tabular">{fmtDate(e.date, { day: "numeric" })}</div>
        <div className="mt-0.5 text-[11.5px] text-ink-3 uppercase">{fmtDate(e.date, { month: "short" })}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[14px] font-medium">{e.title}</span>
          <Badge tone={e.kind === "exam" ? "danger" : e.kind === "quiz" ? "amber" : "neutral"}>{KINDS.find((k) => k.k === e.kind)?.label}</Badge>
        </div>
        <div className="mt-0.5 text-[12.5px] text-ink-3">
          {fmtDate(e.date, { weekday: "long" })}
          {e.time && `, ${e.time}`}
          {course && ` · ${course.title}`}
          {e.remind.length === 0 && " · no reminders"}
        </div>
        {e.notes && <div className="mt-1 text-[12.5px] whitespace-pre-wrap text-ink-2">{e.notes}</div>}
        {e.result && <div className="mt-1 text-[12.5px] text-ink-2">Result: {e.result}</div>}
      </div>
      <div className={`shrink-0 pt-0.5 text-[12.5px] tabular ${soon ? "font-medium text-amber" : "text-ink-3"}`}>{countdown(e.date, today)}</div>
      <div className="flex shrink-0 gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
        <button onClick={onEdit} aria-label="Edit" className="grid h-6 w-6 place-items-center rounded text-ink-3 hover:bg-sunken hover:text-accent">
          <Icon name="note" size={13} />
        </button>
        <button onClick={remove} aria-label="Delete" className="grid h-6 w-6 place-items-center rounded text-ink-3 hover:bg-sunken hover:text-danger">
          <Icon name="close" size={13} />
        </button>
      </div>
    </div>
  );
}

export function Exams() {
  const exams = useExams();
  const [editing, setEditing] = useState<Exam | null>(null);
  const today = localDate();
  if (!exams) return null;
  const upcoming = exams.filter((e) => e.date >= today);
  const past = exams.filter((e) => e.date < today).reverse();
  const form = (e: Exam) => <ExamForm key={e.id} initial={e} onDone={() => setEditing(null)} />;
  return (
    <>
      <PageHeader
        title="Exams & quizzes"
        sub="Keep your test dates here and Studybell reminds you ahead of time."
        right={
          !editing && (
            <Button variant="primary" icon="clock" onClick={() => setEditing(blank())}>
              Add a date
            </Button>
          )
        }
      />
      <div className="max-w-[760px] space-y-6">
        {editing?.id === 0 && form(editing)}
        {upcoming.length === 0 && !editing && (
          <Mascot mood="curious" size={64}>
            Nothing scheduled. Got an exam, quiz or deadline coming up? Add it and I'll remind you a week, a day and on the morning of.
          </Mascot>
        )}
        {upcoming.length > 0 && (
          <section>
            <Eyebrow className="mb-2">Coming up</Eyebrow>
            <Card className="p-1.5">{upcoming.map((e) => (editing?.id === e.id ? <div key={e.id} className="p-1.5">{form(editing)}</div> : <ExamRow key={e.id} e={e} onEdit={() => setEditing(e)} />))}</Card>
          </section>
        )}
        {past.length > 0 && (
          <section>
            <Eyebrow className="mb-2">Past</Eyebrow>
            <Card className="p-1.5 opacity-80">{past.map((e) => (editing?.id === e.id ? <div key={e.id} className="p-1.5">{form(editing)}</div> : <ExamRow key={e.id} e={e} onEdit={() => setEditing(e)} />))}</Card>
          </section>
        )}
      </div>
    </>
  );
}

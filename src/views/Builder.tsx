import { useEffect, useMemo, useState, type DragEvent } from "react";
import { api, type ImportResult } from "../lib/api";
import { useApp } from "../lib/store";
import {
  autoFocus,
  autoSchedule,
  emptyPlan,
  fromPlanJson,
  parseChapterLines,
  randId,
  refKey,
  slug,
  toPlanJson,
  uniqueId,
  weekMinutes,
  type BCourse,
  type BPlan,
  type BWeek,
  type TT,
} from "../lib/builder";
import { fmtDuration, fmtRange } from "../lib/format";
import { Badge, Button, Card, Eyebrow, Icon, PageHeader } from "../components/ui";
import { Mascot } from "../components/Mascot";
import { ImportReport } from "./Settings";

const field = "rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13.5px] text-ink outline-none placeholder:text-ink-3 focus:border-line-strong";
const input = `w-full ${field}`;
const STEPS = ["Basics", "Courses", "Schedule", "Review"] as const;
type Step = (typeof STEPS)[number];

const addDays = (iso: string, n: number) => {
  const d = new Date(iso + "T00:00");
  d.setDate(d.getDate() + n);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12.5px] font-medium text-ink-2">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11.5px] text-ink-3">{hint}</span>}
    </label>
  );
}

// ---------------------------------------------------------------- step 1

function TitledList({ label, items, onChange, placeholder }: { label: string; items: TT[]; onChange: (v: TT[]) => void; placeholder: string }) {
  return (
    <div>
      <Eyebrow className="mb-2">{label}</Eyebrow>
      <div className="space-y-2">
        {items.map((r, i) => (
          <div key={i} className="flex gap-2">
            <input className={`${field} w-[200px] shrink-0`} value={r.title} placeholder="Title" onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
            <input className={input} value={r.text} placeholder="Details" onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
            <button className="px-1 text-ink-3 hover:text-danger" aria-label="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))}>
              <Icon name="close" size={14} />
            </button>
          </div>
        ))}
        <button className="text-[12.5px] text-accent hover:underline" onClick={() => onChange([...items, { title: "", text: "" }])}>
          + {placeholder}
        </button>
      </div>
    </div>
  );
}

function Basics({ b, set }: { b: BPlan; set: (p: Partial<BPlan>) => void }) {
  return (
    <div className="max-w-[640px] space-y-5">
      <Field label="What are you learning?">
        <input autoFocus className={input} value={b.title} placeholder="e.g. Learn Python for data analysis" onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <Field label="Subtitle (optional)">
        <input className={input} value={b.subtitle} placeholder="A one-line goal" onChange={(e) => set({ subtitle: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Start date" hint="Week 1 starts on this day.">
          <input type="date" className={input} value={b.startDate} onChange={(e) => e.target.value && set({ startDate: e.target.value })} />
        </Field>
        <Field label="Hours per week" hint="Used to spread chapters across weeks.">
          <input
            type="number"
            min={1}
            max={80}
            className={input}
            value={b.hoursPerWeek ?? ""}
            onChange={(e) => set({ hoursPerWeek: e.target.value ? Math.max(1, Number(e.target.value)) : null })}
          />
        </Field>
      </div>
      <TitledList label="Ground rules (optional)" items={b.rules} onChange={(rules) => set({ rules })} placeholder="Add a rule, e.g. “Type every line yourself”" />
      <TitledList label="Notes (optional)" items={b.notes} onChange={(notes) => set({ notes })} placeholder="Add a note, e.g. cost or hardware" />
    </div>
  );
}

// ---------------------------------------------------------------- step 2

function CourseCard({ c, update, remove, b }: { c: BCourse; update: (c: BCourse) => void; remove: () => void; b: BPlan }) {
  const [paste, setPaste] = useState("");
  const [open, setOpen] = useState(c.chapters.length === 0);
  const preview = useMemo(() => parseChapterLines(paste), [paste]);
  const total = c.chapters.reduce((a, x) => a + (x.minutes ?? 0), 0);

  const addChapters = () => {
    const taken = new Set(b.courses.flatMap((x) => x.chapters.map((ch) => ch.id)));
    const base = c.chapters.length;
    const added = preview.map((p, i) => ({ id: uniqueId(`${c.id}-${base + i + 1}`, taken), title: p.title, minutes: p.minutes, url: p.url }));
    update({ ...c, chapters: [...c.chapters, ...added] });
    setPaste("");
  };
  const setCh = (i: number, p: Partial<BCourse["chapters"][number]>) => update({ ...c, chapters: c.chapters.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= c.chapters.length) return;
    const list = [...c.chapters];
    [list[i], list[j]] = [list[j], list[i]];
    update({ ...c, chapters: list });
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex items-start gap-3 p-4">
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
          <input className={`${input} col-span-2 font-medium`} value={c.title} placeholder="Course title" onChange={(e) => update({ ...c, title: e.target.value })} />
          <input className={input} value={c.provider} placeholder="Provider (YouTube, Coursera…)" onChange={(e) => update({ ...c, provider: e.target.value })} />
          <input className={input} value={c.url} placeholder="Course link (optional)" onChange={(e) => update({ ...c, url: e.target.value })} />
          <div className="col-span-2 flex gap-5 text-[12.5px] text-ink-2">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={c.certificate} onChange={(e) => update({ ...c, certificate: e.target.checked })} /> Has a certificate
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={c.optional} onChange={(e) => update({ ...c, optional: e.target.checked })} /> Optional course
            </label>
          </div>
        </div>
        <button className="text-ink-3 hover:text-danger" aria-label="Remove course" title="Remove course" onClick={remove}>
          <Icon name="close" size={16} />
        </button>
      </div>
      <button className="flex w-full items-center gap-2 border-t border-line bg-paper/60 px-4 py-2 text-left text-[12.5px]" onClick={() => setOpen(!open)}>
        <Icon name="chevron" size={13} className={`text-ink-3 transition-transform ${open ? "rotate-90" : ""}`} />
        <span className="font-medium">{c.chapters.length} chapters</span>
        {total > 0 && <span className="text-ink-3">· {fmtDuration(total)}</span>}
      </button>
      {open && (
        <div className="border-t border-line p-4">
          {c.chapters.length > 0 && (
            <div className="mb-4 space-y-1.5">
              {c.chapters.map((ch, i) => (
                <div key={ch.id} className="group flex items-center gap-2">
                  <span className="w-6 text-right text-[11.5px] text-ink-3 tabular">{i + 1}</span>
                  <input className={`${field} min-w-0 flex-1 py-1`} value={ch.title} onChange={(e) => setCh(i, { title: e.target.value })} />
                  <input
                    className={`${field} w-[64px] shrink-0 py-1 text-right`}
                    value={ch.minutes ?? ""}
                    placeholder="min"
                    title="Minutes"
                    onChange={(e) => setCh(i, { minutes: e.target.value ? Math.max(0, Number(e.target.value.replace(/\D/g, ""))) || null : null })}
                  />
                  <input className={`${field} w-[160px] shrink-0 py-1`} value={ch.url} placeholder="link" onChange={(e) => setCh(i, { url: e.target.value })} />
                  <div className="flex opacity-40 group-hover:opacity-100">
                    <button className="px-0.5 text-ink-3 hover:text-ink" aria-label="Move up" onClick={() => move(i, -1)}>
                      <Icon name="chevron" size={13} className="-rotate-90" />
                    </button>
                    <button className="px-0.5 text-ink-3 hover:text-ink" aria-label="Move down" onClick={() => move(i, 1)}>
                      <Icon name="chevron" size={13} className="rotate-90" />
                    </button>
                    <button className="px-0.5 text-ink-3 hover:text-danger" aria-label="Remove chapter" onClick={() => update({ ...c, chapters: c.chapters.filter((_, j) => j !== i) })}>
                      <Icon name="close" size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <Field label="Add chapters, one per line" hint="Optional: add a duration and link with “|”, e.g.  Intro to vectors | 45m | https://…   Durations like 1h20m, 90, or 1:05 all work.">
            <textarea className={`${input} font-mono text-[12.5px]`} rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"Lesson 1: Variables | 30m\nLesson 2: Loops | 45m\nLesson 3: Functions"} />
          </Field>
          {preview.length > 0 && (
            <div className="mt-2 flex items-center gap-3">
              <Button variant="primary" onClick={addChapters}>
                Add {preview.length} chapter{preview.length === 1 ? "" : "s"}
              </Button>
              <span className="text-[12px] text-ink-3">{fmtDuration(preview.reduce((a, p) => a + (p.minutes ?? 0), 0)) || "no durations"}</span>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function Courses({ b, set }: { b: BPlan; set: (p: Partial<BPlan>) => void }) {
  const add = () => {
    const taken = new Set(b.courses.map((c) => c.id));
    const id = uniqueId(`course-${b.courses.length + 1}`, taken);
    set({ courses: [...b.courses, { id, title: "", provider: "", url: "", certificate: false, optional: false, chapters: [] }] });
  };
  return (
    <div className="max-w-[760px] space-y-4">
      {b.courses.length === 0 && (
        <Mascot mood="curious" size={64}>
          Add the courses, books or playlists you'll learn from, then paste their chapters or lessons. Rough is fine; you can edit later.
        </Mascot>
      )}
      {b.courses.map((c, i) => (
        <CourseCard
          key={c.id}
          c={c}
          b={b}
          update={(nc) => set({ courses: b.courses.map((x, j) => (j === i ? nc : x)) })}
          remove={() => {
            const gone = new Set(c.chapters.map((ch) => refKey(c.id, ch.id)));
            set({ courses: b.courses.filter((_, j) => j !== i), weeks: b.weeks.map((w) => ({ ...w, refs: w.refs.filter((k) => !gone.has(k)) })) });
          }}
        />
      ))}
      <Button icon="courses" onClick={add}>
        Add a course
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- step 3

function Schedule({ b, set }: { b: BPlan; set: (p: Partial<BPlan>) => void }) {
  const [mode, setMode] = useState<"hours" | "count">("hours");
  const [perWeek, setPerWeek] = useState(3);
  const [picked, setPicked] = useState<string | null>(null);
  const [taskDraft, setTaskDraft] = useState<Record<number, string>>({});

  const chapters = useMemo(() => {
    const m = new Map<string, { course: BCourse; title: string; minutes: number | null }>();
    for (const c of b.courses) for (const ch of c.chapters) m.set(refKey(c.id, ch.id), { course: c, title: ch.title, minutes: ch.minutes });
    return m;
  }, [b.courses]);
  const scheduled = new Set(b.weeks.flatMap((w) => w.refs));
  const unscheduled = [...chapters.keys()].filter((k) => !scheduled.has(k));
  const budget = (b.hoursPerWeek ?? 0) * 60;

  const setWeeks = (weeks: BWeek[]) => set({ weeks });
  const placeIn = (k: string, wi: number) => setWeeks(b.weeks.map((w, i) => ({ ...w, refs: i === wi ? [...w.refs.filter((x) => x !== k), k] : w.refs.filter((x) => x !== k) })));
  const unplace = (k: string) => setWeeks(b.weeks.map((w) => ({ ...w, refs: w.refs.filter((x) => x !== k) })));
  const setWeek = (wi: number, p: Partial<BWeek>) => setWeeks(b.weeks.map((w, i) => (i === wi ? { ...w, ...p } : w)));

  const drop = (wi: number | null) => (e: DragEvent) => {
    e.preventDefault();
    const k = e.dataTransfer.getData("text/plain");
    if (!k) return;
    if (wi == null) unplace(k);
    else placeIn(k, wi);
  };

  const Chip = ({ k, inWeek }: { k: string; inWeek?: boolean }) => {
    const c = chapters.get(k);
    if (!c) return null;
    return (
      <div
        draggable
        onDragStart={(e) => e.dataTransfer.setData("text/plain", k)}
        onClick={() => setPicked(picked === k ? null : k)}
        className={`group flex cursor-grab items-center gap-2 rounded-md border px-2 py-1 text-[12.5px] active:cursor-grabbing ${
          picked === k ? "border-accent bg-accent-soft" : "border-line bg-surface hover:border-line-strong"
        }`}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[10.5px] text-ink-3">{c.course.title || "Course"}</span>
          <span className="block truncate">{c.title}</span>
        </span>
        {c.minutes ? <span className="shrink-0 text-[11px] text-ink-3 tabular">{fmtDuration(c.minutes)}</span> : null}
        {inWeek && (
          <button
            aria-label="Unschedule"
            onClick={(e) => {
              e.stopPropagation();
              unplace(k);
            }}
            className="shrink-0 text-ink-3 opacity-0 group-hover:opacity-100 hover:text-danger"
          >
            <Icon name="close" size={12} />
          </button>
        )}
      </div>
    );
  };

  if (!chapters.size)
    return (
      <Mascot mood="curious" size={64}>
        Add some chapters in the Courses step first, then I'll help you spread them across weeks.
      </Mascot>
    );

  return (
    <div className="grid grid-cols-[250px_minmax(0,1fr)] gap-6">
      <aside className="sticky top-4 self-start">
        <Card className="p-3">
          <Eyebrow className="mb-2">Auto-schedule</Eyebrow>
          <div className="mb-2 flex gap-1 rounded-md bg-sunken p-0.5 text-[12px]">
            {(
              [
                ["hours", "By hours"],
                ["count", "By count"],
              ] as const
            ).map(([k, l]) => (
              <button key={k} onClick={() => setMode(k)} className={`flex-1 rounded px-2 py-1 ${mode === k ? "bg-surface font-medium shadow-sm" : "text-ink-2"}`}>
                {l}
              </button>
            ))}
          </div>
          {mode === "hours" ? (
            <p className="mb-2 text-[12px] text-ink-2">
              Fill each week up to <b>{b.hoursPerWeek ?? 5} h</b> (set in Basics). Chapters without a duration count as 1 h.
            </p>
          ) : (
            <label className="mb-2 flex items-center gap-2 text-[12px] text-ink-2">
              <input type="number" min={1} max={20} value={perWeek} onChange={(e) => setPerWeek(Math.max(1, Number(e.target.value) || 1))} className={`${field} w-16 py-1`} /> chapters per week
            </label>
          )}
          <Button
            variant="primary"
            className="w-full justify-center"
            onClick={() => setWeeks(autoSchedule(b, mode === "hours" ? { kind: "hours", hours: b.hoursPerWeek ?? 5 } : { kind: "count", perWeek }))}
          >
            Spread all chapters
          </Button>
        </Card>
        <Card className="mt-4 p-3" >
          <div onDragOver={(e) => e.preventDefault()} onDrop={drop(null)}>
            <Eyebrow className="mb-2">Unscheduled · {unscheduled.length}</Eyebrow>
            <div className="max-h-[48vh] space-y-1.5 overflow-auto">
              {unscheduled.map((k) => (
                <Chip key={k} k={k} />
              ))}
              {!unscheduled.length && <p className="py-3 text-center text-[12px] text-ink-3">Everything is scheduled.</p>}
            </div>
            <p className="mt-2 text-[11px] text-ink-3">Drag a chapter onto a week, or click it and then “Place here”.</p>
          </div>
        </Card>
      </aside>

      <div className="min-w-0">
        {b.weeks.length === 0 && (
          <Mascot mood="happy" size={56} className="mb-4">
            Press “Spread all chapters” and I'll lay out the weeks. Then drag things around until it feels right.
          </Mascot>
        )}
        <div className="space-y-3">
          {b.weeks.map((w, wi) => {
            const start = addDays(b.startDate, wi * 7);
            const month = new Date(start + "T00:00").toLocaleDateString(undefined, { month: "long", year: "numeric" });
            const prevMonth = wi > 0 ? new Date(addDays(b.startDate, (wi - 1) * 7) + "T00:00").toLocaleDateString(undefined, { month: "long", year: "numeric" }) : null;
            const mins = weekMinutes(w, b);
            const over = budget > 0 && mins > budget * 1.15;
            return (
              <div key={wi}>
                {month !== prevMonth && <div className="mt-3 mb-2 font-serif text-[15px] font-semibold text-ink-2">{month}</div>}
                {(wi === 0 || w.phase) && (
                  <div className="mb-2 flex items-center gap-2 rounded-lg bg-accent-soft/60 px-3 py-1.5">
                    <Icon name="plan" size={14} className="text-accent" />
                    <input
                      className="min-w-0 flex-1 bg-transparent text-[13px] font-medium text-accent outline-none"
                      value={w.phase?.title ?? "Phase 1"}
                      onChange={(e) => setWeek(wi, { phase: { id: w.phase?.id || slug(e.target.value, "phase"), optional: !!w.phase?.optional, title: e.target.value } })}
                    />
                    <label className="flex items-center gap-1 text-[11.5px] text-ink-2">
                      <input type="checkbox" checked={!!w.phase?.optional} onChange={(e) => setWeek(wi, { phase: { id: w.phase?.id || "phase-1", title: w.phase?.title ?? "Phase 1", optional: e.target.checked } })} /> optional
                    </label>
                    {wi > 0 && (
                      <button className="text-[11.5px] text-ink-3 hover:text-danger" onClick={() => setWeek(wi, { phase: undefined })}>
                        Merge into previous
                      </button>
                    )}
                  </div>
                )}
                <div className="rounded-xl border border-line bg-surface p-3" onDragOver={(e) => e.preventDefault()} onDrop={drop(wi)}>
                  <div className="mb-2 flex items-center gap-2">
                    <span className="font-serif text-[14.5px] font-semibold">Week {wi + 1}</span>
                    <span className="text-[12px] text-ink-3 tabular">{fmtRange(start, addDays(start, 6))}</span>
                    {mins > 0 && <span className={`text-[11.5px] tabular ${over ? "text-amber" : "text-ink-3"}`}>· {fmtDuration(mins)}{over ? " (heavy)" : ""}</span>}
                    <span className="ml-auto flex items-center gap-2">
                      {picked && !w.refs.includes(picked) && (
                        <button className="rounded bg-accent px-2 py-0.5 text-[11.5px] font-medium text-accent-ink" onClick={() => (placeIn(picked, wi), setPicked(null))}>
                          Place here
                        </button>
                      )}
                      {wi > 0 && !w.phase && (
                        <button className="text-[11.5px] text-ink-3 hover:text-accent" onClick={() => setWeek(wi, { phase: { id: "", title: `Phase ${b.weeks.slice(0, wi + 1).filter((x, i) => i === 0 || x.phase).length + 1}`, optional: false } })}>
                          New phase here
                        </button>
                      )}
                      {!w.refs.length && !w.tasks.length && (
                        <button className="text-ink-3 hover:text-danger" aria-label="Delete week" title="Delete week" onClick={() => setWeeks(b.weeks.filter((_, i) => i !== wi))}>
                          <Icon name="close" size={14} />
                        </button>
                      )}
                    </span>
                  </div>
                  <input className={`${input} mb-2 py-1 text-[13px]`} value={w.focus} placeholder={`Focus: ${autoFocus(w, b)}`} onChange={(e) => setWeek(wi, { focus: e.target.value })} />
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {w.refs.map((k) => (
                      <Chip key={k} k={k} inWeek />
                    ))}
                    {!w.refs.length && <div className="rounded-md border border-dashed border-line px-2 py-2 text-center text-[12px] text-ink-3 sm:col-span-2">Drop chapters here</div>}
                  </div>
                  <div className="mt-2 space-y-1">
                    {w.tasks.map((t) => (
                      <div key={t.id} className="flex items-center gap-2 text-[13px]">
                        <span className="h-3.5 w-3.5 shrink-0 rounded-[4px] border border-line-strong" />
                        <input className="min-w-0 flex-1 bg-transparent outline-none" value={t.text} onChange={(e) => setWeek(wi, { tasks: w.tasks.map((x) => (x.id === t.id ? { ...x, text: e.target.value } : x)) })} />
                        <button className="text-ink-3 hover:text-danger" aria-label="Remove task" onClick={() => setWeek(wi, { tasks: w.tasks.filter((x) => x.id !== t.id) })}>
                          <Icon name="close" size={12} />
                        </button>
                      </div>
                    ))}
                    <input
                      className="w-full bg-transparent py-0.5 text-[12.5px] outline-none placeholder:text-ink-3"
                      placeholder="+ Add a task (press Enter)"
                      value={taskDraft[wi] ?? ""}
                      onChange={(e) => setTaskDraft({ ...taskDraft, [wi]: e.target.value })}
                      onKeyDown={(e) => {
                        const text = (taskDraft[wi] ?? "").trim();
                        if (e.key === "Enter" && text) {
                          const taken = new Set(b.weeks.flatMap((x) => x.tasks.map((t) => t.id)));
                          setWeek(wi, { tasks: [...w.tasks, { id: uniqueId(randId(`w${wi + 1}`), taken), text }] });
                          setTaskDraft({ ...taskDraft, [wi]: "" });
                        }
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {b.weeks.length > 0 && (
          <Button className="mt-4" onClick={() => setWeeks([...b.weeks, { focus: "", refs: [], tasks: [] }])}>
            Add a week
          </Button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- step 4

function problems(b: BPlan) {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!b.title.trim()) errors.push("Give the plan a title (Basics).");
  if (!b.courses.length) errors.push("Add at least one course (Courses).");
  b.courses.forEach((c) => {
    if (!c.title.trim()) errors.push("A course has no title (Courses).");
    if (!c.chapters.length) errors.push(`“${c.title || "Untitled course"}” has no chapters.`);
  });
  if (!b.weeks.length) errors.push("Schedule at least one week (Schedule).");
  const scheduled = new Set(b.weeks.flatMap((w) => w.refs));
  const un = b.courses.flatMap((c) => c.chapters.filter((ch) => !scheduled.has(refKey(c.id, ch.id))));
  if (un.length) warnings.push(`${un.length} chapter${un.length === 1 ? " is" : "s are"} not scheduled in any week.`);
  const empty = b.weeks.filter((w) => !w.refs.length && !w.tasks.length).length;
  if (empty) warnings.push(`${empty} week${empty === 1 ? " has" : "s have"} nothing in it.`);
  return { errors, warnings };
}

function Review({ b, mode }: { b: BPlan; mode: "new" | "edit" }) {
  const { errors, warnings } = problems(b);
  const chapters = b.courses.reduce((a, c) => a + c.chapters.length, 0);
  const tasks = b.weeks.reduce((a, w) => a + w.tasks.length, 0);
  const minutes = b.courses.reduce((a, c) => a + c.chapters.reduce((x, ch) => x + (ch.minutes ?? 0), 0), 0);
  const end = addDays(b.startDate, b.weeks.length * 7 - 1);
  return (
    <div className="max-w-[640px] space-y-5">
      <Mascot mood={errors.length ? "worried" : "cheer"} size={72}>
        {errors.length ? "Almost there! A few things need fixing first." : mode === "edit" ? "Looks good! Saving keeps all your progress and notes." : "Looks great! Ready when you are."}
      </Mascot>
      <div className="grid grid-cols-4 gap-3">
        {[
          [b.weeks.length, "weeks"],
          [b.courses.length, "courses"],
          [chapters, "chapters"],
          [tasks, "tasks"],
        ].map(([n, l]) => (
          <Card key={l as string} className="p-3 text-center">
            <div className="font-serif text-[24px] font-semibold tabular">{n}</div>
            <div className="text-[12px] text-ink-3">{l}</div>
          </Card>
        ))}
      </div>
      <p className="text-[13px] text-ink-2">
        {b.title || "Untitled"} runs {fmtRange(b.startDate, end)}
        {minutes ? ` · about ${fmtDuration(minutes)} of content` : ""}.
      </p>
      {(errors.length > 0 || warnings.length > 0) && (
        <ul className="space-y-1 text-[13px]">
          {errors.map((e) => (
            <li key={e} className="text-danger">
              • {e}
            </li>
          ))}
          {warnings.map((w) => (
            <li key={w} className="text-amber">
              • {w}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- shell

export function Builder({ mode }: { mode: "new" | "edit" }) {
  const { go, toast, refresh, confirm, view } = useApp();
  const [b, setB] = useState<BPlan | null>(mode === "new" ? emptyPlan() : null);
  const [step, setStep] = useState<Step>(mode === "edit" ? "Schedule" : "Basics");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (mode !== "edit") return;
    api.planJson().then((j) => (j ? setB(fromPlanJson(j)) : (toast("No active plan to edit", "error"), go({ name: "settings" }))));
  }, [mode, toast, go]);

  if (!b) return null;
  const set = (p: Partial<BPlan>) => {
    setB({ ...b, ...p });
    setDirty(true);
  };
  const { errors } = problems(b);

  const save = async () => {
    setSaving(true);
    try {
      const plan = { ...b };
      if (!plan.id) {
        const taken = new Set<string>();
        plan.id = uniqueId(slug(plan.title, "plan") + "-" + Math.random().toString(36).slice(2, 6), taken);
      }
      const r = await api.savePlanJson(JSON.stringify(toPlanJson(plan)));
      setResult(r);
      if (r.ok) {
        setDirty(false);
        toast(r.updated ? "Plan updated. Your progress is kept." : "Plan created!");
        await refresh();
        go({ name: "today" });
      }
    } catch (e) {
      toast(String(e), "error");
    } finally {
      setSaving(false);
    }
  };

  const leave = async () => {
    if (dirty && !(await confirm({ title: "Leave the builder?", body: "Your unsaved changes will be lost.", confirm: "Leave" }))) return;
    go(view ? { name: "plan" } : { name: "today" });
  };

  const idx = STEPS.indexOf(step);
  return (
    <>
      <PageHeader
        eyebrow={mode === "edit" ? "Edit plan" : "New plan"}
        title={b.title || (mode === "edit" ? "Edit plan" : "Build your plan")}
        sub={mode === "edit" ? "Changes keep your progress: chapters and tasks are matched by their ids." : "Four quick steps. You can always come back and edit."}
        right={
          <Button variant="ghost" onClick={leave}>
            Cancel
          </Button>
        }
      />
      <nav className="mb-7 flex gap-1 border-b border-line" aria-label="Builder steps">
        {STEPS.map((s, i) => (
          <button
            key={s}
            onClick={() => setStep(s)}
            aria-current={s === step ? "step" : undefined}
            className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-[13.5px] ${s === step ? "border-accent font-medium text-ink" : "border-transparent text-ink-3 hover:text-ink"}`}
          >
            <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] tabular ${i < idx ? "bg-accent text-accent-ink" : s === step ? "bg-accent-soft text-accent" : "bg-sunken"}`}>
              {i < idx ? <Icon name="check" size={11} /> : i + 1}
            </span>
            {s}
            {s === "Schedule" && b.weeks.length > 0 && <Badge>{b.weeks.length} wk</Badge>}
          </button>
        ))}
      </nav>

      {step === "Basics" && <Basics b={b} set={set} />}
      {step === "Courses" && <Courses b={b} set={set} />}
      {step === "Schedule" && <Schedule b={b} set={set} />}
      {step === "Review" && <Review b={b} mode={mode} />}

      {result && !result.ok && <ImportReport r={result} onClose={() => setResult(null)} />}

      <div className="mt-8 flex items-center gap-2 border-t border-line pt-5">
        {idx > 0 && <Button onClick={() => setStep(STEPS[idx - 1])}>Back</Button>}
        {idx < STEPS.length - 1 ? (
          <Button
            variant="primary"
            onClick={() => {
              const next = STEPS[idx + 1];
              if (next === "Schedule" && !b.weeks.length && b.courses.some((c) => c.chapters.length)) set({ weeks: autoSchedule(b, { kind: "hours", hours: b.hoursPerWeek ?? 5 }) });
              setStep(next);
            }}
            disabled={step === "Basics" && !b.title.trim()}
          >
            Next: {STEPS[idx + 1]}
          </Button>
        ) : (
          <Button variant="primary" icon="check" disabled={!!errors.length || saving} onClick={save}>
            {mode === "edit" ? "Save changes" : "Create plan"}
          </Button>
        )}
        {mode === "edit" && step !== "Review" && (
          <Button variant="ghost" className="ml-auto" disabled={!!errors.length || saving || !dirty} onClick={save}>
            Save now
          </Button>
        )}
      </div>
    </>
  );
}

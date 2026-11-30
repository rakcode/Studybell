import { useEffect, useRef, useState } from "react";
import type { PhaseView, PlanView, WeekView } from "../lib/api";
import { useApp } from "../lib/store";
import { displayWeek, isOverdue, phaseProgress, planStatus, weekItems } from "../lib/plan";
import { fmtRange } from "../lib/format";
import { Badge, Button, Card, Eyebrow, Icon, PageHeader, Progress } from "../components/ui";
import { ChapterRow, TaskRow } from "../components/items";

function RulesPanel({ v }: { v: PlanView }) {
  const [open, setOpen] = useState(false);
  if (!v.groundRules.length && !v.notes.length) return null;
  return (
    <Card className="mb-8">
      <button className="flex w-full items-center justify-between px-5 py-3.5 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="text-[13.5px] font-medium">
          Ground rules & notes
          <span className="ml-2 text-ink-3">
            {v.groundRules.length} rules · {v.notes.length} notes
          </span>
        </span>
        <Icon name="chevron" className={`text-ink-3 transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="grid gap-6 border-t border-line px-5 py-4 md:grid-cols-2">
          {[
            ["Ground rules", v.groundRules],
            ["Notes", v.notes],
          ].map(([label, list]) =>
            (list as PlanView["notes"]).length ? (
              <div key={label as string}>
                <Eyebrow className="mb-2">{label as string}</Eyebrow>
                <ol className="space-y-3">
                  {(list as PlanView["notes"]).map((r, i) => (
                    <li key={i} className="selectable">
                      <div className="text-[13.5px] font-medium">{r.title}</div>
                      <div className="text-[13px] leading-relaxed text-ink-2">{r.text}</div>
                    </li>
                  ))}
                </ol>
              </div>
            ) : null,
          )}
        </div>
      )}
    </Card>
  );
}

function WeekBlock({ week, current, today }: { week: WeekView; current: boolean; today: string }) {
  const { lookup } = useApp();
  const items = weekItems(week, lookup);
  const overdue = isOverdue(week, today, lookup);
  const complete = items.total > 0 && items.done === items.total;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (current) ref.current?.scrollIntoView({ block: "center" });
  }, [current]);
  return (
    <div
      ref={ref}
      className={`rounded-xl border bg-surface p-4 transition-colors ${current ? "border-accent shadow-[0_0_0_3px_var(--accent-soft)]" : "border-line"}`}
    >
      <div className="mb-1 flex items-center gap-2">
        <span className={`font-serif text-[15px] font-semibold tabular ${current ? "text-accent" : ""}`}>Week {week.week}</span>
        <span className="text-[12px] text-ink-3 tabular">{fmtRange(week.startDate, week.endDate)}</span>
        <span className="ml-auto flex items-center gap-1.5">
          {current && <Badge tone="accent">This week</Badge>}
          {overdue && <Badge tone="amber">Overdue</Badge>}
          {complete && <Icon name="check" size={15} className="text-accent" />}
          <span className="text-[12px] text-ink-3 tabular">
            {items.done}/{items.total}
          </span>
        </span>
      </div>
      <p className="mb-2 text-[13.5px] text-ink-2">{week.focus}</p>
      <div className="-mx-2">
        {items.chapters.map(({ course, chapter }) => (
          <ChapterRow key={course.id + chapter.id} course={course} chapter={chapter} />
        ))}
        {week.tasks.map((t) => (
          <TaskRow key={t.id} task={t} />
        ))}
      </div>
    </div>
  );
}

function PhaseSection({ phase, currentWeek, today }: { phase: PhaseView; currentWeek: number; today: string }) {
  const { lookup } = useApp();
  const containsCurrent = phase.weeks.some((w) => w.week === currentWeek);
  const lastEnd = phase.weeks.at(-1)!.endDate;
  const [open, setOpen] = useState(containsCurrent || lastEnd >= today);
  const p = phaseProgress(phase, lookup);
  const first = phase.weeks[0].week;
  const last = phase.weeks.at(-1)!.week;
  return (
    <section className="mb-8">
      <button className="mb-3 flex w-full items-center gap-3 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <Icon name="chevron" className={`text-ink-3 transition-transform ${open ? "rotate-90" : ""}`} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="font-serif text-[19px] font-semibold">{phase.title}</h2>
            {phase.optional && <Badge>Optional</Badge>}
          </div>
          {phase.description && <p className="text-[13px] text-ink-2">{phase.description}</p>}
        </div>
        <div className="w-[150px] shrink-0">
          <div className="mb-1 flex justify-between text-[11.5px] text-ink-3 tabular">
            <span>{first === last ? `Week ${first}` : `Weeks ${first}–${last}`}</span>
            <span>
              {p.done}/{p.total}
            </span>
          </div>
          <Progress value={p.done} total={p.total} />
        </div>
      </button>
      {open && (
        <div className="grid gap-3 pl-7 xl:grid-cols-2">
          {phase.weeks.map((w) => (
            <WeekBlock key={w.week} week={w} current={w.week === currentWeek} today={today} />
          ))}
        </div>
      )}
    </section>
  );
}

export function Plan() {
  const { view: v, go } = useApp();
  if (!v) return null;
  const cur = planStatus(v) === "active" ? displayWeek(v) : -1;
  return (
    <>
      <PageHeader eyebrow="Plan" title={v.title} sub={`${v.subtitle ? v.subtitle + " · " : ""}${v.totalWeeks} weeks${v.hoursPerWeek ? ` · ${v.hoursPerWeek} h/week` : ""}`}
        right={
          <Button icon="note" onClick={() => go({ name: "builder", mode: "edit" })}>
            Edit plan
          </Button>
        }
      />
      <RulesPanel v={v} />
      {v.phases.map((p) => (
        <PhaseSection key={p.id} phase={p} currentWeek={cur} today={v.today} />
      ))}
    </>
  );
}

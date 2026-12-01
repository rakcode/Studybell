import { useState } from "react";
import { api, type PlanView, type WeekView } from "../lib/api";
import { useApp } from "../lib/store";
import { allWeeks, displayWeek, phaseProgress, planProgress, planStatus, weekItems } from "../lib/plan";
import { daysBetween, fmtDuration, fmtLongDate, fmtRange } from "../lib/format";
import { Badge, Button, Card, Eyebrow, Icon, PageHeader, Progress } from "../components/ui";
import { ChapterRow, TaskRow, useToggles } from "../components/items";
import { Mascot, MascotSvg, moodFor } from "../components/Mascot";
import { FinishSession, fmtMins, useElapsed } from "../components/Session";
import { Timeline } from "../components/Timeline";
import { openRecall, ordinal } from "../components/Recall";
import { key } from "../lib/plan";
import { KINDS, countdown, useExams } from "./Exams";
import { localDate } from "../lib/format";

function WeekCard({ week, title = "This week" }: { week: WeekView; title?: string }) {
  const { lookup } = useApp();
  const items = weekItems(week, lookup);
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-baseline justify-between">
        <Eyebrow>{title}</Eyebrow>
        <span className="text-[12px] text-ink-3 tabular">
          {items.done}/{items.total}
        </span>
      </div>
      <p className="mb-3 font-serif text-[15px] leading-snug text-ink italic">{week.focus}</p>
      <div className="-mx-2">
        {items.chapters.map(({ course, chapter }) => (
          <ChapterRow key={course.id + chapter.id} course={course} chapter={chapter} />
        ))}
        {week.tasks.map((t) => (
          <TaskRow key={t.id} task={t} />
        ))}
      </div>
    </Card>
  );
}

function FinishModal({ v, onClose }: { v: PlanView; onClose: () => void }) {
  const { refresh, toast, confirm } = useApp();
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/30 p-6" onMouseDown={onClose}>
      <div className="rise flex h-[min(620px,85vh)] w-full max-w-[520px] flex-col rounded-xl border border-line bg-surface p-5 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <Mascot mood="curious" size={56}>
          Nice session! What did you get through? Pick chapters, or a whole course if you finished it.
        </Mascot>
        <div className="mt-4 min-h-0 flex-1">
          <FinishSession
            view={v}
            onFinished={async (s) => {
              onClose();
              await refresh();
              openRecall(); // recall checks for what you just finished
              toast(`Session saved: ${fmtMins(s.minutes ?? 0)}${s.items.length ? `, ${s.items.length} done` : ""}`);
            }}
            onCancel={async () => {
              if (await confirm({ title: "Discard this session?", body: "The session won't appear on your timeline. Notes you wrote are kept." , confirm: "Discard" })) {
                await api.cancelSession();
                onClose();
                refresh();
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}

function SessionCard({ v }: { v: PlanView }) {
  const { lookup, session, toast, refresh, settings } = useApp();
  const t = useToggles();
  const mins = useElapsed(session?.startedAt);
  const [finishing, setFinishing] = useState(false);
  const n = v.nextUp;
  const entry = n ? lookup.get(`${n.courseId}/${n.chapterId}`) : undefined;

  const start = async () => {
    try {
      await api.startSession();
      if (n?.url) api.openUrl(n.url);
      refresh();
    } catch (e) {
      toast(String(e), "error");
    }
  };

  if (session) {
    return (
      <Card className="relative overflow-hidden p-5">
        <div className="absolute inset-y-0 left-0 w-[3px] bg-amber" />
        <div className="flex items-center gap-4">
          <MascotSvg mood="focus" size={64} />
          <div className="min-w-0 flex-1">
            <Eyebrow>Studying now</Eyebrow>
            <div className="mt-0.5 font-serif text-[24px] font-semibold tabular">{fmtMins(mins)}</div>
            <div className="truncate text-[12.5px] text-ink-3">{n ? `${n.courseTitle} · ${n.title}` : "Free study"}</div>
          </div>
          <div className="flex flex-col gap-2">
            <Button variant="primary" icon="check" onClick={() => setFinishing(true)}>
              Done for today
            </Button>
            {settings?.buddy?.mode !== "app" && (
              <Button variant="ghost" onClick={() => api.startSession()}>
                Show buddy
              </Button>
            )}
          </div>
        </div>
        {finishing && <FinishModal v={v} onClose={() => setFinishing(false)} />}
      </Card>
    );
  }

  if (!n) {
    return (
      <Card className="flex items-center gap-4 p-5">
        <MascotSvg mood="cheer" action="clap" size={64} />
        <div className="flex-1">
          <div className="font-serif text-[17px] font-semibold">All caught up</div>
          <div className="text-[13px] text-ink-2">Every chapter scheduled up to this week is done. Tasks or notes next?</div>
        </div>
        <Button onClick={start}>Start a session</Button>
      </Card>
    );
  }

  return (
    <Card className="relative overflow-hidden p-5">
      <div className="absolute inset-y-0 left-0 w-[3px] bg-accent" />
      <div className="flex items-center gap-2">
        <Eyebrow>Next up</Eyebrow>
        {n.overdue && <Badge tone="amber">From week {n.week}</Badge>}
      </div>
      <div className="mt-2 text-[12.5px] text-ink-3">{n.courseTitle}</div>
      <div className="mt-0.5 font-serif text-[21px] leading-snug font-semibold text-balance">{n.title}</div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant="primary" icon="clock" onClick={start}>
          Start session{n.durationMinutes ? ` · ${fmtDuration(n.durationMinutes)}` : ""}
        </Button>
        {n.url && (
          <Button icon="link" onClick={() => api.openUrl(n.url!)}>
            Open link
          </Button>
        )}
        {entry && (
          <Button variant="ghost" icon="check" onClick={() => t.chapter(entry.course, entry.chapter, true)}>
            Mark done
          </Button>
        )}
      </div>
    </Card>
  );
}

function Greeting({ v }: { v: PlanView }) {
  const { lock, session, settings } = useApp();
  const name = lock?.profile?.name;
  const mood = moodFor({ behind: v.behindCount, doneToday: v.doneToday, streak: v.streak, sessionActive: !!session });
  // The streak ran out: there was progress before, but nothing today or yesterday.
  const streakEnded = !session && !v.behindCount && !v.doneToday && !v.streak && planProgress(v).done > 0;
  const msg = session
    ? settings?.buddy?.mode === "app"
      ? "I'll stay quiet while you study. Press Done for today when you finish."
      : "I'll stay quiet while you study. Click me on your desktop to jot notes."
    : v.behindCount >= 6
      ? `${v.behindCount} items are overdue. Let's not let it pile up. One chapter today?`
      : v.behindCount > 0
        ? `You're ${v.behindCount} item${v.behindCount === 1 ? "" : "s"} behind. A short session catches you up.`
        : v.doneToday
          ? `Great work today${name ? `, ${name}` : ""}! That's a ${v.streak}-day streak.`
          : v.streak
            ? `${v.streak}-day streak${name ? `, ${name}` : ""}. Don't break the chain!`
            : streakEnded
              ? `Our streak ended${name ? `, ${name}` : ""}. One small chapter today starts a new one.`
              : `Hi${name ? ` ${name}` : ""}! Ready for today's chapter?`;
  const action = session ? undefined : v.doneToday && !v.behindCount ? "thumbsup" : streakEnded ? "sad" : undefined;
  return (
    <Mascot mood={mood} size={64} action={action}>
      {msg}
    </Mascot>
  );
}

/** Exams and quizzes in the next two weeks. */
function ComingUp() {
  const exams = useExams();
  const { go } = useApp();
  const today = localDate();
  const soon = (exams ?? []).filter((e) => e.date >= today && daysBetween(today, e.date) <= 14).slice(0, 3);
  if (!soon.length) return null;
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-baseline justify-between">
        <Eyebrow>Coming up</Eyebrow>
        <button onClick={() => go({ name: "exams" })} className="text-[12px] text-ink-3 hover:text-accent">
          All dates
        </button>
      </div>
      <div className="space-y-2">
        {soon.map((e) => {
          const d = daysBetween(today, e.date);
          return (
            <div key={e.id} className="flex items-baseline gap-2 text-[13px]">
              <span className="min-w-0 flex-1 truncate">
                {e.title} <span className="text-[11.5px] text-ink-3">{KINDS.find((k) => k.k === e.kind)?.label.toLowerCase()}</span>
              </span>
              <span className={`shrink-0 text-[12px] tabular ${d <= 3 ? "font-medium text-amber" : "text-ink-3"}`}>{countdown(e.date, today)}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** Chapters due for a recall check or review today. */
function RecallCard({ v }: { v: PlanView }) {
  const { lookup } = useApp();
  const due = v.reviews.filter((r) => lookup.has(key(r.courseId, r.chapterId)));
  if (!due.length) return null;
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-baseline justify-between">
        <Eyebrow>Remember it</Eyebrow>
        <span className="text-[12px] text-ink-3 tabular">{due.length} due</span>
      </div>
      <p className="mb-3 text-[12.5px] leading-snug text-ink-2">Recalling from memory is what makes it stick. A minute or two each.</p>
      <div className="mb-3 space-y-1.5">
        {due.slice(0, 4).map((r) => {
          const e = lookup.get(key(r.courseId, r.chapterId))!;
          return (
            <button key={key(r.courseId, r.chapterId)} onClick={() => openRecall([key(r.courseId, r.chapterId)])} className="flex w-full items-baseline gap-2 text-left text-[13px] hover:text-accent">
              <span className="min-w-0 flex-1 truncate">{e.chapter.title}</span>
              <span className={`shrink-0 text-[11.5px] ${r.lastRating === "missed" ? "text-amber" : "text-ink-3"}`}>
                {r.step === 0 && !r.lastRating ? "new" : r.lastRating === "missed" ? "retry" : `${ordinal(r.step + 1)} review`}
              </span>
            </button>
          );
        })}
        {due.length > 4 && <div className="text-[12px] text-ink-3">and {due.length - 4} more</div>}
      </div>
      <Button variant="primary" className="w-full justify-center" onClick={() => openRecall()}>
        Start {due.length === 1 ? "recall" : `${due.length} reviews`}
      </Button>
    </Card>
  );
}

function ProgressPanel({ v, week }: { v: PlanView; week: WeekView }) {
  const { lookup } = useApp();
  const phase = v.phases.find((p) => p.weeks.some((w) => w.week === week.week))!;
  const wk = weekItems(week, lookup);
  const ph = phaseProgress(phase, lookup);
  const pl = planProgress(v);
  const Stat = ({ label, value, total }: { label: string; value: number; total: number }) => (
    <div>
      <div className="flex items-baseline justify-between text-[12.5px]">
        <span className="truncate text-ink-2">{label}</span>
        <span className="tabular">
          {value}
          <span className="text-ink-3">/{total}</span>
        </span>
      </div>
      <Progress value={value} total={total} className="mt-1.5" />
    </div>
  );
  return (
    <Card className="space-y-3.5 p-4">
      <div className="flex items-end justify-between">
        <div>
          <Eyebrow>Plan</Eyebrow>
          <div className="mt-1 font-serif text-[30px] leading-none font-semibold tabular">
            {pl.pct}
            <span className="text-[16px] text-ink-3">%</span>
          </div>
        </div>
        <div className="text-right">
          <div className={`flex items-center justify-end gap-1 font-serif text-[20px] font-semibold tabular ${v.streak ? "text-amber" : "text-ink-3"}`}>
            <Icon name="flame" size={17} />
            {v.streak}
          </div>
          <div className="text-[11.5px] text-ink-3">day streak</div>
        </div>
      </div>
      {v.behindCount > 0 && (
        <div className="flex items-center gap-2 rounded-lg bg-amber-soft px-2.5 py-1.5 text-[12.5px] text-amber">
          <Icon name="bell" size={14} /> {v.behindCount} overdue item{v.behindCount === 1 ? "" : "s"}
        </div>
      )}
      <Stat label="This week" value={wk.done} total={wk.total} />
      <Stat label={phase.title} value={ph.done} total={ph.total} />
      <Stat label="Whole plan" value={pl.done} total={pl.total} />
    </Card>
  );
}

function BeforeStart({ v }: { v: PlanView }) {
  const w1 = v.phases[0].weeks[0];
  const days = daysBetween(v.today, v.startDate);
  return (
    <>
      <PageHeader eyebrow={v.title} title={`Starts in ${days} day${days === 1 ? "" : "s"}`} sub={`Week 1 begins ${fmtLongDate(v.startDate)}.`} />
      <Mascot mood="curious" size={72} className="mb-6">
        Getting ready! Here's a preview of week 1. You can tick things off early if you like.
      </Mascot>
      <div className="max-w-[720px]">
        <WeekCard week={w1} title="Week 1 preview" />
      </div>
    </>
  );
}

function Complete({ v }: { v: PlanView }) {
  const pl = planProgress(v);
  const certs = v.courses.filter((c) => c.earned);
  return (
    <>
      <PageHeader eyebrow={v.title} title="Plan complete" sub={`${v.totalWeeks} weeks, ending ${fmtLongDate(allWeeks(v).at(-1)!.week.endDate)}.`} />
      <Mascot mood="cheer" action="trophy" size={88} className="mb-6">
        You did it! {pl.done} of {pl.total} items and {certs.length} certificate{certs.length === 1 ? "" : "s"}. Export a progress report from Settings to share it.
      </Mascot>
      {v.nextUp && (
        <div className="mb-8 max-w-[720px]">
          <SessionCard v={v} />
        </div>
      )}
      {v.reviews.length > 0 && (
        <div className="mb-8 max-w-[360px]">
          <RecallCard v={v} />
        </div>
      )}
      <Eyebrow className="mb-4">Timeline</Eyebrow>
      <Timeline />
    </>
  );
}

export function Today() {
  const { view: v } = useApp();
  if (!v) return null;
  const status = planStatus(v);
  if (status === "before") return <BeforeStart v={v} />;
  if (status === "after") return <Complete v={v} />;
  const n = displayWeek(v);
  const { phase, week } = allWeeks(v).find((x) => x.week.week === n)!;
  return (
    <>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2">
            {phase.title}
            {phase.optional && <Badge>Optional</Badge>}
          </span>
        }
        title={
          <>
            Week {n} <span className="text-ink-3">of {v.totalWeeks}</span>
          </>
        }
        sub={`${fmtRange(week.startDate, week.endDate)} · ${v.title}`}
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-7">
          <SessionCard v={v} />
          <section>
            <Eyebrow className="mb-4">Timeline</Eyebrow>
            <Timeline />
          </section>
        </div>
        <aside className="space-y-5 lg:sticky lg:top-6 lg:self-start">
          <Greeting v={v} />
          <ComingUp />
          <RecallCard v={v} />
          <ProgressPanel v={v} week={week} />
          <WeekCard week={week} />
        </aside>
      </div>
    </>
  );
}

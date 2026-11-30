import type { ChapterView, CourseView, PlanView, WeekView, PhaseView } from "./api";

export type ChapterLookup = Map<string, { course: CourseView; chapter: ChapterView }>;

export const key = (courseId: string, chapterId: string) => `${courseId}/${chapterId}`;

export function chapterLookup(v: PlanView): ChapterLookup {
  const m: ChapterLookup = new Map();
  for (const course of v.courses) for (const chapter of course.chapters) m.set(key(course.id, chapter.id), { course, chapter });
  return m;
}

export function weekItems(w: WeekView, lookup: ChapterLookup) {
  const chapters = w.chapters.map((r) => lookup.get(key(r.courseId, r.chapterId))).filter((x) => !!x);
  const done = chapters.filter((c) => c.chapter.completedAt).length + w.tasks.filter((t) => t.completedAt).length;
  return { chapters, done, total: chapters.length + w.tasks.length };
}

export function allWeeks(v: PlanView): { phase: PhaseView; week: WeekView }[] {
  return v.phases.flatMap((phase) => phase.weeks.map((week) => ({ phase, week })));
}

export function phaseProgress(p: PhaseView, lookup: ChapterLookup) {
  let done = 0;
  let total = 0;
  for (const w of p.weeks) {
    const x = weekItems(w, lookup);
    done += x.done;
    total += x.total;
  }
  return { done, total };
}

export function planProgress(v: PlanView) {
  const chapters = v.courses.flatMap((c) => c.chapters);
  const tasks = v.phases.flatMap((p) => p.weeks.flatMap((w) => w.tasks));
  const done = chapters.filter((c) => c.completedAt).length + tasks.filter((t) => t.completedAt).length;
  const total = chapters.length + tasks.length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

export function courseProgress(c: CourseView) {
  const done = c.chapters.filter((x) => x.completedAt).length;
  return { done, total: c.chapters.length };
}

export type PlanStatus = "before" | "active" | "after";
export function planStatus(v: PlanView): PlanStatus {
  if (v.currentWeek < 1) return "before";
  if (v.currentWeek > v.totalWeeks) return "after";
  return "active";
}

export function displayWeek(v: PlanView) {
  return Math.min(Math.max(v.currentWeek, 1), v.totalWeeks);
}

export const isOverdue = (w: WeekView, today: string, lookup: ChapterLookup) => {
  if (w.endDate >= today) return false;
  const x = weekItems(w, lookup);
  return x.done < x.total;
};

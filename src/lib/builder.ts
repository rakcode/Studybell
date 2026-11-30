/** Plan builder model: a friendlier shape than the plan JSON, plus conversions. */

export type BChapter = { id: string; title: string; minutes: number | null; url: string };
export type BCourse = { id: string; title: string; provider: string; url: string; certificate: boolean; optional: boolean; chapters: BChapter[] };
export type BPhase = { id: string; title: string; optional: boolean };
export type BWeek = { focus: string; refs: string[]; tasks: { id: string; text: string }[]; phase?: BPhase };
export type TT = { title: string; text: string };
export type BPlan = {
  id: string;
  title: string;
  subtitle: string;
  startDate: string;
  hoursPerWeek: number | null;
  rules: TT[];
  notes: TT[];
  courses: BCourse[];
  weeks: BWeek[];
};

export const refKey = (courseId: string, chapterId: string) => `${courseId}/${chapterId}`;

export function slug(s: string, fallback = "item") {
  const x = s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return /^[a-z0-9]/.test(x) ? x : fallback;
}

export function uniqueId(base: string, taken: Set<string>) {
  let id = base;
  let i = 2;
  while (taken.has(id)) id = `${base}-${i++}`;
  taken.add(id);
  return id;
}

export const randId = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8)}`;

export function nextMonday(from = new Date()) {
  const d = new Date(from);
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7)); // today if Monday
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function emptyPlan(): BPlan {
  return { id: "", title: "", subtitle: "", startDate: nextMonday(), hoursPerWeek: 5, rules: [], notes: [], courses: [], weeks: [] };
}

/** "Title | 45m | https://…" (duration and URL optional, any order after the title). */
export function parseChapterLines(text: string): { title: string; minutes: number | null; url: string }[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split("|").map((p) => p.trim());
      let title = parts[0];
      let minutes: number | null = null;
      let url = "";
      for (const p of parts.slice(1)) {
        if (/^https?:\/\//i.test(p)) url = p;
        else {
          const m = parseDuration(p);
          if (m != null) minutes = m;
        }
      }
      // Also accept "Title (1h 20m)" at the end.
      const tail = title.match(/\s*\(([^)]+)\)\s*$/);
      if (minutes == null && tail) {
        const m = parseDuration(tail[1]);
        if (m != null) {
          minutes = m;
          title = title.slice(0, tail.index).trim();
        }
      }
      // Drop list markers like "- ", "• ", "1. " or "2) " from pasted lists.
      return { title: title.replace(/^(?:[-*•]|\d+[.)])\s+/, "").trim() || line, minutes, url };
    });
}

export function parseDuration(s: string): number | null {
  const t = s.trim().toLowerCase().replace(/\s+/g, "");
  let m = t.match(/^(\d+)h(?:(\d+)m?)?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2] ?? 0);
  m = t.match(/^(\d+)(?:m|min|mins|minutes)?$/);
  if (m) return Number(m[1]);
  m = t.match(/^(\d+):(\d{2})(?::\d{2})?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return null;
}

// ---------------------------------------------------------------- conversions

type PlanJson = {
  schemaVersion: 1;
  plan: { id: string; title: string; subtitle?: string; startDate: string; hoursPerWeek?: number; weekStartsOn?: string };
  groundRules?: TT[];
  notes?: TT[];
  courses: {
    id: string;
    title: string;
    provider?: string;
    url?: string;
    optional?: boolean;
    certificate?: { available?: boolean; type?: string };
    chapters: { id: string; title: string; url?: string; durationMinutes?: number }[];
  }[];
  phases: {
    id: string;
    title: string;
    description?: string;
    optional?: boolean;
    weeks: { week: number; focus: string; chapters?: { courseId: string; chapterId: string }[]; tasks?: { id: string; text: string }[] }[];
  }[];
};

export function fromPlanJson(text: string): BPlan {
  const p = JSON.parse(text) as PlanJson;
  const weeks: BWeek[] = [];
  for (const ph of p.phases) {
    ph.weeks.forEach((w, i) => {
      weeks.push({
        focus: w.focus,
        refs: (w.chapters ?? []).map((r) => refKey(r.courseId, r.chapterId)),
        tasks: (w.tasks ?? []).map((t) => ({ ...t })),
        phase: i === 0 ? { id: ph.id, title: ph.title, optional: !!ph.optional } : undefined,
      });
    });
  }
  const b: BPlan = {
    id: p.plan.id,
    title: p.plan.title,
    subtitle: p.plan.subtitle ?? "",
    startDate: p.plan.startDate,
    hoursPerWeek: p.plan.hoursPerWeek ?? null,
    rules: p.groundRules ?? [],
    notes: p.notes ?? [],
    courses: p.courses.map((c) => ({
      id: c.id,
      title: c.title,
      provider: c.provider ?? "",
      url: c.url ?? "",
      optional: !!c.optional,
      certificate: !!c.certificate?.available,
      chapters: c.chapters.map((ch) => ({ id: ch.id, title: ch.title, minutes: ch.durationMinutes ?? null, url: ch.url ?? "" })),
    })),
    weeks,
  };
  // A focus that was auto-generated stays "auto", so it follows chapter moves.
  for (const w of b.weeks) if (w.focus === autoFocus(w, b)) w.focus = "";
  return b;
}

export function autoFocus(w: BWeek, b: BPlan) {
  const titles = w.refs.map((k) => {
    const [c, ch] = k.split("/");
    const course = b.courses.find((x) => x.id === c);
    return { course: course?.title ?? c, chapter: course?.chapters.find((x) => x.id === ch)?.title ?? ch };
  });
  if (!titles.length) return w.tasks.length ? "Practice and tasks" : "Catch-up week";
  const first = titles[0];
  return titles.length === 1 ? `${first.course}: ${first.chapter}` : `${first.course}: ${first.chapter} + ${titles.length - 1} more`;
}

const isUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());

export function toPlanJson(b: BPlan): PlanJson {
  const phaseIds = new Set<string>();
  const phases: PlanJson["phases"] = [];
  b.weeks.forEach((w, i) => {
    if (i === 0 || w.phase) {
      const ph = w.phase ?? { id: "phase-1", title: "Phase 1", optional: false };
      phases.push({
        id: uniqueId(ph.id || slug(ph.title, "phase"), phaseIds),
        title: ph.title.trim() || `Phase ${phases.length + 1}`,
        ...(ph.optional ? { optional: true } : {}),
        weeks: [],
      });
    }
    phases.at(-1)!.weeks.push({
      week: i + 1,
      focus: w.focus.trim() || autoFocus(w, b),
      chapters: w.refs.map((k) => {
        const [courseId, chapterId] = k.split("/");
        return { courseId, chapterId };
      }),
      tasks: w.tasks.filter((t) => t.text.trim()).map((t) => ({ id: t.id, text: t.text.trim() })),
    });
  });
  return {
    schemaVersion: 1,
    plan: {
      id: b.id,
      title: b.title.trim(),
      ...(b.subtitle.trim() ? { subtitle: b.subtitle.trim() } : {}),
      startDate: b.startDate,
      ...(b.hoursPerWeek ? { hoursPerWeek: b.hoursPerWeek } : {}),
      weekStartsOn: "monday",
    },
    groundRules: b.rules.filter((r) => r.title.trim() || r.text.trim()),
    notes: b.notes.filter((r) => r.title.trim() || r.text.trim()),
    courses: b.courses.map((c) => ({
      id: c.id,
      title: c.title.trim() || "Untitled course",
      ...(c.provider.trim() ? { provider: c.provider.trim() } : {}),
      ...(isUrl(c.url) ? { url: c.url.trim() } : {}),
      ...(c.optional ? { optional: true } : {}),
      certificate: { available: c.certificate },
      chapters: c.chapters.map((ch) => ({
        id: ch.id,
        title: ch.title.trim() || "Untitled chapter",
        ...(isUrl(ch.url) ? { url: ch.url.trim() } : {}),
        ...(ch.minutes ? { durationMinutes: ch.minutes } : {}),
      })),
    })),
    phases,
  };
}

/**
 * Spread every chapter (in course order) across weeks: either by time budget
 * (minutes per week; chapters without a duration count as `fallback` minutes)
 * or a fixed number of chapters per week. Week focus, tasks and phase breaks
 * stay attached to their week number.
 */
export function autoSchedule(b: BPlan, mode: { kind: "hours"; hours: number } | { kind: "count"; perWeek: number }, fallback = 60): BWeek[] {
  const all = b.courses.flatMap((c) => c.chapters.map((ch) => ({ key: refKey(c.id, ch.id), minutes: ch.minutes ?? fallback })));
  const buckets: string[][] = [];
  if (mode.kind === "count") {
    const n = Math.max(1, Math.floor(mode.perWeek));
    for (let i = 0; i < all.length; i += n) buckets.push(all.slice(i, i + n).map((x) => x.key));
  } else {
    const budget = Math.max(15, mode.hours * 60);
    let cur: string[] = [];
    let used = 0;
    for (const ch of all) {
      if (cur.length && used + ch.minutes > budget) {
        buckets.push(cur);
        cur = [];
        used = 0;
      }
      cur.push(ch.key);
      used += ch.minutes;
    }
    if (cur.length) buckets.push(cur);
  }
  const lastUseful = b.weeks.reduce((acc, w, i) => (w.tasks.length || w.phase || w.focus.trim() ? i : acc), -1);
  const count = Math.max(buckets.length, lastUseful + 1, 1);
  return Array.from({ length: count }, (_, i) => {
    const old = b.weeks[i];
    return {
      focus: old?.focus ?? "",
      tasks: old?.tasks ?? [],
      phase: i === 0 ? (old?.phase ?? { id: "phase-1", title: "Phase 1", optional: false }) : old?.phase,
      refs: buckets[i] ?? [],
    };
  });
}

export function weekMinutes(w: BWeek, b: BPlan) {
  let total = 0;
  for (const k of w.refs) {
    const [c, ch] = k.split("/");
    total += b.courses.find((x) => x.id === c)?.chapters.find((x) => x.id === ch)?.minutes ?? 0;
  }
  return total;
}

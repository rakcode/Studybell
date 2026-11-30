import { useEffect, useRef, useState } from "react";
import { api, type ChapterView, type CourseView } from "../lib/api";
import { useApp } from "../lib/store";
import { courseProgress } from "../lib/plan";
import { fmtDate, fmtDuration, localDate } from "../lib/format";
import { Badge, Button, Card, Checkbox, Eyebrow, Icon, PageHeader, Progress } from "../components/ui";
import { LinkButton, useToggles } from "../components/items";
import { NotesEditor } from "../components/notes";

function CertificateBox({ c }: { c: CourseView }) {
  const { refresh, toast } = useApp();
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(c.earned?.earnedAt ?? localDate());
  const [url, setUrl] = useState(c.earned?.url ?? "");
  if (!c.certificateAvailable) return null;
  const save = async (earned: boolean) => {
    try {
      await api.setCertificate(c.id, earned ? date : null, earned ? url.trim() : "");
      setEditing(false);
      await refresh();
    } catch (e) {
      toast(String(e), "error");
    }
  };
  return (
    <div className={`rounded-lg border px-4 py-3 ${c.earned ? "border-amber/40 bg-amber-soft/50" : "border-dashed border-line-strong"}`}>
      <div className="flex items-center gap-3">
        <Icon name="award" size={20} className={c.earned ? "text-amber" : "text-ink-3"} />
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-medium">{c.earned ? "Certificate earned" : "Certificate available"}</div>
          <div className="text-[12px] text-ink-2">
            {c.earned ? `${fmtDate(c.earned.earnedAt, { day: "numeric", month: "long", year: "numeric" })}` : c.certificateType ?? "Mark it when you've earned it."}
            {c.earned?.url && (
              <button className="ml-2 text-accent underline underline-offset-2" onClick={() => api.openUrl(c.earned!.url)}>
                Verify link
              </button>
            )}
          </div>
        </div>
        {!editing && (
          <Button variant={c.earned ? "ghost" : "secondary"} onClick={() => setEditing(true)}>
            {c.earned ? "Edit" : "Mark earned"}
          </Button>
        )}
      </div>
      {editing && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-[12px] text-ink-2">
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 block rounded-md border border-line bg-surface px-2 py-1 text-[13px] text-ink" />
          </label>
          <label className="min-w-[220px] flex-1 text-[12px] text-ink-2">
            Verify URL (optional)
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://coursera.org/verify/…"
              className="mt-1 block w-full rounded-md border border-line bg-surface px-2 py-1 text-[13px] text-ink"
            />
          </label>
          <Button variant="primary" onClick={() => save(true)} disabled={!date}>
            Save
          </Button>
          {c.earned && (
            <Button variant="ghost" onClick={() => save(false)}>
              Remove
            </Button>
          )}
          <Button variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}

function ChapterItem({ course, ch, open, onToggle }: { course: CourseView; ch: ChapterView; open: boolean; onToggle: () => void }) {
  const t = useToggles();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  const done = !!ch.completedAt;
  return (
    <div ref={ref} className={`border-b border-line last:border-b-0 ${open ? "bg-paper/50" : ""}`}>
      <div className="flex items-center gap-3 px-4 py-2.5">
        <Checkbox checked={done} onChange={(v) => t.chapter(course, ch, v)} label={`Mark ${ch.title} done`} />
        <button className="min-w-0 flex-1 text-left" onClick={onToggle} aria-expanded={open}>
          <div className={`text-[14px] leading-snug ${done ? "text-ink-3" : ""}`}>{ch.title}</div>
          <div className="text-[11.5px] text-ink-3 tabular">
            {[ch.week ? `Week ${ch.week}` : "Unscheduled", fmtDuration(ch.durationMinutes), done ? `Done ${fmtDate(ch.completedAt)}` : ""].filter(Boolean).join(" · ")}
          </div>
        </button>
        {ch.notesMd.trim() && !open && <Icon name="note" size={14} className="text-ink-3" />}
        <LinkButton url={ch.url} label={`Open ${ch.title}`} />
        <button onClick={onToggle} className="grid h-6 w-6 place-items-center rounded text-ink-3 hover:bg-sunken" aria-label="Notes">
          <Icon name="chevron" size={14} className={`transition-transform ${open ? "rotate-90" : ""}`} />
        </button>
      </div>
      {open && (
        <div className="px-4 pb-4 pl-[46px]">
          <NotesEditor
            initial={ch.notesMd}
            updatedAt={ch.notesUpdatedAt}
            onSave={(v) => api.saveChapterNotes(course.id, ch.id, v)}
            autoFocus={!ch.notesMd.trim()}
          />
        </div>
      )}
    </div>
  );
}

function CourseDetail({ c, focusChapter }: { c: CourseView; focusChapter?: string }) {
  const { go } = useApp();
  const [open, setOpen] = useState<string | null>(focusChapter ?? null);
  useEffect(() => setOpen(focusChapter ?? null), [focusChapter]);
  const p = courseProgress(c);
  return (
    <>
      <button className="mb-4 flex items-center gap-1 text-[12.5px] text-ink-3 hover:text-ink" onClick={() => go({ name: "courses" })}>
        <Icon name="chevron" size={13} className="rotate-180" /> All courses
      </button>
      <PageHeader
        eyebrow={c.provider ?? "Course"}
        title={c.title}
        sub={
          <span className="flex items-center gap-3">
            <span className="tabular">
              {p.done} of {p.total} chapters
            </span>
            {c.optional && <Badge>Optional</Badge>}
          </span>
        }
        right={
          c.url && (
            <Button icon="link" onClick={() => api.openUrl(c.url!)}>
              Open course
            </Button>
          )
        }
      />
      <Progress value={p.done} total={p.total} className="mb-6" />
      <div className="space-y-5">
        <CertificateBox c={c} />
        <Card className="overflow-hidden">
          {c.chapters.map((ch) => (
            <ChapterItem key={ch.id} course={c} ch={ch} open={open === ch.id} onToggle={() => setOpen(open === ch.id ? null : ch.id)} />
          ))}
        </Card>
      </div>
    </>
  );
}

export function Courses({ courseId, chapterId }: { courseId?: string; chapterId?: string }) {
  const { view: v, go } = useApp();
  if (!v) return null;
  const sel = courseId && v.courses.find((c) => c.id === courseId);
  if (sel) return <CourseDetail c={sel} focusChapter={chapterId} />;
  return (
    <>
      <PageHeader eyebrow="Courses" title="Your courses" sub={`${v.courses.length} courses in ${v.title}`} />
      <div className="grid gap-3 md:grid-cols-2">
        {v.courses.map((c) => {
          const p = courseProgress(c);
          const notes = c.chapters.filter((x) => x.notesMd.trim()).length;
          return (
            <button key={c.id} onClick={() => go({ name: "courses", courseId: c.id })} className="group rounded-xl border border-line bg-surface p-4 text-left transition-colors hover:border-line-strong">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11.5px] text-ink-3">{c.provider}</div>
                  <div className="font-serif text-[16px] leading-snug font-semibold">{c.title}</div>
                </div>
                {c.earned ? (
                  <span title="Certificate earned">
                    <Icon name="award" size={18} className="text-amber" />
                  </span>
                ) : c.certificateAvailable ? (
                  <span title="Certificate available">
                    <Icon name="award" size={18} className="text-ink-3" />
                  </span>
                ) : null}
              </div>
              <div className="mt-3 flex items-center gap-3">
                <Progress value={p.done} total={p.total} className="flex-1" />
                <span className="text-[12px] text-ink-2 tabular">
                  {p.done}/{p.total}
                </span>
              </div>
              <div className="mt-2 flex gap-2 text-[11.5px] text-ink-3">
                {c.optional && <Badge>Optional</Badge>}
                {notes > 0 && <span>{notes} with notes</span>}
              </div>
            </button>
          );
        })}
      </div>
      {v.orphans.length > 0 && (
        <div className="mt-8">
          <Eyebrow className="mb-2">Orphaned progress</Eyebrow>
          <p className="mb-2 text-[12.5px] text-ink-2">These ids no longer exist in the plan after a re-import. They're kept, not deleted.</p>
          <Card className="divide-y divide-line">
            {v.orphans.map((o) => (
              <div key={o.kind + o.id} className="flex items-center gap-3 px-4 py-2 text-[13px]">
                <Badge>{o.kind}</Badge>
                <span className="font-mono text-[12px]">{o.id}</span>
                <span className="ml-auto text-[12px] text-ink-3">
                  {[o.completedAt ? `done ${fmtDate(o.completedAt)}` : "", o.hasNotes ? "has notes" : ""].filter(Boolean).join(" · ")}
                </span>
              </div>
            ))}
          </Card>
        </div>
      )}
    </>
  );
}

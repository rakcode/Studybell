import { useEffect, useState, useSyncExternalStore } from "react";
import { api, type DueReview, type Rating } from "../lib/api";
import { useApp } from "../lib/store";
import { key } from "../lib/plan";
import { fmtDate } from "../lib/format";
import { Button } from "./ui";
import { Mascot } from "./Mascot";
import { Markdown } from "./notes";

/**
 * Recall checks: write down what you remember, compare with your notes, rate
 * yourself. The rating decides when the chapter comes back (see review.rs).
 */

// Which chapters the open dialog walks through (null: closed).
let queue: string[] | null = null;
const subs = new Set<() => void>();
const set = (q: string[] | null) => {
  queue = q;
  subs.forEach((f) => f());
};
/** Open the recall dialog for these chapters (keys from lib/plan `key`), or for every due one. */
export const openRecall = (keys?: string[]) => set(keys ?? []);

export function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

const RATINGS: { r: Rating; label: string; hint: string }[] = [
  { r: "missed", label: "Missed it", hint: "Back tomorrow" },
  { r: "partly", label: "Partly", hint: "A bit sooner" },
  { r: "got", label: "Got it", hint: "Further out" },
];

export function RecallHost() {
  const q = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => queue,
  );
  const { view } = useApp();
  // Snapshot the due list when the dialog opens, so finishing one doesn't reshuffle the rest.
  const [items, setItems] = useState<DueReview[] | null>(null);
  useEffect(() => {
    if (!q || items || !view) return;
    const due = view.reviews.filter((r) => q.length === 0 || q.includes(key(r.courseId, r.chapterId)));
    if (due.length) setItems(due);
    else set(null);
  }, [q, items, view]);
  if (!q || !items) return null;
  return (
    <RecallDialog
      items={items}
      onClose={() => {
        setItems(null);
        set(null);
      }}
    />
  );
}

function RecallDialog({ items, onClose }: { items: DueReview[]; onClose: () => void }) {
  const { lookup, toast } = useApp();
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const r = items[i];
  const entry = lookup.get(key(r.courseId, r.chapterId));
  if (!entry) return null;
  const { course, chapter } = entry;
  const first = r.step === 0 && !r.lastRating;
  const notes = chapter.notesMd.trim();
  const url = chapter.url ?? course.url;

  const rate = async (rating: Rating) => {
    setBusy(true);
    try {
      const due = await api.recordReview(r.courseId, r.chapterId, rating, answer);
      if (rating === "missed") toast(`Worth another look. “${chapter.title}” comes back tomorrow.`);
      if (i + 1 < items.length) {
        setI(i + 1);
        setAnswer("");
        setRevealed(false);
      } else {
        onClose();
        toast(items.length > 1 ? `All ${items.length} reviews done. Nice!` : `Next review on ${fmtDate(due)}`);
      }
    } catch (e) {
      toast(String(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/30 p-6" onMouseDown={onClose}>
      <div className="rise flex max-h-[88vh] w-full max-w-[560px] flex-col rounded-xl border border-line bg-surface p-5 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <Mascot mood="curious" action={revealed ? "point" : "curious"} size={56}>
          {first ? "Quick recall check! Without looking, what were the key ideas?" : "Review time! What do you still remember?"}
        </Mascot>
        <div className="mt-4 flex items-baseline justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-[12px] text-ink-3">{course.title}</div>
            <div className="font-serif text-[17px] leading-snug font-semibold">{chapter.title}</div>
          </div>
          <div className="shrink-0 text-[12px] text-ink-3 tabular">
            {first ? "First check" : `${ordinal(r.step + 1)} review`}
            {items.length > 1 && ` · ${i + 1} of ${items.length}`}
          </div>
        </div>

        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          <textarea
            autoFocus
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            rows={revealed ? 4 : 7}
            placeholder="Explain it in your own words, as if to a friend. Short is fine."
            className="w-full resize-none rounded-lg border border-line bg-paper px-3 py-2 text-[13.5px] leading-relaxed outline-none focus:border-line-strong"
          />
          {revealed && (
            <div className="rise mt-3 rounded-lg border border-line bg-paper px-3 py-2.5">
              <div className="mb-1 text-[11.5px] font-medium text-ink-3 uppercase">Your notes</div>
              {notes ? (
                <div className="text-[13px]">
                  <Markdown text={notes} />
                </div>
              ) : (
                <p className="text-[13px] text-ink-3">
                  No notes for this chapter yet{answer.trim() ? ", so your answer above will be saved as its notes." : "."}
                </p>
              )}
              {url && (
                <button onClick={() => api.openUrl(url)} className="mt-2 text-[12.5px] text-accent hover:underline">
                  Open the chapter
                </button>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center gap-2">
          <Button variant="ghost" onClick={onClose}>
            Later
          </Button>
          <div className="flex-1" />
          {!revealed ? (
            <Button variant="primary" onClick={() => setRevealed(true)}>
              Check my notes
            </Button>
          ) : (
            RATINGS.map((x) => (
              <Button key={x.r} variant={x.r === "got" ? "primary" : "secondary"} disabled={busy} onClick={() => rate(x.r)} title={x.hint}>
                {x.label}
              </Button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

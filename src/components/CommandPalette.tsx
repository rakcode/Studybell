import { useEffect, useMemo, useRef, useState } from "react";
import { api, type SearchHit } from "../lib/api";
import { useApp, type Route } from "../lib/store";
import { Icon, type IconName } from "./ui";

type Item = { icon: IconName; title: string; subtitle?: string; snippet?: string; run: () => void };

export function CommandPalette() {
  const { paletteOpen, setPaletteOpen, go } = useApp();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (paletteOpen) {
      setQ("");
      setHits([]);
      setSel(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [paletteOpen]);

  useEffect(() => {
    if (!q.trim()) return setHits([]);
    const t = setTimeout(() => api.search(q).then(setHits).catch(() => {}), 100);
    return () => clearTimeout(t);
  }, [q]);

  const close = () => setPaletteOpen(false);
  const nav = (r: Route) => () => {
    go(r);
    close();
  };

  const items: Item[] = useMemo(() => {
    const pages: Item[] = [
      { icon: "today", title: "Today", run: nav({ name: "today" }) },
      { icon: "plan", title: "Plan", run: nav({ name: "plan" }) },
      { icon: "courses", title: "Courses", run: nav({ name: "courses" }) },
      { icon: "journal", title: "Journal", run: nav({ name: "journal" }) },
      { icon: "settings", title: "Settings", run: nav({ name: "settings" }) },
    ];
    if (!q.trim()) return pages;
    const ql = q.toLowerCase();
    return [
      ...pages.filter((p) => p.title.toLowerCase().includes(ql)),
      ...hits.slice(0, 40).map<Item>((h) => ({
        icon: h.kind === "log" ? "journal" : h.kind === "note" ? "note" : "courses",
        title: h.title,
        subtitle: h.kind === "note" ? `Notes · ${h.subtitle}` : h.subtitle,
        snippet: h.snippet,
        run: h.kind === "log" ? nav({ name: "journal", date: h.date ?? undefined }) : nav({ name: "courses", courseId: h.courseId!, chapterId: h.chapterId! }),
      })),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, hits]);

  if (!paletteOpen) return null;
  return (
    <div className="fixed inset-0 z-40 bg-black/25 px-6 pt-[12vh]" onMouseDown={close}>
      <div className="rise mx-auto w-full max-w-[600px] overflow-hidden rounded-xl border border-line bg-surface shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Icon name="search" className="text-ink-3" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              if (e.key === "ArrowDown") (e.preventDefault(), setSel((s) => Math.min(s + 1, items.length - 1)));
              if (e.key === "ArrowUp") (e.preventDefault(), setSel((s) => Math.max(s - 1, 0)));
              if (e.key === "Enter") {
                // Stop the keystroke reaching an editor that autofocuses on the next view.
                e.preventDefault();
                const it = items[sel];
                if (it) setTimeout(it.run, 0);
              }
            }}
            placeholder="Search chapters, notes and logs…"
            className="h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-3"
          />
          <kbd className="rounded border border-line px-1.5 text-[11px] text-ink-3">Esc</kbd>
        </div>
        <ul className="max-h-[52vh] overflow-auto p-1.5" role="listbox">
          {items.map((it, i) => (
            <li key={i} role="option" aria-selected={i === sel}>
              <button
                onMouseEnter={() => setSel(i)}
                onClick={it.run}
                className={`flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left ${i === sel ? "bg-accent-soft" : ""}`}
              >
                <Icon name={it.icon} size={15} className="mt-0.5 text-ink-3" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px]">{it.title}</span>
                  {it.subtitle && <span className="block truncate text-[12px] text-ink-3">{it.subtitle}</span>}
                  {it.snippet && <span className="block truncate text-[12px] text-ink-2">{it.snippet}</span>}
                </span>
              </button>
            </li>
          ))}
          {q.trim() && items.length === 0 && <li className="px-3 py-6 text-center text-[13px] text-ink-3">No matches</li>}
        </ul>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api } from "../lib/api";
import { fmtRelative } from "../lib/format";

export function Markdown({ text }: { text: string }) {
  return (
    <div className="prose-notes">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a
              href={href}
              onClick={(e) => {
                e.preventDefault();
                if (href) api.openUrl(href).catch(() => {});
              }}
            >
              {children}
            </a>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

/** Debounced autosave. `save` returns the server's updated_at (or nothing). */
export function useAutosave(value: string, initial: string, save: (v: string) => Promise<string | void>, delay = 700) {
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const last = useRef(initial);
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    if (value === last.current) return;
    setStatus("saving");
    const t = setTimeout(async () => {
      try {
        const at = await saveRef.current(value);
        last.current = value;
        setSavedAt(typeof at === "string" ? at : new Date().toISOString());
        setStatus("saved");
      } catch {
        setStatus("error");
      }
    }, delay);
    return () => clearTimeout(t);
  }, [value, delay]);

  // Flush on unmount so nothing typed is lost when navigating away quickly.
  const valueRef = useRef(value);
  valueRef.current = value;
  useEffect(
    () => () => {
      if (valueRef.current !== last.current) saveRef.current(valueRef.current).catch(() => {});
    },
    [],
  );

  return { status, savedAt };
}

export function NotesEditor({
  initial,
  updatedAt,
  onSave,
  placeholder = "What did you learn? Write it in your own words…",
  minRows = 8,
  autoFocus,
}: {
  initial: string;
  updatedAt: string | null;
  onSave: (v: string) => Promise<string | void>;
  placeholder?: string;
  minRows?: number;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState(initial);
  const [mode, setMode] = useState<"write" | "preview">(initial.trim() && !autoFocus ? "preview" : "write");
  const { status, savedAt } = useAutosave(text, initial, onSave);
  const shown = savedAt ?? updatedAt;

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface focus-within:border-line-strong">
      <div className="flex items-center justify-between border-b border-line bg-paper/60 px-2 py-1">
        <div className="flex gap-0.5" role="tablist">
          {(["write", "preview"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`rounded px-2 py-0.5 text-[12px] capitalize ${mode === m ? "bg-surface font-medium text-ink shadow-sm" : "text-ink-3 hover:text-ink"}`}
            >
              {m}
            </button>
          ))}
        </div>
        <span className="text-[11.5px] text-ink-3 tabular">
          {status === "saving" ? "Saving…" : status === "error" ? <span className="text-danger">Couldn't save</span> : shown ? `Last edited ${fmtRelative(shown)}` : "Markdown supported"}
        </span>
      </div>
      {mode === "write" ? (
        <textarea
          autoFocus={autoFocus}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={minRows}
          placeholder={placeholder}
          className="block w-full resize-y bg-transparent px-3.5 py-3 font-sans text-[14px] leading-relaxed outline-none placeholder:text-ink-3"
        />
      ) : (
        <div className="min-h-[120px] cursor-text px-3.5 py-3" onDoubleClick={() => setMode("write")}>
          {text.trim() ? <Markdown text={text} /> : <p className="text-ink-3">Nothing written yet.</p>}
        </div>
      )}
    </div>
  );
}

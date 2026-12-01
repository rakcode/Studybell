import type { ReactNode } from "react";

export const input = "rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink outline-none focus:border-line-strong";

export function Section({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-10 gap-y-3 border-t border-line py-7 first:border-t-0 first:pt-0 md:grid-cols-[220px_minmax(0,1fr)]">
      <div>
        <h2 className="font-serif text-[16px] font-semibold">{title}</h2>
        {desc && <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">{desc}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-1.5">
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-[18px] w-[32px] shrink-0 rounded-full transition-colors duration-200 ${checked ? "bg-accent" : "bg-line-strong"}`}
      >
        <span className={`absolute top-[2px] left-[2px] h-[14px] w-[14px] rounded-full bg-surface shadow transition-transform duration-200 ${checked ? "translate-x-[14px]" : ""}`} />
      </button>
      <span>
        <span className="text-[13.5px]">{label}</span>
        {hint && <span className="block text-[12px] text-ink-3">{hint}</span>}
      </span>
    </label>
  );
}


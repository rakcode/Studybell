import { useEffect, useState, type ReactNode } from "react";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { api, type ImportResult, type PlanSummary, type ReminderSettings } from "../lib/api";
import { useApp } from "../lib/store";
import { copyPrompt, exportBackup, exportReport, pickAndImport, pickBackup, saveBundled } from "../lib/actions";
import { DAY_NAMES, DAY_NAMES_LONG, fmtDate } from "../lib/format";
import { Badge, Button, Card, Eyebrow, PageHeader } from "../components/ui";
import { PinInput } from "../components/Lock";
import { Mascot } from "../components/Mascot";

const input = "rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink outline-none focus:border-line-strong";

function Section({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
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

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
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

export function ImportReport({ r, onClose }: { r: ImportResult; onClose: () => void }) {
  return (
    <div className={`rise mt-4 rounded-lg border p-4 ${r.ok ? "border-accent/30 bg-accent-soft/40" : "border-danger/30 bg-danger-soft/50"}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="text-[13.5px] font-medium">
          {r.ok ? (r.updated ? `Updated “${r.title}”. Your progress was kept.` : `Imported “${r.title}”.`) : `Import failed: ${r.errors.length} problem${r.errors.length === 1 ? "" : "s"}. Nothing was saved.`}
        </div>
        <button className="text-[12px] text-ink-3 hover:text-ink" onClick={onClose}>
          Dismiss
        </button>
      </div>
      {r.ok && r.orphaned > 0 && <p className="mt-1 text-[12.5px] text-ink-2">{r.orphaned} progress item(s) refer to ids no longer in the plan. They're kept and listed as orphaned under Courses.</p>}
      {[...r.errors.map((e) => ["error", e]), ...r.warnings.map((w) => ["warning", w])].length > 0 && (
        <ul className="selectable mt-3 max-h-[260px] space-y-1 overflow-auto font-mono text-[12px] leading-relaxed">
          {r.errors.map((e, i) => (
            <li key={"e" + i} className="text-danger">
              {e}
            </li>
          ))}
          {r.warnings.map((w, i) => (
            <li key={"w" + i} className="text-amber">
              warning · {w}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ProfileSection() {
  const { lock, refreshLock, toast } = useApp();
  const [name, setName] = useState(lock?.profile?.name ?? "");
  const [mode, setMode] = useState<null | "change" | "remove">(null);
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  useEffect(() => setName(lock?.profile?.name ?? ""), [lock?.profile?.name]);
  const p = lock?.profile;
  const reset = () => (setMode(null), setCur(""), setNext(""));
  return (
    <Section title="Profile" desc="A local profile. The PIN locks Studybell whenever you open it or bring it back from the tray.">
      <div className="flex items-end gap-2">
        <label className="text-[12.5px] text-ink-2">
          Name
          <input className={`${input} mt-1 block w-[240px]`} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </label>
        {name.trim() && name !== p?.name && (
          <Button
            onClick={async () => {
              try {
                await api.saveProfile(name, null, null);
                await refreshLock();
                toast("Name saved");
              } catch (e) {
                toast(String(e), "error");
              }
            }}
          >
            Save
          </Button>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-[13px]">{p?.hasPin ? "PIN lock is on." : "No PIN set. Anyone at this PC can open Studybell."}</span>
        {!mode && (
          <>
            <Button onClick={() => setMode("change")}>{p?.hasPin ? "Change PIN" : "Set a PIN"}</Button>
            {p?.hasPin && (
              <>
                <Button variant="ghost" onClick={() => api.lockNow()}>
                  Lock now
                </Button>
                <Button variant="ghost" onClick={() => setMode("remove")}>
                  Turn off PIN
                </Button>
              </>
            )}
          </>
        )}
      </div>
      {mode && (
        <div className="mt-4 space-y-3 rounded-lg border border-line p-4">
          {p?.hasPin && (
            <div>
              <div className="mb-1.5 text-[12.5px] text-ink-2">Current PIN</div>
              <PinInput label="Current PIN" value={cur} onChange={setCur} autoFocus />
            </div>
          )}
          {mode === "change" && (
            <div>
              <div className="mb-1.5 text-[12.5px] text-ink-2">New PIN (4–6 digits)</div>
              <PinInput label="New PIN" value={next} onChange={setNext} autoFocus={!p?.hasPin} />
            </div>
          )}
          <div className="flex gap-2">
            <Button
              variant={mode === "remove" ? "danger" : "primary"}
              disabled={(p?.hasPin && cur.length < 4) || (mode === "change" && next.length < 4)}
              onClick={async () => {
                try {
                  if (mode === "remove") await api.removePin(cur);
                  else await api.saveProfile(p?.name ?? name, next, p?.hasPin ? cur : null);
                  await refreshLock();
                  toast(mode === "remove" ? "PIN turned off" : "PIN saved");
                  reset();
                } catch (e) {
                  toast(String(e), "error");
                  setCur("");
                }
              }}
            >
              {mode === "remove" ? "Turn off PIN" : "Save PIN"}
            </Button>
            <Button variant="ghost" onClick={reset}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </Section>
  );
}

function PlansSection() {
  const { refresh, confirm, toast, go, view } = useApp();
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [result, setResult] = useState<ImportResult | null>(null);
  const load = () => api.listPlans().then(setPlans);
  useEffect(() => {
    load();
  }, []);
  const run = async (f: () => Promise<unknown>, ok?: string) => {
    try {
      const r = await f();
      if (ok && r !== false) toast(ok);
    } catch (e) {
      toast(String(e), "error");
    }
  };
  return (
    <Section title="Plans" desc="Import a plan JSON. Re-importing a plan with the same id updates it and keeps your progress.">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon="plan" onClick={() => go({ name: "builder", mode: "new" })}>
          Build a plan
        </Button>
        {view && (
          <Button icon="note" onClick={() => go({ name: "builder", mode: "edit" })}>
            Edit active plan
          </Button>
        )}
        <Button
          icon="upload"
          onClick={() =>
            run(async () => {
              const r = await pickAndImport();
              if (r) {
                setResult(r);
                await load();
                await refresh();
              }
            })
          }
        >
          Import plan JSON
        </Button>
        <Button icon="download" onClick={() => run(() => saveBundled("sample"), "Sample saved")}>
          Download sample JSON
        </Button>
        <Button icon="download" onClick={() => run(() => saveBundled("schema"), "Schema saved")}>
          Download schema
        </Button>
        <Button icon="copy" onClick={() => run(copyPrompt, "LLM prompt copied. Paste it into any chat assistant.")}>
          Copy LLM prompt
        </Button>
      </div>
      {result && <ImportReport r={result} onClose={() => setResult(null)} />}
      {plans.length > 0 && (
        <Card className="mt-5 divide-y divide-line">
          {plans.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[13.5px] font-medium">
                  {p.title} {p.isActive && <Badge tone="accent">Active</Badge>}
                </div>
                <div className="text-[12px] text-ink-3">
                  <span className="font-mono">{p.id}</span> · {p.totalWeeks} weeks · updated {fmtDate(p.updatedAt, { day: "numeric", month: "short", year: "numeric" })}
                </div>
              </div>
              <label className="flex items-center gap-2 text-[12px] text-ink-2" title={`Plan file says ${p.startDate}`}>
                Start
                <input
                  type="date"
                  className={input}
                  value={p.startDateOverride ?? p.startDate}
                  onChange={(e) =>
                    run(async () => {
                      const d = e.target.value;
                      await api.setStartOverride(p.id, d && d !== p.startDate ? d : null);
                      await load();
                      await refresh();
                    })
                  }
                />
              </label>
              {p.startDateOverride && (
                <button
                  className="text-[12px] text-ink-3 hover:text-ink"
                  onClick={() =>
                    run(async () => {
                      await api.setStartOverride(p.id, null);
                      await load();
                      await refresh();
                    })
                  }
                >
                  Reset
                </button>
              )}
              {!p.isActive && (
                <Button
                  onClick={() =>
                    run(async () => {
                      await api.setActivePlan(p.id);
                      await load();
                      await refresh();
                    })
                  }
                >
                  Make active
                </Button>
              )}
              <Button
                variant="danger"
                onClick={async () => {
                  const ok = await confirm({
                    title: `Delete “${p.title}”?`,
                    body: "This deletes the plan and all of its progress, chapter notes, certificates and daily logs. Export a backup first if you might want them.",
                    confirm: "Delete plan",
                    danger: true,
                  });
                  if (ok)
                    run(async () => {
                      await api.deletePlan(p.id);
                      await load();
                      await refresh();
                    }, "Plan deleted");
                }}
              >
                Delete
              </Button>
            </div>
          ))}
        </Card>
      )}
    </Section>
  );
}

export function ReminderFields({ r, set }: { r: ReminderSettings; set: (p: Partial<ReminderSettings>) => void }) {
  return (
    <div className="space-y-1">
      <Toggle checked={r.enabled} onChange={(enabled) => set({ enabled })} label="Daily reminder" />
      <div className={`space-y-4 py-2 pl-[44px] ${r.enabled ? "" : "pointer-events-none opacity-50"}`}>
        <label className="flex items-center gap-3 text-[13px] text-ink-2">
          Time
          <input type="time" value={r.time} onChange={(e) => e.target.value && set({ time: e.target.value })} className={input} />
        </label>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Days of week">
          {DAY_NAMES.map((d, i) => {
            const on = r.days.includes(i);
            return (
              <button
                key={d}
                aria-pressed={on}
                title={DAY_NAMES_LONG[i]}
                onClick={() => set({ days: on ? r.days.filter((x) => x !== i) : [...r.days, i].sort() })}
                className={`h-8 w-11 rounded-md border text-[12.5px] transition-colors ${on ? "border-accent bg-accent-soft font-medium text-accent" : "border-line text-ink-3 hover:border-line-strong"}`}
              >
                {d}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function RemindersSection() {
  const { settings, saveSettings, toast } = useApp();
  if (!settings) return null;
  const r = settings.reminder;
  const set = (p: Partial<ReminderSettings>) => saveSettings({ ...settings, reminder: { ...r, ...p } });
  return (
    <Section title="Reminders" desc="Studybell runs in the tray and reminds you at this time. Missed reminders fire once when the PC wakes up, if it's still the same day.">
      <ReminderFields r={r} set={set} />
      <div className="mt-2 space-y-1">
        <Toggle checked={r.notify} onChange={(notify) => set({ notify })} label="Desktop notification" />
        <Toggle checked={r.popup} onChange={(popup) => set({ popup })} label="Reminder popup" hint="A small window with Start, Snooze and Skip today." />
        <Toggle checked={r.skipIfDone} onChange={(skipIfDone) => set({ skipIfDone })} label="Skip if I've already completed something today" />
        <Toggle
          checked={r.behindEnabled}
          onChange={(behindEnabled) => set({ behindEnabled })}
          label="Alert me when I fall behind"
          hint="Once a day, after the daily reminder, if past weeks still have open chapters or tasks."
        />
        <label className="flex items-center gap-3 py-1.5 pl-[44px] text-[13px] text-ink-2">
          Snooze for
          <select value={r.snoozeMinutes} onChange={(e) => set({ snoozeMinutes: Number(e.target.value) })} className={input}>
            {[15, 30, 60].map((m) => (
              <option key={m} value={m}>
                {m} minutes
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-4 border-t border-line pt-4">
        <Toggle checked={r.weeklyEnabled} onChange={(weeklyEnabled) => set({ weeklyEnabled })} label="Weekly review reminder" hint="Shows this week's open items so you can tick them off or carry them over." />
        <div className={`flex items-center gap-3 py-2 pl-[44px] text-[13px] text-ink-2 ${r.weeklyEnabled ? "" : "pointer-events-none opacity-50"}`}>
          <select value={r.weeklyDay} onChange={(e) => set({ weeklyDay: Number(e.target.value) })} className={input}>
            {DAY_NAMES_LONG.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
          at
          <input type="time" value={r.weeklyTime} onChange={(e) => e.target.value && set({ weeklyTime: e.target.value })} className={input} />
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <Button icon="bell" onClick={() => api.testReminder("daily").catch((e) => toast(String(e), "error"))}>
          Test reminder
        </Button>
        <Button variant="ghost" onClick={() => api.testReminder("weekly")}>
          Test weekly review
        </Button>
        <Button variant="ghost" onClick={() => api.testReminder("behind")}>
          Test behind alert
        </Button>
      </div>
    </Section>
  );
}

function GeneralSection() {
  const { settings, saveSettings, toast } = useApp();
  const [auto, setAuto] = useState<boolean | null>(null);
  useEffect(() => {
    isEnabled().then(setAuto).catch(() => setAuto(null));
  }, []);
  if (!settings) return null;
  return (
    <Section title="General">
      <div className="mb-4 flex gap-1 rounded-lg bg-sunken p-1" role="radiogroup" aria-label="Theme" style={{ width: "fit-content" }}>
        {(["system", "light", "dark"] as const).map((t) => (
          <button
            key={t}
            role="radio"
            aria-checked={settings.theme === t}
            onClick={() => saveSettings({ ...settings, theme: t })}
            className={`rounded-md px-3 py-1 text-[12.5px] capitalize ${settings.theme === t ? "bg-surface font-medium shadow-sm" : "text-ink-2 hover:text-ink"}`}
          >
            {t}
          </button>
        ))}
      </div>
      <Toggle
        checked={!!auto}
        onChange={async (v) => {
          try {
            await (v ? enable() : disable());
            setAuto(await isEnabled());
          } catch (e) {
            toast(String(e), "error");
          }
        }}
        label="Start at login"
        hint="Starts minimized to the tray so reminders keep working."
      />
    </Section>
  );
}

function DataSection() {
  const { view, confirm, toast, refresh } = useApp();
  const run = async (f: () => Promise<unknown>, ok: string) => {
    try {
      if ((await f()) !== false) toast(ok);
    } catch (e) {
      toast(String(e), "error");
    }
  };
  return (
    <Section title="Your data" desc="Everything lives on this PC. A copy of the database is saved to the backups folder every day (last 7 kept).">
      <div className="flex flex-wrap gap-2">
        <Button icon="download" onClick={() => run(exportBackup, "Backup exported")}>
          Export backup
        </Button>
        <Button
          icon="upload"
          onClick={async () => {
            const path = await pickBackup();
            if (!path) return;
            const ok = await confirm({
              title: "Restore this backup?",
              body: "This replaces all plans, progress, notes, logs and settings with the backup's contents.",
              confirm: "Replace everything",
              danger: true,
            });
            if (ok)
              run(async () => {
                await api.restoreBackup(path);
                await refresh();
              }, "Backup restored");
          }}
        >
          Restore backup
        </Button>
        <Button icon="download" disabled={!view} onClick={() => view && run(() => exportReport(view.id), "Progress report exported")}>
          Export progress report
        </Button>
        <Button variant="ghost" icon="folder" onClick={() => api.openDataFolder().catch((e) => toast(String(e), "error"))}>
          Open data folder
        </Button>
      </div>
    </Section>
  );
}

export function Settings() {
  return (
    <>
      <PageHeader eyebrow="Settings" title="Settings" right={<Mascot mood="curious" size={52} />} />
      <ProfileSection />
      <PlansSection />
      <RemindersSection />
      <GeneralSection />
      <DataSection />
      <Eyebrow className="mt-4 text-center">Studybell · your daily study bell</Eyebrow>
    </>
  );
}

import { useEffect, useState, type ReactNode } from "react";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { api, type BuddyMode, type BuddyPack } from "../lib/api";
import { useApp } from "../lib/store";
import { BUDDY_ACTIONS, animFor, defaultLoop, packVersion, usePackImages } from "../lib/buddy";
import { Badge, Button, Card } from "../components/ui";
import { Sprite } from "../components/Sprite";
import { Section, Toggle, input } from "../components/settings-ui";

const MODES: { id: BuddyMode; title: string; desc: string; soon?: boolean }[] = [
  { id: "corner", title: "Stay in a corner", desc: "Sits in the bottom-right corner of the screen while you study." },
  { id: "app", title: "Inside the app only", desc: "No desktop buddy. It still appears in the app and on reminder pop-ups." },
  { id: "roam", title: "Roam the desktop", desc: "Pops out now and then for a little show on the taskbar or Dock. Sits in the corner while you study." },
];

const GROUPS = [
  { id: "core", title: "Essentials", hint: "Idle is the only one you need. Anything missing falls back to Idle." },
  { id: "mood", title: "Moods", hint: "Reactions to how your plan is going." },
  { id: "move", title: "Desktop roaming", hint: "Used for the little shows in Roam mode." },
] as const;

const SHEET_EXAMPLE = `{
  "name": "Pixel Fox",
  "image": "sheet.png",
  "frame": { "width": 128, "height": 128 },
  "animations": {
    "idle":  { "row": 0, "frames": 6, "fps": 6 },
    "wave":  { "row": 1, "frames": 8, "fps": 10, "loop": false },
    "focus": { "row": 2, "frames": 4, "fps": 4 },
    "walk":  { "row": 3, "frames": 8, "fps": 12, "file": "walk.png" }
  }
}`;

const pickPng = async () => {
  const p = await open({ multiple: false, filters: [{ name: "PNG image", extensions: ["png"] }] });
  return typeof p === "string" ? p : null;
};

/** A pack's idle (or first) animation, for list cards. */
function PackThumb({ pack, size = 56 }: { pack: BuddyPack; size?: number }) {
  const [imgs, setImgs] = useState<Record<string, string>>({});
  usePackImages(pack, packVersion(pack), setImgs);
  const pick = animFor(pack, "idle");
  const src = pick && imgs[pick.anim.file];
  if (!pick || !src) return <div style={{ width: size, height: size }} className="grid place-items-center rounded-lg border border-dashed border-line text-[11px] text-ink-3">empty</div>;
  return <Sprite pack={pack} src={src} action={pick.action} anim={pick.anim} size={size} />;
}

function ActionRow({ pack, action, imgs, onPack }: { pack: BuddyPack; action: (typeof BUDDY_ACTIONS)[number]; imgs: Record<string, string>; onPack: (p: BuddyPack) => void }) {
  const { toast } = useApp();
  const [frames, setFrames] = useState("");
  const anim = pack.animations[action.id];
  // The speed being typed, so a Loop click right after editing sends it too.
  const [fps, setFps] = useState(String(anim?.fps ?? 8));
  useEffect(() => setFps(String(anim?.fps ?? 8)), [anim?.fps]);
  const fpsValue = () => {
    const n = Math.round(Number(fps));
    return n >= 1 && n <= 60 ? n : (anim?.fps ?? 8);
  };
  const src = anim && imgs[anim.file];
  const run = async (f: () => Promise<BuddyPack>) => {
    try {
      onPack(await f());
    } catch (e) {
      toast(String(e), "error");
    }
  };
  const upload = async () => {
    const path = await pickPng();
    if (path) run(() => api.buddySetStrip(pack.id, action.id, path, frames ? Number(frames) : null));
  };
  const loop = anim ? (anim.loop ?? defaultLoop(action.id)) : action.loop;
  return (
    <div className="flex items-center gap-3 px-3 py-2.5">
      <div className="grid h-[56px] w-[56px] shrink-0 place-items-center rounded-lg bg-sunken">
        {anim && src ? <Sprite pack={pack} src={src} action={action.id} anim={anim} size={52} /> : <span className="text-[18px] text-ink-3">+</span>}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-[13px] font-medium">
          {action.label}
          {action.id === "idle" && <Badge tone={anim ? "accent" : "amber"}>Required</Badge>}
        </div>
        <div className="text-[12px] text-ink-3">
          {anim ? `${anim.frames} frame${anim.frames === 1 ? "" : "s"}${anim.row > 0 ? ` · ${anim.file}, row ${anim.row + 1}` : ""}` : action.when}
        </div>
      </div>
      {anim ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <label className="flex items-center gap-1.5 text-[12px] text-ink-2" title="Frames per second">
            <input
              type="number"
              min={1}
              max={60}
              className={`${input} w-[58px] py-1`}
              value={fps}
              onChange={(e) => setFps(e.target.value)}
              onBlur={() => {
                const n = Math.round(Number(fps));
                if (n !== anim.fps) run(() => api.buddySetOptions(pack.id, action.id, n, anim.loop ?? null));
              }}
            />
            fps
          </label>
          <Toggle checked={loop} onChange={(v) => run(() => api.buddySetOptions(pack.id, action.id, fpsValue(), v))} label="Loop" />
          <Button onClick={upload}>Replace</Button>
          <Button variant="ghost" onClick={() => run(() => api.buddyRemoveAnim(pack.id, action.id))}>
            Remove
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          {!pack.frame && (
            <label className="flex items-center gap-1.5 text-[12px] text-ink-2" title="Leave empty if frames are square">
              Frames
              <input type="number" min={1} max={120} placeholder="auto" className={`${input} w-[66px] py-1`} value={frames} onChange={(e) => setFrames(e.target.value)} />
            </label>
          )}
          <Button icon="upload" onClick={upload}>
            Upload strip
          </Button>
        </div>
      )}
    </div>
  );
}

function PackEditor({ pack, onPack, onClose }: { pack: BuddyPack; onPack: (p: BuddyPack) => void; onClose: () => void }) {
  const { toast } = useApp();
  const [imgs, setImgs] = useState<Record<string, string>>({});
  const [name, setName] = useState(pack.name);
  usePackImages(pack, packVersion(pack), setImgs);
  const count = Object.keys(pack.animations).length;
  return (
    <Card className="rise mt-4 overflow-hidden">
      <div className="flex flex-wrap items-end gap-3 border-b border-line px-4 py-3">
        <label className="text-[12.5px] text-ink-2">
          Name
          <input
            className={`${input} mt-1 block w-[220px]`}
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && name !== pack.name && api.buddyRename(pack.id, name).then(onPack).catch((e) => toast(String(e), "error"))}
          />
        </label>
        <div className="flex-1 pb-1.5 text-[12px] text-ink-3">
          {pack.frame
            ? `Frames are ${pack.frame.width}×${pack.frame.height}px · ${count} of ${BUDDY_ACTIONS.length} actions`
            : "Upload Idle first. Its height sets the frame size; every other strip must use the same size."}
        </div>
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      </div>
      {GROUPS.map((g) => (
        <div key={g.id}>
          <div className="flex items-baseline gap-2 bg-sunken/60 px-4 py-1.5">
            <span className="text-[12px] font-semibold tracking-wide text-ink-2 uppercase">{g.title}</span>
            <span className="text-[11.5px] text-ink-3">{g.hint}</span>
          </div>
          <div className="divide-y divide-line">
            {BUDDY_ACTIONS.filter((a) => a.group === g.id).map((a) => (
              <ActionRow key={a.id} pack={pack} action={a} imgs={imgs} onPack={onPack} />
            ))}
          </div>
        </div>
      ))}
    </Card>
  );
}

function PackCard({ name, sub, thumb, inUse, onUse, onTry, onEdit, onDelete }: { name: string; sub: string; thumb: ReactNode; inUse: boolean; onUse: () => void; onTry: () => void; onEdit?: () => void; onDelete?: () => void }) {
  return (
    <div className={`flex items-center gap-3 rounded-lg border p-3 ${inUse ? "border-accent bg-accent-soft/30" : "border-line"}`}>
      <div className="grid h-[60px] w-[60px] shrink-0 place-items-center">{thumb}</div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 truncate text-[13.5px] font-medium">
          {name} {inUse && <Badge tone="accent">In use</Badge>}
        </div>
        <div className="text-[12px] text-ink-3">{sub}</div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {!inUse && (
            <Button className="!px-2 !py-0.5 text-[12px]" onClick={onUse}>
              Use
            </Button>
          )}
          <Button variant="ghost" className="!px-2 !py-0.5 text-[12px]" onClick={onTry} title="Play a random show on your desktop">
            Try now
          </Button>
          {onEdit && (
            <Button variant="ghost" className="!px-2 !py-0.5 text-[12px]" onClick={onEdit}>
              Edit
            </Button>
          )}
          {onDelete && (
            <Button variant="ghost" className="!px-2 !py-0.5 text-[12px]" onClick={onDelete}>
              Delete
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export function BuddySection() {
  const { settings, saveSettings, toast, confirm } = useApp();
  const [packs, setPacks] = useState<BuddyPack[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  // Missy (built in) first, then your own buddies.
  const load = () =>
    api
      .buddyPacks()
      .then((ps) => setPacks([...ps].sort((a, b) => Number(b.builtIn) - Number(a.builtIn))))
      .catch(() => setPacks([]));
  useEffect(() => {
    load();
    const un = listen("buddy-changed", load);
    return () => {
      un.then((f) => f());
    };
  }, []);
  if (!settings) return null;
  const b = settings.buddy;
  const setB = (p: Partial<typeof b>) => saveSettings({ ...settings, buddy: { ...b, ...p } });
  const replace = (p: BuddyPack) => setPacks((ps) => ps.map((x) => (x.id === p.id ? p : x)));
  const editingPack = packs.find((p) => p.id === editing) ?? null;
  const tryShow = (id: string) => api.buddyRoamNow(id).catch((e) => toast(String(e), "error"));

  // Radio group keys: arrows move between the modes you can pick (skipping "coming soon").
  const modeKeys = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const usable = MODES.filter((m) => !m.soon);
    const i = usable.findIndex((m) => m.id === b.mode);
    const next = usable[(i + step + usable.length) % usable.length];
    setB({ mode: next.id });
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-mode="${next.id}"]`)?.focus();
  };

  const create = async () => {
    try {
      const p = await api.buddyCreate(`My buddy ${packs.length + 1}`);
      setPacks((ps) => [...ps, p]);
      setEditing(p.id);
    } catch (e) {
      toast(String(e), "error");
    }
  };
  const importSheet = async () => {
    const path = await open({ multiple: false, filters: [{ name: "Buddy pack", extensions: ["json"] }] });
    if (typeof path !== "string") return;
    try {
      const p = await api.buddyImportSheet(path);
      await load();
      toast(`Imported “${p.name}” with ${Object.keys(p.animations).length} actions`);
    } catch (e) {
      toast(String(e), "error");
    }
  };

  return (
    <Section title="Buddy" desc="Your study buddy shows up in the app, on reminders and on the desktop. Missy comes with Studybell, or bring your own animated character.">
      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Desktop buddy" onKeyDown={modeKeys}>
        {MODES.map((m) => {
          const on = b.mode === m.id;
          return (
            <button
              key={m.id}
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              data-mode={m.id}
              disabled={m.soon}
              onClick={() => setB({ mode: m.id })}
              className={`rounded-lg border p-3 text-left transition-colors ${on ? "border-accent bg-accent-soft/40" : "border-line hover:border-line-strong"} ${m.soon ? "cursor-not-allowed opacity-60" : ""}`}
            >
              <div className="flex items-center gap-2 text-[13px] font-medium">
                {m.title} {m.soon && <Badge>Coming soon</Badge>}
              </div>
              <div className="mt-1 text-[12px] leading-snug text-ink-3">{m.desc}</div>
            </button>
          );
        })}
      </div>

      {b.mode === "roam" && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-line px-3 py-2.5 text-[13px] text-ink-2">
          Comes out about every
          <select value={b.roamMinutes ?? 30} onChange={(e) => setB({ roamMinutes: Number(e.target.value) })} className={input}>
            {[10, 20, 30, 45, 60, 90, 120].map((m) => (
              <option key={m} value={m}>
                {m < 60 ? `${m} minutes` : `${m / 60} hour${m === 60 ? "" : "s"}`}
              </option>
            ))}
          </select>
          <Button icon="clock" onClick={() => api.buddyRoamNow().catch((e) => toast(String(e), "error"))}>
            Play a show now
          </Button>
          <span className="text-[12px] text-ink-3">Drag your buddy to pick it up; let go and it drops back onto the bar.</span>
        </div>
      )}

      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        {packs.map((p) => (
          <PackCard
            key={p.id}
            inUse={b.pack === p.id}
            onUse={() => setB({ pack: p.id })}
            onTry={() => tryShow(p.id)}
            name={p.name}
            sub={p.builtIn ? "Comes with Studybell" : Object.keys(p.animations).length ? `${Object.keys(p.animations).length} of ${BUDDY_ACTIONS.length} actions` : "No images yet"}
            thumb={<PackThumb pack={p} />}
            onEdit={p.builtIn ? undefined : () => setEditing(editing === p.id ? null : p.id)}
            onDelete={p.builtIn ? undefined : async () => {
              const ok = await confirm({ title: `Delete “${p.name}”?`, body: "Its images are removed from Studybell. The files you uploaded from stay where they were.", confirm: "Delete", danger: true });
              if (!ok) return;
              try {
                await api.buddyDelete(p.id);
                if (editing === p.id) setEditing(null);
                await load();
              } catch (e) {
                toast(String(e), "error");
              }
            }}
          />
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button icon="upload" onClick={create}>
          New buddy from strips
        </Button>
        <Button icon="upload" onClick={importSheet}>
          Import sheet (buddy.json)
        </Button>
        <Button
          variant="ghost"
          icon="download"
          onClick={async () => {
            const dir = await open({ directory: true, title: "Where should the buddy kit go?" });
            if (typeof dir !== "string") return;
            try {
              const out = await api.buddySaveKit(dir);
              toast(`Buddy kit saved to ${out}`);
            } catch (e) {
              toast(String(e), "error");
            }
          }}
        >
          Download buddy kit
        </Button>
      </div>
      <p className="mt-2 text-[12px] text-ink-3">
        The kit has a step-by-step guide with ready-to-paste prompts for every action, a script that cleans up AI-generated images, and an example buddy.json.
      </p>

      {editingPack && <PackEditor key={editingPack.id} pack={editingPack} onPack={replace} onClose={() => setEditing(null)} />}

      <details className="mt-4 text-[12.5px] text-ink-2">
        <summary className="cursor-pointer text-ink-3 hover:text-ink">How to make a buddy</summary>
        <div className="mt-2 space-y-2 leading-relaxed">
          <p>
            Images are <b>PNG with a transparent background</b>. Every frame in a buddy has the same size; 128–256px squares work well. Draw walking and running facing
            right, and keep the character in the same spot in every frame so it doesn't jitter.
          </p>
          <p>
            <b>Strips:</b> one PNG per action, frames side by side in a single row. Square frames are counted automatically; otherwise enter the frame count before
            uploading.
          </p>
          <p>
            <b>Sheet:</b> one PNG with a row per action (or a few PNGs), plus a <code>buddy.json</code> next to it. Rows count from 0, and <code>file</code> overrides{" "}
            <code>image</code> for one action:
          </p>
          <pre className="selectable overflow-auto rounded-md bg-sunken p-3 font-mono text-[11.5px] leading-snug">{SHEET_EXAMPLE}</pre>
          <p>
            Actions: {BUDDY_ACTIONS.map((a) => a.id).join(", ")}.
          </p>
        </div>
      </details>
    </Section>
  );
}

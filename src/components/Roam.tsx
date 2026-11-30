import { useEffect, useRef, useState } from "react";
import { dragUntilDropped, windowPos } from "../lib/drag";
import { api } from "../lib/api";
import { RUN_SPEED, SPRITE, WALK_SPEED, bounds, buildShow, type Stage, type Step } from "../lib/roam";
import { MascotSvg } from "./Mascot";
import { animFor, currentPack, type LoadedPack } from "../lib/buddy";

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Plays one roaming show in the buddy window, moving the window itself along
 * the taskbar. You can grab the buddy: it dangles while held and falls back
 * onto the bar when you let go. Calls `onDone` when the show is over.
 */
export function Roam({ onDone, packId }: { onDone: () => void; packId?: string | null }) {
  const [action, setAction] = useState("idle");
  const [flip, setFlip] = useState(false);
  const [opacity, setOpacity] = useState(1);
  const [bubble, setBubble] = useState<string | null>(null);
  // Bumped to restart a one-shot animation (e.g. peek played a few times).
  const [take, setTake] = useState(0);
  // "Try now" on a buddy card plays the show with that buddy instead of the one in use.
  const [preview, setPreview] = useState<{ pack: LoadedPack | null } | undefined>(undefined);

  const pos = useRef({ x: 0, y: 0 });
  const held = useRef(false); // being dragged: the show waits
  const stage = useRef<Stage | null>(null);
  const drop = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    // Each run gets its own flag: React may start this effect twice (dev mode),
    // and a cancelled run must stay cancelled so two shows never fight over the window.
    const stopped = { current: false };
    // Window moves go out one at a time, newest position wins, so they never
    // pile up and keep sliding the buddy after a walk has ended.
    let inFlight: Promise<void> | null = null;
    let pending: { x: number; y: number } | null = null;
    const pump = () => {
      if (inFlight || !pending) return;
      const p = pending;
      pending = null;
      inFlight = api
        .buddyMove(Math.round(p.x), Math.round(p.y))
        .catch(() => {})
        .finally(() => {
          inFlight = null;
          pump();
        });
    };
    const move = (x: number, y: number) => {
      pos.current = { x, y };
      pending = { x, y };
      pump();
    };
    /** Wait until the window is where we last asked it to be. */
    const settled = async () => {
      while (inFlight || pending) await (inFlight ?? sleep(10));
    };
    // The show never changes the pose while the buddy is held: it dangles until dropped.
    const pose = (a: string) => {
      if (!held.current) setAction(a);
    };
    const waitWhileHeld = async () => {
      while (held.current && !stopped.current) await sleep(80);
    };
    /** Animate the window from where it is to (x, y) over `ms`, easing `ease`. */
    const glide = async (x: number, y: number, ms: number, ease: (t: number) => number = (t) => t) => {
      const from = { ...pos.current };
      if (reducedMotion() || ms <= 0) {
        move(x, y);
        return settled();
      }
      const t0 = performance.now();
      await new Promise<void>((done) => {
        const frame = () => {
          if (stopped.current) return done();
          if (held.current) return done(); // the user grabbed it mid-move
          const t = Math.min(1, (performance.now() - t0) / ms);
          const k = ease(t);
          move(from.x + (x - from.x) * k, from.y + (y - from.y) * k);
          if (t < 1) requestAnimationFrame(frame);
          else done();
        };
        requestAnimationFrame(frame);
      });
      await settled(); // nothing that follows (sit, sleep, …) may slide
    };

    const run = async (step: Step) => {
      await waitWhileHeld();
      if (stopped.current) return;
      switch (step.t) {
        case "place": {
          let x = step.x;
          if (step.atWall && showPack) {
            // The sprite is mirrored at the right edge, so the wall sits `edge` px from the frame's
            // left before mirroring; shift the window so it lands right on the screen edge.
            const peek = showPack.pack.animations.peek;
            const f = showPack.pack.frame;
            if (peek?.edge && f) x += (peek.edge / f.width) * SPRITE;
          }
          move(x, step.y);
          await settled();
          if (step.opacity !== undefined) setOpacity(step.opacity);
          return;
        }
        case "do":
          await settled();
          pose(step.action);
          if (step.flip !== undefined) setFlip(step.flip);
          if (step.bubble) setBubble(step.bubble);
          {
            // A long animation (e.g. a full peek with look-arounds) plays once, start to end.
            const a = step.full && showPack ? animFor(showPack.pack, step.action) : null;
            const long = a && a.action === step.action && a.anim.frames >= 6;
            const times = long ? 1 : (step.repeat ?? 1);
            const ms = long ? (a.anim.frames / Math.max(1, a.anim.fps)) * 1000 + 400 : step.ms;
            for (let i = 0; i < times; i++) {
              if (stopped.current) return;
              if (!held.current) setTake((n) => n + 1);
              await sleep(ms);
            }
          }
          setBubble(null);
          return;
        case "walk": {
          const dx = step.to - pos.current.x;
          if (Math.abs(dx) < 2) return;
          setFlip(dx < 0); // walk and run are drawn facing right
          pose(step.run ? "run" : "walk");
          await glide(step.to, pos.current.y, (Math.abs(dx) / (step.run ? RUN_SPEED : WALK_SPEED)) * 1000);
          // Come to a stop: stand still for a beat before doing anything else.
          pose("idle");
          await sleep(250);
          return;
        }
        case "fly":
          pose(step.action);
          await glide(pos.current.x, step.toY, step.ms, (t) => t * t); // gravity-ish
          return;
        case "fade":
          await settled();
          setOpacity(step.to);
          await sleep(step.ms);
          return;
      }
    };

    // The buddy this show uses: the previewed one ("Try now") or the one in use.
    let showPack: LoadedPack | null = currentPack();

    (async () => {
      if (packId === "ding") {
        showPack = null;
        setPreview({ pack: null });
      } else if (packId) {
        const pack = (await api.buddyPacks()).find((p) => p.id === packId);
        if (pack) {
          showPack = { pack, images: await api.buddyImages(packId) };
          setPreview({ pack: showPack });
        }
      }
      const s = await api.buddyStage();
      stage.current = s;
      const show = buildShow(s);
      for (const step of show.steps) {
        if (stopped.current) return;
        await run(step);
      }
      if (!stopped.current) onDone();
    })();

    // Dropped after a drag: fall back onto the bar from wherever it was let go.
    drop.current = async () => {
        if (stopped.current) return;
        pos.current = await windowPos();
        const s = stage.current;
        if (!s) {
          held.current = false;
          return;
        }
        const b = bounds(s);
        setAction("fall");
        const fromY = pos.current.y;
        const x = Math.min(Math.max(pos.current.x, b.minX), b.maxX);
        // held stays true, so the show waits until the buddy has landed
        const t0 = performance.now();
        const ms = Math.max(250, Math.sqrt(Math.abs(b.bar - fromY)) * 45);
        await new Promise<void>((done) => {
          const frame = () => {
            const t = Math.min(1, (performance.now() - t0) / ms);
            move(x, fromY + (b.bar - fromY) * t * t);
            if (t < 1) requestAnimationFrame(frame);
            else done();
          };
          requestAnimationFrame(frame);
        });
        await settled();
        setAction("land");
        await sleep(450);
        setAction("idle");
        held.current = false;
    };

    return () => {
      stopped.current = true;
      drop.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Press and move to drag; a plain click just says hi.
  const down = useRef<{ x: number; y: number } | null>(null);
  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button === 0) down.current = { x: e.screenX, y: e.screenY };
  };
  const onMouseMove = (e: React.MouseEvent) => {
    const d = down.current;
    if (d && Math.hypot(e.screenX - d.x, e.screenY - d.y) > 4) {
      down.current = null;
      held.current = true; // the show pauses and the buddy dangles until it's dropped
      setAction("dragged");
      setBubble(null);
      dragUntilDropped().then(() => drop.current?.());
    }
  };
  const onMouseUp = () => {
    if (!down.current) return;
    down.current = null;
    setBubble("Hi! Ready to study? 📚");
    setTimeout(() => setBubble(null), 2200);
  };

  return (
    <div
      className="flex h-screen w-screen flex-col items-center justify-end select-none"
      style={{ opacity, transition: "opacity 450ms ease" }}
      onMouseMove={onMouseMove}
    >
      {bubble && <div className="rise mb-1 max-w-[132px] rounded-lg bg-ink px-2 py-1 text-center text-[11.5px] leading-tight text-paper shadow">{bubble}</div>}
      <button onMouseDown={onMouseDown} onMouseUp={onMouseUp} className="block cursor-grab leading-[0] active:cursor-grabbing" aria-label="Your study buddy">
        <MascotSvg key={take} mood="happy" action={action} flip={flip} size={SPRITE} override={preview} />
      </button>
    </div>
  );
}

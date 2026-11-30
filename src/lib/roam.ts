/**
 * Roaming buddy shows: a random little performance on top of the taskbar (or
 * above the Dock). A show is an entrance, a few tricks with walks in between,
 * and an exit, picked from presets so it's different every time.
 */

export type Stage = { x: number; y: number; width: number; height: number };

/** One step of a show. Positions are the buddy window's top-left, in logical pixels. */
export type Step =
  | { t: "place"; x: number; y: number; opacity?: number }
  | { t: "do"; action: string; ms: number; flip?: boolean; bubble?: string }
  | { t: "walk"; to: number; run?: boolean }
  | { t: "fly"; toY: number; ms: number; action: string }
  | { t: "fade"; to: number; ms: number };

export const WIN = { w: 136, h: 156 };
export const WALK_SPEED = 70; // px per second
export const RUN_SPEED = 210;

const TIPS = [
  "A chapter a day keeps the backlog away!",
  "Psst… your plan misses you.",
  "Tiny steps still count.",
  "Water break? 💧",
  "Ready when you are!",
  "You've got this.",
];

type Rnd = () => number;
const pick = <T,>(r: Rnd, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];

/** Geometry of the stage: where the buddy can stand. */
export function bounds(s: Stage) {
  const bar = s.y + s.height - WIN.h; // standing on the taskbar
  const minX = s.x;
  const maxX = s.x + s.width - WIN.w;
  const at = (f: number) => Math.round(minX + (maxX - minX) * f);
  return { bar, minX, maxX, at, below: s.y + s.height + 20, above: s.y - WIN.h };
}

// ---------------------------------------------------------------- pieces

type B = ReturnType<typeof bounds>;

const entrances: Record<string, (b: B, r: Rnd) => Step[]> = {
  /** Peeks in from the right edge, then hops out. */
  peek: (b) => [
    { t: "place", x: b.maxX, y: b.bar },
    { t: "do", action: "peek", ms: 1600, flip: true },
    { t: "do", action: "idle", ms: 500, flip: true },
  ],
  /** Runs in from the left. */
  runIn: (b, r) => [
    { t: "place", x: b.minX - WIN.w, y: b.bar },
    { t: "walk", to: b.at(0.15 + r() * 0.2), run: true },
  ],
  /** Falls from the top of the screen and lands on the bar. */
  drop: (b, r) => [
    { t: "place", x: b.at(0.3 + r() * 0.4), y: b.above },
    { t: "fly", toY: b.bar, ms: 1100, action: "fall" },
    { t: "do", action: "land", ms: 450 },
  ],
  /** Fades in and waves hello. */
  appear: (b, r) => [
    { t: "place", x: b.at(0.2 + r() * 0.6), y: b.bar, opacity: 0 },
    { t: "fade", to: 1, ms: 500 },
    { t: "do", action: "wave", ms: 1600 },
  ],
};

const tricks: Record<string, (r: Rnd) => Step> = {
  jump: () => ({ t: "do", action: "jump", ms: 650 }),
  giggle: () => ({ t: "do", action: "giggle", ms: 2000 }),
  laugh: () => ({ t: "do", action: "laugh", ms: 3000 }),
  clap: () => ({ t: "do", action: "clap", ms: 1800 }),
  thumbsup: () => ({ t: "do", action: "thumbsup", ms: 1600 }),
  wave: () => ({ t: "do", action: "wave", ms: 1600 }),
  stretch: () => ({ t: "do", action: "stretch", ms: 2400 }),
  coffee: () => ({ t: "do", action: "coffee", ms: 3000 }),
  cheer: () => ({ t: "do", action: "cheer", ms: 1600 }),
  curious: () => ({ t: "do", action: "curious", ms: 2000 }),
  sit: () => ({ t: "do", action: "sit", ms: 2500 }),
  talk: (r) => ({ t: "do", action: "talk", ms: 2800, bubble: pick(r, TIPS) }),
};

const exits: Record<string, (b: B, r: Rnd) => Step[]> = {
  /** Jumps, then drops off the bar and out of sight. */
  jumpOff: (b) => [
    { t: "do", action: "jump", ms: 650 },
    { t: "fly", toY: b.below, ms: 700, action: "fall" },
  ],
  /** Runs off one side of the screen. */
  runOff: (b, r) => [{ t: "walk", to: r() < 0.5 ? b.minX - WIN.w - 10 : b.maxX + WIN.w + 10, run: true }],
  /** Waves goodbye and fades away. */
  waveBye: () => [
    { t: "do", action: "wave", ms: 1600 },
    { t: "fade", to: 0, ms: 600 },
  ],
  /** Sits down, dozes off, fades out. */
  doze: () => [
    { t: "do", action: "sit", ms: 1500 },
    { t: "do", action: "sleep", ms: 3200 },
    { t: "fade", to: 0, ms: 1200 },
  ],
  /** Walks back to the right edge and slips away. */
  slipAway: (b) => [
    { t: "walk", to: b.maxX },
    { t: "do", action: "peek", ms: 900, flip: true },
    { t: "fade", to: 0, ms: 300 },
  ],
};

/** Walk somewhere (between `lo` and `hi` of the width), then do each trick. */
function middle(b: B, r: Rnd, names: string[], lo = 0.2, hi = 0.8): Step[] {
  return names.flatMap((n, i) => [
    ...(i % 2 === 0 ? [{ t: "walk", to: b.at(lo + r() * (hi - lo)) } as Step] : []),
    tricks[n](r),
  ]);
}

/** The shows. Each mixes a fixed idea with random positions. */
export const PRESETS: Record<string, (b: B, r: Rnd) => Step[]> = {
  party: (b, r) => [...entrances.peek(b, r), { t: "walk", to: b.at(0.45 + r() * 0.15) }, ...["jump", "giggle", "jump", "laugh"].map((n) => tricks[n](r)), ...exits.jumpOff(b, r)],
  stroll: (b, r) => [...entrances.runIn(b, r), ...middle(b, r, ["stretch", "wave", "coffee"]), ...exits.runOff(b, r)],
  dropIn: (b, r) => [...entrances.drop(b, r), ...middle(b, r, ["clap", "thumbsup", "cheer"]), ...exits.waveBye(b, r)],
  sleepy: (b, r) => [...entrances.peek(b, r), { t: "walk", to: b.at(0.6 + r() * 0.2) }, tricks.stretch(r), ...exits.doze(b, r)],
  chatty: (b, r) => [...entrances.appear(b, r), tricks.talk(r), ...middle(b, r, ["curious", "jump"]), ...exits.slipAway(b, r)],
  surprise: (b, r) => {
    const names = Object.keys(tricks);
    const picked = Array.from({ length: 2 + Math.floor(r() * 3) }, () => pick(r, names));
    return [...pick(r, Object.values(entrances))(b, r), ...middle(b, r, picked), ...pick(r, Object.values(exits))(b, r)];
  },
};

/** A random show for this screen. */
export function buildShow(stage: Stage, r: Rnd = Math.random): { name: string; steps: Step[] } {
  const name = pick(r, Object.keys(PRESETS));
  return { name, steps: PRESETS[name](bounds(stage), r) };
}

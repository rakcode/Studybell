/**
 * Roaming buddy shows: a random little performance on top of the taskbar (or
 * above the Dock). A show is an entrance, a few tricks with short walks in
 * between (staying near where the buddy came in), and an exit, picked from
 * presets so it's different every time.
 */

export type Stage = { x: number; y: number; width: number; height: number };

/** One step of a show. Positions are the buddy window's top-left, in logical pixels. */
export type Step =
  | { t: "place"; x: number; y: number; opacity?: number }
  /**
   * Play an action in place. `repeat` restarts it that many times (for short
   * one-shot animations). With `full`, a long animation (6+ frames) plays
   * once from start to end instead, and `ms`/`repeat` only apply to short ones.
   */
  | { t: "do"; action: string; ms: number; flip?: boolean; bubble?: string; repeat?: number; full?: boolean }
  | { t: "walk"; to: number; run?: boolean }
  | { t: "fly"; toY: number; ms: number; action: string }
  | { t: "fade"; to: number; ms: number };

export const WIN = { w: 136, h: 156 };
/** The sprite is drawn this big, centred in the window. */
export const SPRITE = 92;
/** Gap between the window's side and the sprite's box. The peek frames have the
 * "wall" at the box's edge, so peeking windows hang this far off-screen to put
 * the wall exactly on the screen edge. */
const EDGE_INSET = (WIN.w - SPRITE) / 2;
/** Sprites keep a sliver of empty space under the feet; sink the window by that much so the feet touch the bar. */
const FOOT_GAP = 2;
export const WALK_SPEED = 55; // px per second
export const RUN_SPEED = 190;

/** How far a stroll goes from where the buddy came in, in px. */
const ROAM_RANGE = 230;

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
  // Standing on the taskbar: the work area ends exactly where the taskbar (or Dock) begins.
  const bar = s.y + s.height - WIN.h + FOOT_GAP;
  const minX = s.x;
  const maxX = s.x + s.width - WIN.w;
  const at = (f: number) => Math.round(minX + (maxX - minX) * f);
  const clamp = (x: number) => Math.min(Math.max(x, minX), maxX);
  return { bar, minX, maxX, at, clamp, below: s.y + s.height + 20, above: s.y - WIN.h, peekX: maxX + EDGE_INSET };
}

type B = ReturnType<typeof bounds>;

/** An entrance, and where the buddy ends up (its "home" for the rest of the show). */
type Entrance = (b: B, r: Rnd) => { steps: Step[]; home: number };

const entrances: Record<string, Entrance> = {
  /** Peeks in from the right edge a few times, then hops out. */
  peek: (b, r) => ({
    home: b.maxX,
    steps: [
      { t: "place", x: b.peekX, y: b.bar },
      { t: "do", action: "peek", ms: 750, flip: true, repeat: 2 + Math.floor(r() * 2), full: true },
      { t: "do", action: "idle", ms: 600, flip: true },
    ],
  }),
  /** Runs in a little way from the left edge. */
  runIn: (b, r) => {
    const home = b.clamp(b.minX + 80 + r() * 160);
    return {
      home,
      steps: [
        { t: "place", x: b.minX - WIN.w, y: b.bar },
        { t: "walk", to: home, run: true },
      ],
    };
  },
  /** Falls from the top of the screen and lands on the bar. */
  drop: (b, r) => {
    const home = b.at(0.15 + r() * 0.7);
    return {
      home,
      steps: [
        { t: "place", x: home, y: b.above },
        { t: "fly", toY: b.bar, ms: 1100, action: "fall" },
        { t: "do", action: "land", ms: 450 },
      ],
    };
  },
  /** Fades in and waves hello. */
  appear: (b, r) => {
    const home = b.at(0.15 + r() * 0.7);
    return {
      home,
      steps: [
        { t: "place", x: home, y: b.bar, opacity: 0 },
        { t: "fade", to: 1, ms: 500 },
        { t: "do", action: "wave", ms: 1600 },
      ],
    };
  },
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

/** A short stroll from home: 60–ROAM_RANGE px either way, kept on screen. */
const stroll = (b: B, r: Rnd, home: number): Step => {
  const dist = 60 + r() * (ROAM_RANGE - 60);
  let to = home + (r() < 0.5 ? -dist : dist);
  if (to < b.minX || to > b.maxX) to = home + (to < b.minX ? dist : -dist); // turn back at the edges
  return { t: "walk", to: b.clamp(to) };
};

const exits: Record<string, (b: B, r: Rnd, home: number) => Step[]> = {
  /** Jumps, then drops off the bar and out of sight. */
  jumpOff: (b) => [
    { t: "do", action: "jump", ms: 650 },
    { t: "fly", toY: b.below, ms: 700, action: "fall" },
  ],
  /** Runs off the nearest side of the screen. */
  runOff: (b, _r, home) => [{ t: "walk", to: home > (b.minX + b.maxX) / 2 ? b.maxX + WIN.w + 10 : b.minX - WIN.w - 10, run: true }],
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
  /** Slips away: fades out right where it stands, with a last peek if it's at the edge. */
  slipAway: (b, _r, home) =>
    home >= b.maxX - 300
      ? [
          { t: "walk", to: b.peekX },
          { t: "do", action: "peek", ms: 700, flip: true },
          { t: "fade", to: 0, ms: 300 },
        ]
      : [
          { t: "do", action: "giggle", ms: 1200 },
          { t: "fade", to: 0, ms: 500 },
        ],
};

/** Tricks with a short stroll before every other one. */
function middle(b: B, r: Rnd, home: number, names: string[]): Step[] {
  return names.flatMap((n, i) => [...(i % 2 === 0 ? [stroll(b, r, home)] : []), tricks[n](r)]);
}

const show = (e: Entrance, names: (r: Rnd) => string[], exit: (b: B, r: Rnd, home: number) => Step[]) => (b: B, r: Rnd) => {
  const { steps, home } = e(b, r);
  return [...steps, ...middle(b, r, home, names(r)), ...exit(b, r, home)];
};

/** The shows. Each mixes a fixed idea with random positions. */
export const PRESETS: Record<string, (b: B, r: Rnd) => Step[]> = {
  party: show(entrances.peek, () => ["jump", "giggle", "jump", "laugh"], exits.jumpOff),
  stroll: show(entrances.runIn, () => ["stretch", "wave", "coffee"], exits.runOff),
  dropIn: show(entrances.drop, () => ["clap", "thumbsup", "cheer"], exits.waveBye),
  sleepy: show(entrances.peek, () => ["stretch"], exits.doze),
  chatty: show(entrances.appear, () => ["talk", "curious", "jump"], exits.slipAway),
  surprise: (b, r) => {
    const names = Object.keys(tricks);
    return show(
      pick(r, Object.values(entrances)),
      () => Array.from({ length: 2 + Math.floor(r() * 3) }, () => pick(r, names)),
      pick(r, Object.values(exits)),
    )(b, r);
  },
};

/** A random show for this screen. */
export function buildShow(stage: Stage, r: Rnd = Math.random): { name: string; steps: Step[] } {
  const name = pick(r, Object.keys(PRESETS));
  return { name, steps: PRESETS[name](bounds(stage), r) };
}

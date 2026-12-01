import { useEffect, useSyncExternalStore } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type BuddyAnim, type BuddyPack } from "./api";
import type { Mood } from "../components/Mascot";

/** Actions a custom buddy can have, in the order Settings shows them. Only idle is needed. */
export const BUDDY_ACTIONS: { id: string; label: string; when: string; loop: boolean; group: "core" | "mood" | "move" }[] = [
  { id: "idle", label: "Idle", when: "Default. Blinking or breathing.", loop: true, group: "core" },
  { id: "focus", label: "Focus", when: "During a study session.", loop: true, group: "core" },
  { id: "wave", label: "Wave", when: "Saying hello.", loop: false, group: "core" },
  { id: "timesup", label: "Time's up", when: "The daily “time to learn” reminder.", loop: true, group: "core" },
  { id: "cheer", label: "Cheer", when: "Session done, streaks.", loop: true, group: "mood" },
  { id: "curious", label: "Curious", when: "Questions, previews.", loop: true, group: "mood" },
  { id: "worried", label: "Worried", when: "A few items behind.", loop: true, group: "mood" },
  { id: "angry", label: "Angry", when: "Far behind plan.", loop: true, group: "mood" },
  { id: "sleep", label: "Sleep", when: "Snoozed or late at night.", loop: true, group: "mood" },
  { id: "giggle", label: "Giggle", when: "Ticking off a chapter or task.", loop: true, group: "mood" },
  { id: "laugh", label: "Laugh", when: "Big wins: a finished course, streak milestones.", loop: true, group: "mood" },
  { id: "thumbsup", label: "Thumbs up", when: "A study session is saved.", loop: true, group: "mood" },
  { id: "clap", label: "Clap", when: "Everything in this week is done.", loop: true, group: "mood" },
  { id: "trophy", label: "Trophy", when: "A certificate earned, or the plan finished.", loop: true, group: "mood" },
  { id: "sad", label: "Sad", when: "A streak ends.", loop: true, group: "mood" },
  { id: "write", label: "Write", when: "Writing today's notes.", loop: true, group: "core" },
  { id: "stretch", label: "Stretch", when: "A break after a long focus stretch.", loop: true, group: "core" },
  { id: "coffee", label: "Coffee", when: "Reminder snoozed.", loop: true, group: "core" },
  { id: "point", label: "Point", when: "Showing where to click (first run, empty pages).", loop: true, group: "core" },
  { id: "covereyes", label: "Cover eyes", when: "Not peeking while you type your PIN.", loop: true, group: "core" },
  { id: "talk", label: "Talk", when: "Saying something on the desktop.", loop: true, group: "move" },
  { id: "walk", label: "Walk", when: "Roaming. Draw it facing right.", loop: true, group: "move" },
  { id: "run", label: "Run", when: "Hurrying over for a reminder.", loop: true, group: "move" },
  { id: "turn", label: "Turn", when: "Changing direction.", loop: false, group: "move" },
  { id: "sit", label: "Sit", when: "Resting between walks.", loop: true, group: "move" },
  { id: "jump", label: "Jump", when: "Small celebration.", loop: false, group: "move" },
  { id: "fall", label: "Fall", when: "After you drop it mid-air.", loop: true, group: "move" },
  { id: "land", label: "Land", when: "Hitting the taskbar.", loop: false, group: "move" },
  { id: "dragged", label: "Dragged", when: "Dangling while you hold it.", loop: true, group: "move" },
  { id: "peek", label: "Peek", when: "Peeking in from the screen edge.", loop: true, group: "move" },
];

const MOOD_ACTION: Record<Mood, string> = {
  happy: "idle",
  cheer: "cheer",
  curious: "curious",
  worried: "worried",
  stern: "angry",
  sleepy: "sleep",
  focus: "focus",
};

/** What to play when a pack lacks an action (before falling back to idle). */
const FALLBACK: Record<string, string> = {
  timesup: "wave",
  giggle: "cheer",
  laugh: "cheer",
  clap: "cheer",
  thumbsup: "cheer",
  trophy: "cheer",
  sad: "worried",
  write: "focus",
  stretch: "idle",
  coffee: "sleep",
  point: "talk",
  covereyes: "curious",
};

export const defaultLoop = (action: string) => BUDDY_ACTIONS.find((a) => a.id === action)?.loop ?? true;

/** The animation to play for an action, falling back to idle, then to anything the pack has. */
export function animFor(pack: BuddyPack, action: string): { action: string; anim: BuddyAnim } | null {
  const chain = [action];
  while (FALLBACK[chain[chain.length - 1]] && chain.length < 4) chain.push(FALLBACK[chain[chain.length - 1]]);
  for (const a of [...chain, "idle"]) if (pack.animations[a]) return { action: a, anim: pack.animations[a] };
  const first = Object.entries(pack.animations)[0];
  return first ? { action: first[0], anim: first[1] } : null;
}

export const moodAction = (mood: Mood) => MOOD_ACTION[mood];

// ---------------------------------------------------------------- active pack (shared per window)

export type LoadedPack = { pack: BuddyPack; images: Record<string, string> };

let active: LoadedPack | null = null;
let started = false;
let generation = 0;
const subs = new Set<() => void>();

async function reload() {
  // Reloads can overlap (several events in a row); only the newest one may publish.
  const mine = ++generation;
  let next: LoadedPack | null = null;
  try {
    const s = await api.getSettings();
    const packs = await api.buddyPacks();
    // The chosen buddy, or Missy if it's missing (deleted, or never had any images).
    const chosen = packs.find((p) => p.id === s.buddy?.pack && Object.keys(p.animations).length);
    const pack = chosen ?? packs.find((p) => p.builtIn);
    if (pack) next = { pack, images: await api.buddyImages(pack.id) };
  } catch {
    next = null;
  }
  if (mine !== generation) return;
  active = next;
  subs.forEach((f) => f());
}

function subscribe(f: () => void) {
  subs.add(f);
  if (!started) {
    started = true;
    reload();
    listen("settings-changed", reload);
    listen("buddy-changed", reload);
  }
  return () => subs.delete(f);
}

/** The buddy in use right now (null until it has loaded), outside React. */
export const currentPack = () => active;

/** The buddy in use (null until it has loaded). */
export function useActivePack(): LoadedPack | null {
  return useSyncExternalStore(subscribe, () => active);
}

/** Changes whenever a pack's images or timing change, to know when to reload previews. */
export const packVersion = (p: BuddyPack) => JSON.stringify([p.animations, p.sizes, p.rev]);

/** Images of any pack, for previews in Settings. */
export function usePackImages(pack: BuddyPack | null, version: string, set: (imgs: Record<string, string>) => void) {
  useEffect(() => {
    if (!pack || !Object.keys(pack.animations).length) return set({});
    api.buddyImages(pack.id).then(set).catch(() => set({}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pack?.id, version]);
}

// ---------------------------------------------------------------- reactions (giggle / laugh)

/** How long each reaction plays before the buddy goes back to its mood. */
const REACTION_MS: Record<string, number> = { giggle: 2600, thumbsup: 2600, clap: 3200, trophy: 3600, laugh: 4200 };

let reaction: string | null = null;
let reactionTimer: ReturnType<typeof setTimeout> | undefined;
let reactStarted = false;
const reactSubs = new Set<() => void>();

function subscribeReaction(f: () => void) {
  reactSubs.add(f);
  if (!reactStarted) {
    reactStarted = true;
    listen<string>("buddy:react", (e) => {
      reaction = e.payload;
      reactSubs.forEach((g) => g());
      clearTimeout(reactionTimer);
      reactionTimer = setTimeout(() => {
        reaction = null;
        reactSubs.forEach((g) => g());
      }, REACTION_MS[e.payload] ?? 3000);
    });
  }
  return () => reactSubs.delete(f);
}

/** A short reaction the app asked every buddy to play right now, or null. */
export function useReaction(): string | null {
  return useSyncExternalStore(subscribeReaction, () => reaction);
}

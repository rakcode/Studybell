import type { ReactNode } from "react";
import { animFor, moodAction, useActivePack, useReaction, type LoadedPack } from "../lib/buddy";
import { Sprite } from "./Sprite";

/**
 * The study buddy: Missy (built in) or a custom buddy pack, drawn as an
 * animated sprite. Moods map to actions (see lib/buddy.ts).
 */
export type Mood = "happy" | "cheer" | "curious" | "worried" | "stern" | "sleepy" | "focus";

type MascotProps = {
  mood?: Mood;
  size?: number;
  animate?: boolean;
  action?: string;
  flip?: boolean;
  /** Show this buddy instead of the one in use. */
  override?: { pack: LoadedPack | null };
};

export function MascotSvg(props: MascotProps) {
  const inner = <MascotInner {...props} />;
  return props.flip ? <span style={{ display: "block", transform: "scaleX(-1)" }}>{inner}</span> : inner;
}

function MascotInner({ mood = "happy", size = 96, animate = true, action, override }: MascotProps) {
  const active = useActivePack();
  const buddy = override?.pack ?? active;
  // A short reaction (giggle, laugh, clap…) briefly takes over; the pack's fallbacks pick the closest animation.
  const reaction = useReaction();
  if (reaction && animate) action = reaction;
  const pick = buddy && animFor(buddy.pack, action ?? moodAction(mood));
  const src = pick && buddy.images[pick.anim.file];
  // Until the buddy has loaded (a split second at start-up), keep its space.
  if (!buddy || !pick || !src) return <div style={{ width: size, height: size }} aria-hidden />;
  return <Sprite pack={buddy.pack} src={src} action={pick.action} anim={animate ? pick.anim : { ...pick.anim, frames: 1 }} size={size} />;
}

/** Mascot with an optional speech bubble to its right. */
export function Mascot({ mood = "happy", size = 72, children, className = "", action }: { mood?: Mood; size?: number; children?: ReactNode; className?: string; action?: string }) {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <div className="shrink-0">
        <MascotSvg mood={mood} size={size} action={action} />
      </div>
      {children && (
        <div className="relative rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[13.5px] leading-snug text-ink shadow-sm">
          <span className="absolute top-1/2 -left-[6px] h-3 w-3 -translate-y-1/2 rotate-45 border-b border-l border-line bg-surface" />
          {children}
        </div>
      )}
    </div>
  );
}

/** Pick a mood from the plan state, so your buddy reacts to how you're doing. */
export function moodFor(opts: { behind?: number; doneToday?: boolean; streak?: number; sessionActive?: boolean }): Mood {
  if (opts.sessionActive) return "focus";
  if ((opts.behind ?? 0) >= 6) return "stern";
  if ((opts.behind ?? 0) > 0) return "worried";
  if (opts.doneToday) return "cheer";
  return "happy";
}

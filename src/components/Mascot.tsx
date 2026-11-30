import type { ReactNode } from "react";
import { animFor, moodAction, useActivePack, useReaction, type LoadedPack } from "../lib/buddy";
import { Sprite } from "./Sprite";

/**
 * Ding, the Studybell mascot: a small golden bell with a face.
 * Pure SVG + CSS animations (see .ding-* in index.css); respects reduced motion.
 */
export type Mood = "happy" | "cheer" | "curious" | "worried" | "stern" | "sleepy" | "focus";

const INK = "#2a2118";

function Face({ mood }: { mood: Mood }) {
  const eyes =
    mood === "sleepy" ? (
      <g stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none">
        <path d="M42 60 q6 4 12 0" />
        <path d="M66 60 q6 4 12 0" />
      </g>
    ) : (
      <g className="ding-eyes">
        <ellipse cx="48" cy="59" rx="5" ry={mood === "curious" ? 7 : 6} fill={INK} />
        <ellipse cx="72" cy="59" rx="5" ry={mood === "curious" ? 5 : 6} fill={INK} />
        <circle cx="50" cy="56.5" r="1.8" fill="#fff" />
        <circle cx="74" cy="56.5" r="1.8" fill="#fff" />
        {mood === "focus" && (
          <g stroke={INK} strokeWidth={2} fill="none" opacity={0.85}>
            <circle cx="48" cy="59" r="9" />
            <circle cx="72" cy="59" r="9" />
            <path d="M57 58 h6" />
          </g>
        )}
      </g>
    );

  const brows = {
    worried: (
      <g stroke={INK} strokeWidth={2.6} strokeLinecap="round">
        <path d="M41 48 l10 -4" />
        <path d="M79 48 l-10 -4" />
      </g>
    ),
    stern: (
      <g stroke={INK} strokeWidth={3} strokeLinecap="round">
        <path d="M41 45 l11 5" />
        <path d="M79 45 l-11 5" />
      </g>
    ),
    curious: (
      <g stroke={INK} strokeWidth={2.6} strokeLinecap="round">
        <path d="M42 46 q6 -5 12 -1" />
      </g>
    ),
  }[mood as "worried" | "stern" | "curious"];

  const mouth = {
    happy: <path d="M52 71 q8 8 16 0" stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none" />,
    focus: <path d="M54 72 q6 4 12 0" stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none" />,
    cheer: (
      <g>
        <path d="M50 68 q10 16 20 0 z" fill={INK} />
        <path d="M54 73 q6 5 12 0 q-6 -2 -12 0z" fill="#e8746a" />
      </g>
    ),
    curious: <circle cx="62" cy="73" r="3.4" fill={INK} />,
    worried: <path d="M52 75 q4 -4 8 0 q4 4 8 0" stroke={INK} strokeWidth={2.8} strokeLinecap="round" fill="none" />,
    stern: <path d="M53 73 h14" stroke={INK} strokeWidth={3.2} strokeLinecap="round" />,
    sleepy: <ellipse cx="60" cy="73" rx="3" ry="2.2" fill={INK} />,
  }[mood];

  return (
    <g>
      {eyes}
      {brows}
      <ellipse cx="40" cy="68" rx="5" ry="3" fill="#e8746a" opacity={mood === "stern" ? 0.75 : 0.45} />
      <ellipse cx="80" cy="68" rx="5" ry="3" fill="#e8746a" opacity={mood === "stern" ? 0.75 : 0.45} />
      {mouth}
    </g>
  );
}

/** The buddy in use: a custom sprite pack if one is chosen in Settings, otherwise Ding. */
type MascotProps = {
  mood?: Mood;
  size?: number;
  animate?: boolean;
  action?: string;
  flip?: boolean;
  /** Show this buddy instead of the one in use (`pack: null` = Ding). */
  override?: { pack: LoadedPack | null };
};

export function MascotSvg(props: MascotProps) {
  const inner = <MascotInner {...props} />;
  return props.flip ? <span style={{ display: "block", transform: "scaleX(-1)" }}>{inner}</span> : inner;
}

function MascotInner({ mood = "happy", size = 96, animate = true, action, override }: MascotProps) {
  const active = useActivePack();
  const custom = override ? override.pack : active;
  const reaction = useReaction();
  // A giggle/laugh reaction briefly takes over; buddies without it cheer instead.
  if (reaction && animate) {
    if (custom) action = reaction; // the pack's fallbacks pick the closest animation
    else {
      mood = "cheer";
      action = undefined;
    }
  }
  const pick = custom && animFor(custom.pack, action ?? moodAction(mood));
  if (custom && pick) {
    const src = custom.images[pick.anim.file];
    if (src) return <Sprite pack={custom.pack} src={src} action={pick.action} anim={animate ? pick.anim : { ...pick.anim, frames: 1 }} size={size} />;
  }
  return <DingSvg mood={mood} size={size} animate={animate} />;
}

/** Ding, the built-in buddy. */
export function DingSvg({ mood = "happy", size = 96, animate = true }: { mood?: Mood; size?: number; animate?: boolean }) {
  const armsUp = mood === "cheer";
  return (
    <svg width={size} height={size} viewBox="0 0 120 124" className={animate ? `ding ding-${mood}` : "ding"} aria-hidden>
      <g className="ding-body">
        {/* arms */}
        <g stroke="#b9832a" strokeWidth={5} strokeLinecap="round" fill="none">
          {armsUp ? (
            <>
              <path className="ding-arm-l" d="M28 66 q-10 -8 -12 -20" />
              <path className="ding-arm-r" d="M92 66 q10 -8 12 -20" />
            </>
          ) : mood === "stern" ? (
            <>
              <path d="M28 70 q-8 2 -6 10" />
              <path d="M92 70 q8 2 6 10" />
            </>
          ) : (
            <>
              <path d="M28 72 q-9 4 -11 12" />
              <path className={mood === "curious" ? "ding-arm-r" : ""} d={mood === "curious" ? "M92 68 q10 -4 12 -14" : "M92 72 q9 4 11 12"} />
            </>
          )}
        </g>
        {/* bell */}
        <circle cx="60" cy="13" r="6.5" fill="#d79a32" />
        <path d="M60 18c-27 0-35 22-35 42v17c0 6-5 10-10 13h90c-5-3-10-7-10-13V60c0-20-8-42-35-42z" fill="#f1bd4f" />
        <path d="M60 18c-27 0-35 22-35 42v17c0 6-5 10-10 13h14c4-3 7-7 7-13V60c0-16 6-34 24-41z" fill="#ffd77a" opacity={0.55} />
        <rect x="12" y="88" width="96" height="11" rx="5.5" fill="#d79a32" />
        <circle className="ding-clapper" cx="60" cy="108" r="7.5" fill="#b9832a" />
        <Face mood={mood} />
      </g>
      {mood === "sleepy" && (
        <g className="ding-zz" fill="#7c827c" fontFamily="Georgia, serif" fontWeight={700}>
          <text x="96" y="30" fontSize="14">z</text>
          <text x="104" y="18" fontSize="10">z</text>
        </g>
      )}
      {mood === "cheer" && (
        <g className="ding-sparkle" fill="#f1bd4f">
          <path d="M14 20l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" />
          <path d="M104 30l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" />
        </g>
      )}
      {mood === "curious" && (
        <text className="ding-q" x="98" y="34" fontSize="20" fontWeight={700} fill="#1f4d43" fontFamily="Georgia, serif">
          ?
        </text>
      )}
    </svg>
  );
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

/** Pick a mood from the plan state, so Ding reacts to how you're doing. */
export function moodFor(opts: { behind?: number; doneToday?: boolean; streak?: number; sessionActive?: boolean }): Mood {
  if (opts.sessionActive) return "focus";
  if ((opts.behind ?? 0) >= 6) return "stern";
  if ((opts.behind ?? 0) > 0) return "worried";
  if (opts.doneToday) return "cheer";
  return "happy";
}

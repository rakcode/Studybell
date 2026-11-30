import { useEffect, useState } from "react";
import type { BuddyAnim, BuddyPack } from "../lib/api";
import { defaultLoop } from "../lib/buddy";

const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Plays one row of a sprite image, frame by frame, scaled to fit a size×size box.
 * Pixel-art frames (64px or smaller) stay crisp.
 */
export function Sprite({ pack, src, action, anim, size }: { pack: BuddyPack; src: string; action: string; anim: BuddyAnim; size: number }) {
  const [i, setI] = useState(0);
  const loop = anim.loop ?? defaultLoop(action);
  useEffect(() => {
    setI(0);
    if (anim.frames <= 1 || reducedMotion()) return;
    const t = setInterval(() => setI((x) => (x + 1 < anim.frames ? x + 1 : loop ? 0 : x)), 1000 / Math.max(1, anim.fps));
    return () => clearInterval(t);
  }, [src, anim.row, anim.frames, anim.fps, loop]);

  const f = pack.frame;
  const img = pack.sizes[anim.file];
  if (!f || !img) return <div style={{ width: size, height: size }} />;
  const scale = size / Math.max(f.width, f.height);
  return (
    <div aria-hidden style={{ width: size, height: size, display: "grid", placeItems: "center" }}>
      <div
        style={{
          width: f.width * scale,
          height: f.height * scale,
          backgroundImage: `url(${src})`,
          backgroundRepeat: "no-repeat",
          backgroundSize: `${img[0] * scale}px ${img[1] * scale}px`,
          backgroundPosition: `${-i * f.width * scale}px ${-anim.row * f.height * scale}px`,
          imageRendering: Math.max(f.width, f.height) <= 64 ? "pixelated" : "auto",
        }}
      />
    </div>
  );
}

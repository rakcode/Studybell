import { getCurrentWindow } from "@tauri-apps/api/window";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Let the user drag the current window, and resolve once they let go.
 * On Windows `startDragging` only returns when the mouse button is released;
 * where it returns straight away, we also wait until the window stops moving.
 */
export async function dragUntilDropped(): Promise<void> {
  const w = getCurrentWindow();
  let lastMove = performance.now();
  const un = await w.onMoved(() => (lastMove = performance.now()));
  try {
    await w.startDragging();
  } catch {
    /* not draggable right now */
  }
  while (performance.now() - lastMove < 250) await sleep(50);
  un();
}

/** The window's top-left corner in logical pixels. */
export async function windowPos(): Promise<{ x: number; y: number }> {
  const w = getCurrentWindow();
  const [p, f] = await Promise.all([w.outerPosition(), w.scaleFactor()]);
  return { x: p.x / f, y: p.y / f };
}

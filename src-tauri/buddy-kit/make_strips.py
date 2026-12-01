"""Studybell buddy kit: turn AI-generated sprite rows into clean buddy strips.

Put one image per action in a folder (idle.png, wave.png, ...), each a single
row of frames on a flat magenta (#FF00FF) background. Then run:

    pip install pillow numpy scipy
    python make_strips.py <folder> --name "My Buddy"

It writes strip-<action>.png, buddy.json and preview.png into the same folder.
Import buddy.json in Studybell: Settings -> Buddy -> Import sheet (buddy.json).

Only idle.png is required; missing actions are skipped (the app falls back to
the closest one it has).
"""
import argparse, json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

# action: (frames you asked for, frames per second, loop)
ACTIONS = {
    "idle": (4, 5, True), "focus": (4, 4, True), "wave": (4, 8, True), "timesup": (6, 6, True),
    "write": (4, 4, True), "stretch": (4, 4, True), "coffee": (4, 4, True), "point": (4, 6, True),
    "covereyes": (4, 5, True),
    "cheer": (4, 8, True), "curious": (4, 5, True), "worried": (4, 6, True), "angry": (4, 6, True),
    "sleep": (4, 3, True), "giggle": (4, 8, True), "laugh": (6, 8, True), "clap": (4, 8, True),
    "thumbsup": (4, 6, True), "trophy": (4, 6, True), "sad": (4, 4, True),
    "talk": (4, 6, True), "walk": (6, 8, True), "run": (6, 12, True), "turn": (3, 8, False),
    "sit": (2, 2, True), "jump": (4, 8, False), "fall": (2, 8, True), "land": (3, 8, False),
    "dragged": (3, 6, True), "peek": (8, 5, False),
}

# Image generators sometimes draw a pose bigger or smaller than the rest.
# If an action looks too big or small in preview.png, add it here and run again:
# e.g. {"laugh": 1.5, "sit": 0.8}  (1.5 = 50% bigger)
# For reference, Missy (the buddy that comes with Studybell) needed:
#   {"focus": 0.85, "wave": 0.95, "timesup": 1.05, "write": 0.85, "covereyes": 0.936, "sleep": 0.95, "laugh": 1.6, "walk": 1.1, "run": 1.25, "sit": 0.82, "jump": 1.0, "dragged": 0.95, "peek": 1.303, "stretch": 0.97, "coffee": 0.964, "point": 0.961, "cheer": 1.035, "curious": 0.976, "worried": 0.964, "angry": 0.959, "clap": 0.964, "thumbsup": 0.97, "trophy": 0.967, "talk": 0.961, "turn": 0.964, "land": 0.959}
SCALE_FIX: dict[str, float] = {}

# Poses that don't stand upright (lying, flying): centre the whole body.
WIDE_POSES = ("laugh", "sit", "fall", "dragged")
# Peeking from behind a wall: in every frame but the last, the character is cut
# off by the wall (the left edge of the frame). The last frame stands fully out,
# placed exactly like idle; the wall edge is pinned to match, and its position
# is saved as "edge" so Studybell can put it right on the screen edge.
EDGE_POSES = ("peek",)

BG = np.array([252, 3, 252], float)  # the magenta background
CELL = 192                           # output frame size in pixels (square)
CELL_FILL = 0.86                     # idle's height as a share of the frame


def key(img):
    """RGBA with the magenta removed; soft edges unmixed from the background."""
    a = np.asarray(img.convert("RGB"), float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    t = np.clip((np.minimum(r, b) - g - 70) / 100, 0, 1) * (np.abs(r - b) < 70)
    # Pale magenta (magenta blended with white, e.g. smudges at image edges) is background too.
    t = np.maximum(t, ((r > 235) & (b > 235) & (g < 215) & (np.abs(r - b) < 20)).astype(float))
    alpha = 1 - t
    alpha[alpha < 0.08] = 0
    rgb = np.clip((a - (1 - alpha)[..., None] * BG) / np.maximum(alpha, 1e-3)[..., None], 0, 255)
    solid = alpha > 0.5
    lab, n = ndimage.label(solid)
    sizes = ndimage.sum(solid, lab, range(1, n + 1))
    keep = ndimage.binary_dilation(np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= 60]), iterations=2)
    return np.dstack([rgb, alpha * keep * 255]).astype(np.uint8)


def split(rgba, n):
    """Column ranges of the n frames: split at empty columns, then merge the smallest gaps."""
    cols = (rgba[..., 3] > 40).any(0)
    runs, start = [], None
    for x, on in enumerate(cols):
        if on and start is None:
            start = x
        if not on and start is not None:
            runs.append([start, x])
            start = None
    if start is not None:
        runs.append([start, len(cols)])
    while len(runs) > n:
        gaps = [runs[i + 1][0] - runs[i][1] for i in range(len(runs) - 1)]
        i = int(np.argmin(gaps))
        runs[i:i + 2] = [[runs[i][0], runs[i + 1][1]]]
    return runs


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("folder", nargs="?", default=".")
    ap.add_argument("--name", default="My Buddy", help="the buddy's name in Studybell")
    args = ap.parse_args()
    folder = Path(args.folder)
    if not (folder / "idle.png").exists():
        raise SystemExit(f"idle.png is required in {folder.resolve()}")

    frames, notes = {}, []
    for action, (n, fps, loop) in ACTIONS.items():
        src = folder / f"{action}.png"
        if not src.exists():
            notes.append(f"{action}: no {action}.png, skipped")
            continue
        rgba = key(Image.open(src))
        runs = split(rgba, n)
        if len(runs) != n:
            notes.append(f"{action}: found {len(runs)} frames, expected {n} (check the image)")
        fs = []
        for x0, x1 in runs:
            sub = rgba[:, x0:x1]
            rows = np.where((sub[..., 3] > 40).any(1))[0]
            y0, y1 = rows[0], rows[-1] + 1
            crop = sub[y0:y1]
            top = crop[: max(1, int(len(crop) * 0.45)), :, 3] > 40   # head + torso stay put while limbs move
            fs.append(dict(img=crop, x0=x0, y0=y0, y1=y1, cx=x0 + np.nonzero(top)[1].mean()))
        frames[action] = (fs, fps, loop)

    idle_h = np.median([f["y1"] - f["y0"] for f in frames["idle"][0]])
    scale = CELL * CELL_FILL / idle_h
    ground = CELL - 4
    manifest = {"name": args.name, "frame": {"width": CELL, "height": CELL}, "animations": {}}
    for action, (fs, fps, loop) in frames.items():
        g = max(f["y1"] for f in fs)                  # this row's ground line; jumps keep their height
        sc = scale * SCALE_FIX.get(action, 1.0)
        edge = None
        if action in EDGE_POSES and len(fs) >= 2:
            # The second-to-last frame is almost fully out: put its body where the last one stands.
            f = fs[-2]
            edge = max(0, round(CELL / 2 - (f["cx"] - f["x0"]) * sc))
        strip = Image.new("RGBA", (CELL * len(fs), CELL), (0, 0, 0, 0))
        for i, f in enumerate(fs):
            h, w = f["img"].shape[:2]
            im = Image.fromarray(f["img"]).resize((max(1, round(w * sc)), max(1, round(h * sc))), Image.LANCZOS)
            y = round(ground - (g - f["y0"]) * sc)
            if edge is not None and i < len(fs) - 1:
                x = edge  # the wall: everything left of it is hidden
            elif action in WIDE_POSES:
                x = round((CELL - im.width) / 2)
            else:
                x = round(CELL / 2 - (f["cx"] - f["x0"]) * sc)
            if y < 0 or x < 0 or x + im.width > CELL:
                notes.append(f"{action}: frame {i + 1} is cut off at the edge; try SCALE_FIX below 1")
            strip.alpha_composite(im, (i * CELL + min(max(x, 0), max(0, CELL - im.width)), max(y, 0)))
        name = f"strip-{action}.png"
        strip.save(folder / name, optimize=True)
        manifest["animations"][action] = {"file": name, "row": 0, "frames": len(fs), "fps": fps, "loop": loop}
        if edge is not None:
            manifest["animations"][action]["edge"] = edge

    (folder / "buddy.json").write_text(json.dumps(manifest, indent=2))

    # A preview of every action at half size, to check sizes and alignment.
    # Blue line: top of idle's head. Red line: idle's feet. A standing pose whose
    # head pokes above the blue line (or stops well below it) needs a SCALE_FIX.
    half = CELL // 2
    acts = list(manifest["animations"])
    idle_alpha = np.asarray(Image.open(folder / manifest["animations"]["idle"]["file"]))[:, :CELL, 3]
    rows = np.nonzero((idle_alpha > 40).any(1))[0]
    top, feet = rows[0] // 2, rows[-1] // 2
    widest = max(manifest["animations"][a]["frames"] for a in acts)
    sheet = Image.new("RGBA", (110 + widest * half, len(acts) * half), (245, 243, 236, 255))
    d = ImageDraw.Draw(sheet)
    for i, a in enumerate(acts):
        y = i * half
        d.line([(110, y + top), (sheet.width, y + top)], fill=(120, 170, 220, 255))
        d.line([(110, y + feet), (sheet.width, y + feet)], fill=(220, 120, 120, 255))
        im = Image.open(folder / manifest["animations"][a]["file"])
        sheet.alpha_composite(im.resize((im.width // 2, im.height // 2), Image.LANCZOS), (110, y))
        d.text((8, y + half // 2 - 6), a, fill=(40, 40, 40, 255))
    sheet.convert("RGB").save(folder / "preview.png")

    print(f"Wrote {len(acts)} actions, buddy.json and preview.png to {folder.resolve()}")
    for n in notes:
        print(" -", n)


if __name__ == "__main__":
    main()

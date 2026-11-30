//! Buddies: Missy (built in) and custom sprite packs the user uploads.
//!
//! A pack lives in `<data>/buddies/<id>/` as `pack.json` plus PNG files. Each
//! animation (one per action) points at a PNG and a row in it, so a pack can be
//! one strip per action (row 0 of each file) or one sheet with a row per action.
//! Every frame in a pack has the same size.

use crate::db::{err, Result};
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

/// Actions a pack can animate. Only `idle` is needed; the rest fall back to it.
pub const ACTIONS: &[&str] = &[
    "idle",
    "wave",
    "timesup",
    "cheer",
    "curious",
    "worried",
    "angry",
    "focus",
    "sleep",
    "giggle",
    "laugh",
    "clap",
    "thumbsup",
    "write",
    "stretch",
    "point",
    "covereyes",
    "sad",
    "trophy",
    "coffee",
    "talk",
    "walk",
    "run",
    "turn",
    "sit",
    "jump",
    "fall",
    "land",
    "dragged",
    "peek",
];
pub const MODES: &[&str] = &["roam", "corner", "app"];
/// Missy comes with Studybell (and is the default buddy). Her pack ships inside
/// the app and is written to the buddies folder on start-up.
pub const MISSY: &str = "missy";
/// Bump when Missy's files change, so existing installs get the new ones.
const MISSY_VERSION: &str = "1";
const MISSY_FILES: &[(&str, &[u8])] = &[
    ("pack.json", include_bytes!("../buddies/missy/pack.json")),
    (
        "strip-angry.png",
        include_bytes!("../buddies/missy/strip-angry.png"),
    ),
    (
        "strip-cheer.png",
        include_bytes!("../buddies/missy/strip-cheer.png"),
    ),
    (
        "strip-clap.png",
        include_bytes!("../buddies/missy/strip-clap.png"),
    ),
    (
        "strip-coffee.png",
        include_bytes!("../buddies/missy/strip-coffee.png"),
    ),
    (
        "strip-covereyes.png",
        include_bytes!("../buddies/missy/strip-covereyes.png"),
    ),
    (
        "strip-curious.png",
        include_bytes!("../buddies/missy/strip-curious.png"),
    ),
    (
        "strip-dragged.png",
        include_bytes!("../buddies/missy/strip-dragged.png"),
    ),
    (
        "strip-fall.png",
        include_bytes!("../buddies/missy/strip-fall.png"),
    ),
    (
        "strip-focus.png",
        include_bytes!("../buddies/missy/strip-focus.png"),
    ),
    (
        "strip-giggle.png",
        include_bytes!("../buddies/missy/strip-giggle.png"),
    ),
    (
        "strip-idle.png",
        include_bytes!("../buddies/missy/strip-idle.png"),
    ),
    (
        "strip-jump.png",
        include_bytes!("../buddies/missy/strip-jump.png"),
    ),
    (
        "strip-land.png",
        include_bytes!("../buddies/missy/strip-land.png"),
    ),
    (
        "strip-laugh.png",
        include_bytes!("../buddies/missy/strip-laugh.png"),
    ),
    (
        "strip-peek.png",
        include_bytes!("../buddies/missy/strip-peek.png"),
    ),
    (
        "strip-point.png",
        include_bytes!("../buddies/missy/strip-point.png"),
    ),
    (
        "strip-run.png",
        include_bytes!("../buddies/missy/strip-run.png"),
    ),
    (
        "strip-sad.png",
        include_bytes!("../buddies/missy/strip-sad.png"),
    ),
    (
        "strip-sit.png",
        include_bytes!("../buddies/missy/strip-sit.png"),
    ),
    (
        "strip-sleep.png",
        include_bytes!("../buddies/missy/strip-sleep.png"),
    ),
    (
        "strip-stretch.png",
        include_bytes!("../buddies/missy/strip-stretch.png"),
    ),
    (
        "strip-talk.png",
        include_bytes!("../buddies/missy/strip-talk.png"),
    ),
    (
        "strip-thumbsup.png",
        include_bytes!("../buddies/missy/strip-thumbsup.png"),
    ),
    (
        "strip-timesup.png",
        include_bytes!("../buddies/missy/strip-timesup.png"),
    ),
    (
        "strip-trophy.png",
        include_bytes!("../buddies/missy/strip-trophy.png"),
    ),
    (
        "strip-turn.png",
        include_bytes!("../buddies/missy/strip-turn.png"),
    ),
    (
        "strip-walk.png",
        include_bytes!("../buddies/missy/strip-walk.png"),
    ),
    (
        "strip-wave.png",
        include_bytes!("../buddies/missy/strip-wave.png"),
    ),
    (
        "strip-worried.png",
        include_bytes!("../buddies/missy/strip-worried.png"),
    ),
    (
        "strip-write.png",
        include_bytes!("../buddies/missy/strip-write.png"),
    ),
];

const MAX_FILE_BYTES: u64 = 20 * 1024 * 1024;
const MAX_SIDE: u32 = 16_384;
const MAX_FRAMES: u32 = 120;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct BuddySettings {
    /// "roam" (walk around the desktop), "corner" (sit in a corner) or "app" (no desktop buddy).
    pub mode: String,
    /// "ding" or a custom pack id.
    pub pack: String,
    /// Roam mode: about how often (minutes) the buddy comes out for a little show.
    pub roam_minutes: u32,
}

impl Default for BuddySettings {
    fn default() -> Self {
        Self {
            mode: "corner".into(),
            pack: MISSY.into(),
            roam_minutes: 30,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Frame {
    pub width: u32,
    pub height: u32,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Anim {
    #[serde(default)]
    pub file: String,
    #[serde(default)]
    pub row: u32,
    pub frames: u32,
    #[serde(default = "default_fps")]
    pub fps: u32,
    /// None: use the action's default (idle, focus, walk… loop; wave, jump… play once).
    #[serde(default, rename = "loop")]
    pub looped: Option<bool>,
    /// Peek only: where the wall is in the frame (px from the left), so the
    /// app can put it on the screen edge.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edge: Option<u32>,
}

fn default_fps() -> u32 {
    8
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Manifest {
    pub name: String,
    /// Sheet image shared by animations that don't name their own file.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image: Option<String>,
    #[serde(default)]
    pub frame: Option<Frame>,
    #[serde(default)]
    pub animations: BTreeMap<String, Anim>,
}

#[derive(Serialize, Debug)]
pub struct Pack {
    pub id: String,
    #[serde(flatten)]
    pub manifest: Manifest,
    /// Pixel size of each image file, so the UI can position frames.
    pub sizes: BTreeMap<String, [u32; 2]>,
    /// Changes whenever an image file is written, so previews know to reload.
    pub rev: u64,
    /// Comes with Studybell: can't be edited or deleted.
    #[serde(rename = "builtIn")]
    pub built_in: bool,
}

// ---------------------------------------------------------------- pure checks

/// Time until the next roaming show: about `minutes`, give or take 30%, so it
/// doesn't feel like clockwork. `seed` is any changing number (e.g. the clock).
pub fn next_roam_in(minutes: u32, seed: u64) -> std::time::Duration {
    let base = minutes.clamp(5, 240) as u64 * 60;
    let jitter = (seed % 61) as i64 - 30; // -30..=30 percent
    let secs = base as i64 + base as i64 * jitter / 100;
    std::time::Duration::from_secs(secs.max(60) as u64)
}

/// Width and height from a PNG header.
pub fn png_size(bytes: &[u8]) -> Result<(u32, u32)> {
    const SIG: [u8; 8] = [137, 80, 78, 71, 13, 10, 26, 10];
    if bytes.len() < 24 || bytes[..8] != SIG || &bytes[12..16] != b"IHDR" {
        return Err("Only PNG images are supported (with a transparent background)".into());
    }
    let w = u32::from_be_bytes(bytes[16..20].try_into().unwrap());
    let h = u32::from_be_bytes(bytes[20..24].try_into().unwrap());
    if w == 0 || h == 0 || w > MAX_SIDE || h > MAX_SIDE {
        return Err(format!(
            "Image size {w}×{h} isn't supported (max {MAX_SIDE}px a side)"
        ));
    }
    Ok((w, h))
}

/// Work out the frame size and count of a one-row strip. The pack's first strip
/// sets the frame size; later strips must match it.
pub fn fit_strip(
    frame: Option<Frame>,
    w: u32,
    h: u32,
    frames: Option<u32>,
) -> Result<(Frame, u32)> {
    let (f, n) = match frame {
        Some(f) => {
            if h != f.height {
                return Err(format!(
                    "This strip is {h}px tall, but this buddy's frames are {}px. Every action needs the same frame size ({}×{}).",
                    f.height, f.width, f.height
                ));
            }
            if !w.is_multiple_of(f.width) {
                return Err(format!(
                    "This strip is {w}px wide, which isn't a whole number of {}px frames.",
                    f.width
                ));
            }
            (f, w / f.width)
        }
        None => {
            let n = match frames {
                Some(n) if n > 0 => n,
                _ if w.is_multiple_of(h) => w / h,
                _ => {
                    return Err(
                        "Couldn't tell how many frames are in this strip (frames aren't square). Enter the frame count and upload again."
                            .into(),
                    )
                }
            };
            if !w.is_multiple_of(n) {
                return Err(format!("{w}px doesn't split evenly into {n} frames."));
            }
            (
                Frame {
                    width: w / n,
                    height: h,
                },
                n,
            )
        }
    };
    if n > MAX_FRAMES {
        return Err(format!(
            "That's {n} frames; the limit is {MAX_FRAMES} per action."
        ));
    }
    Ok((f, n))
}

/// Check one animation of a sheet against its image size.
pub fn check_anim(action: &str, frame: Frame, (w, h): (u32, u32), a: &Anim) -> Result<()> {
    if !w.is_multiple_of(frame.width) || !h.is_multiple_of(frame.height) {
        return Err(format!(
            "{}: image {w}×{h} isn't a whole grid of {}×{} frames",
            a.file, frame.width, frame.height
        ));
    }
    let (cols, rows) = (w / frame.width, h / frame.height);
    if a.row >= rows {
        return Err(format!(
            "\"{action}\": row {} doesn't exist ({} has rows 0–{})",
            a.row,
            a.file,
            rows - 1
        ));
    }
    if a.frames == 0 || a.frames > cols || a.frames > MAX_FRAMES {
        return Err(format!(
            "\"{action}\": {} frames, but a row of {} holds {cols}",
            a.frames, a.file
        ));
    }
    if a.fps == 0 || a.fps > 60 {
        return Err(format!("\"{action}\": fps must be 1–60"));
    }
    if a.edge.is_some_and(|e| e > frame.width) {
        return Err(format!(
            "\"{action}\": edge is outside the {}px frame",
            frame.width
        ));
    }
    Ok(())
}

fn check_action(action: &str) -> Result<()> {
    if ACTIONS.contains(&action) {
        Ok(())
    } else {
        Err(format!(
            "Unknown action \"{action}\". Use one of: {}",
            ACTIONS.join(", ")
        ))
    }
}

fn check_id(id: &str) -> Result<()> {
    if !id.is_empty()
        && id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
    {
        Ok(())
    } else {
        Err("Unknown buddy".into())
    }
}

/// A plain file name inside the pack folder (no paths), ending in .png.
fn check_file_name(name: &str) -> Result<()> {
    let ok = !name.is_empty()
        && !name.contains(['/', '\\', ':'])
        && !name.starts_with('.')
        && name.to_ascii_lowercase().ends_with(".png");
    if ok {
        Ok(())
    } else {
        Err(format!("\"{name}\" must be a .png file next to buddy.json"))
    }
}

// ---------------------------------------------------------------- storage

/// Write Missy's pack into the buddies folder if it's missing or out of date.
pub fn install_bundled(root: &Path) -> Result<()> {
    let d = root.join(MISSY);
    let marker = d.join(".bundled");
    if std::fs::read_to_string(&marker).ok().as_deref() == Some(MISSY_VERSION) {
        return Ok(());
    }
    std::fs::create_dir_all(&d).map_err(err)?;
    for (name, bytes) in MISSY_FILES {
        std::fs::write(d.join(name), bytes).map_err(err)?;
    }
    std::fs::write(marker, MISSY_VERSION).map_err(err)
}

fn check_editable(id: &str) -> Result<()> {
    if id == MISSY {
        Err("Missy comes with Studybell and can't be changed. Make your own buddy to customise one.".into())
    } else {
        Ok(())
    }
}

pub fn root(data_dir: &Path) -> PathBuf {
    data_dir.join("buddies")
}

fn dir(root: &Path, id: &str) -> Result<PathBuf> {
    check_id(id)?;
    Ok(root.join(id))
}

fn read_png(path: &Path) -> Result<(Vec<u8>, (u32, u32))> {
    let meta =
        std::fs::metadata(path).map_err(|e| format!("Could not read {}: {e}", path.display()))?;
    if meta.len() > MAX_FILE_BYTES {
        return Err("Images must be under 20 MB".into());
    }
    let bytes = std::fs::read(path).map_err(err)?;
    let size = png_size(&bytes)?;
    Ok((bytes, size))
}

fn header_size(path: &Path) -> Option<[u32; 2]> {
    use std::io::Read;
    let mut buf = [0u8; 24];
    std::fs::File::open(path).ok()?.read_exact(&mut buf).ok()?;
    png_size(&buf).ok().map(|(w, h)| [w, h])
}

pub fn load(root: &Path, id: &str) -> Result<Manifest> {
    let text = std::fs::read_to_string(dir(root, id)?.join("pack.json"))
        .map_err(|_| "Unknown buddy".to_string())?;
    serde_json::from_str(&text).map_err(err)
}

fn save(root: &Path, id: &str, m: &Manifest) -> Result<Pack> {
    let d = dir(root, id)?;
    std::fs::create_dir_all(&d).map_err(err)?;
    std::fs::write(
        d.join("pack.json"),
        serde_json::to_string_pretty(m).map_err(err)?,
    )
    .map_err(err)?;
    pack(root, id)
}

pub fn pack(root: &Path, id: &str) -> Result<Pack> {
    let manifest = load(root, id)?;
    let d = dir(root, id)?;
    let sizes = manifest
        .animations
        .values()
        .filter_map(|a| header_size(&d.join(&a.file)).map(|s| (a.file.clone(), s)))
        .collect();
    let rev = manifest
        .animations
        .values()
        .filter_map(|a| {
            std::fs::metadata(d.join(&a.file))
                .and_then(|m| m.modified())
                .ok()
        })
        .filter_map(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|t| t.as_millis() as u64)
        .max()
        .unwrap_or(0);
    Ok(Pack {
        id: id.into(),
        manifest,
        sizes,
        rev,
        built_in: id == MISSY,
    })
}

pub fn list(root: &Path) -> Vec<Pack> {
    let Ok(rd) = std::fs::read_dir(root) else {
        return vec![];
    };
    let mut v: Vec<Pack> = rd
        .flatten()
        .filter_map(|e| pack(root, &e.file_name().to_string_lossy()).ok())
        .collect();
    v.sort_by(|a, b| a.id.cmp(&b.id));
    v
}

fn new_id(root: &Path) -> String {
    let base = format!("custom-{}", chrono::Utc::now().timestamp_millis());
    let mut id = base.clone();
    let mut i = 1;
    while root.join(&id).exists() {
        id = format!("{base}-{i}");
        i += 1;
    }
    id
}

fn clean_name(name: &str) -> Result<String> {
    let n = name.trim();
    if n.is_empty() || n.chars().count() > 40 {
        return Err("Give the buddy a name (up to 40 characters)".into());
    }
    Ok(n.into())
}

pub fn create(root: &Path, name: &str) -> Result<Pack> {
    let m = Manifest {
        name: clean_name(name)?,
        image: None,
        frame: None,
        animations: BTreeMap::new(),
    };
    save(root, &new_id(root), &m)
}

pub fn rename(root: &Path, id: &str, name: &str) -> Result<Pack> {
    check_editable(id)?;
    let mut m = load(root, id)?;
    m.name = clean_name(name)?;
    save(root, id, &m)
}

pub fn delete(root: &Path, id: &str) -> Result<()> {
    check_editable(id)?;
    let d = dir(root, id)?;
    if d.exists() {
        std::fs::remove_dir_all(d).map_err(err)?;
    }
    Ok(())
}

/// Upload (or replace) one action as a single-row strip.
pub fn set_strip(
    root: &Path,
    id: &str,
    action: &str,
    src: &Path,
    frames: Option<u32>,
) -> Result<Pack> {
    check_editable(id)?;
    check_action(action)?;
    let mut m = load(root, id)?;
    let (bytes, (w, h)) = read_png(src)?;
    let others = m.animations.keys().any(|k| k != action);
    let (frame, n) = if others {
        fit_strip(m.frame, w, h, frames)?
    } else if frames.is_none() && m.frame.is_some() {
        // Replacing the only action: keep its frame size if the new strip fits it,
        // otherwise work the size out afresh.
        fit_strip(m.frame, w, h, None).or_else(|_| fit_strip(None, w, h, None))?
    } else {
        fit_strip(None, w, h, frames)?
    };
    let d = dir(root, id)?;
    let file = strip_file_name(&m, action);
    std::fs::write(d.join(&file), bytes).map_err(err)?;
    let old = m.animations.get(action);
    // The old image goes once nothing else uses it.
    if let Some(o) = old {
        let shared = m
            .animations
            .iter()
            .any(|(k, a)| k != action && a.file == o.file);
        if o.file != file && !shared {
            let _ = std::fs::remove_file(d.join(&o.file));
        }
    }
    let anim = Anim {
        file,
        row: 0,
        frames: n,
        fps: old.map_or(default_fps(), |a| a.fps),
        looped: old.and_then(|a| a.looped),
        edge: None,
    };
    m.frame = Some(frame);
    m.animations.insert(action.into(), anim);
    save(root, id, &m)
}

/// A file name for an action's strip that no other action uses (sheets can be
/// shared by several actions, and must not be overwritten).
fn strip_file_name(m: &Manifest, action: &str) -> String {
    let used = |f: &str| m.animations.iter().any(|(k, a)| k != action && a.file == f);
    let mut name = format!("{action}.png");
    let mut i = 2;
    while used(&name) {
        name = format!("{action}-{i}.png");
        i += 1;
    }
    name
}

pub fn set_options(
    root: &Path,
    id: &str,
    action: &str,
    fps: u32,
    looped: Option<bool>,
) -> Result<Pack> {
    check_editable(id)?;
    if !(1..=60).contains(&fps) {
        return Err("Speed must be 1–60 frames per second".into());
    }
    let mut m = load(root, id)?;
    let a = m
        .animations
        .get_mut(action)
        .ok_or("That action has no image yet")?;
    a.fps = fps;
    a.looped = looped;
    save(root, id, &m)
}

pub fn remove_anim(root: &Path, id: &str, action: &str) -> Result<Pack> {
    check_editable(id)?;
    let mut m = load(root, id)?;
    if let Some(a) = m.animations.remove(action) {
        if !m.animations.values().any(|o| o.file == a.file) {
            let _ = std::fs::remove_file(dir(root, id)?.join(&a.file));
        }
    }
    if m.animations.is_empty() {
        m.frame = None;
    }
    save(root, id, &m)
}

/// Import a whole pack from a `buddy.json` and the PNG(s) next to it.
pub fn import_sheet(root: &Path, json_path: &Path) -> Result<Pack> {
    let text = std::fs::read_to_string(json_path)
        .map_err(|e| format!("Could not read {}: {e}", json_path.display()))?;
    let mut m: Manifest =
        serde_json::from_str(&text).map_err(|e| format!("buddy.json isn't valid: {e}"))?;
    m.name = clean_name(&m.name)?;
    let frame = m
        .frame
        .ok_or("buddy.json needs \"frame\": { \"width\": …, \"height\": … }")?;
    if frame.width == 0 || frame.height == 0 {
        return Err("Frame width and height must be above 0".into());
    }
    if !m.animations.contains_key("idle") {
        return Err(
            "buddy.json needs an \"idle\" animation; every other action falls back to it".into(),
        );
    }
    // Resolve links, and only read images that really live in this folder.
    let src_dir = json_path
        .parent()
        .unwrap_or(Path::new("."))
        .canonicalize()
        .map_err(|e| format!("Could not open the buddy folder: {e}"))?;
    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    let mut problems = vec![];
    for (action, a) in m.animations.iter_mut() {
        if let Err(e) = check_action(action) {
            problems.push(e);
            continue;
        }
        if a.file.is_empty() {
            match &m.image {
                Some(img) => a.file = img.clone(),
                None => {
                    problems.push(format!(
                        "\"{action}\" has no \"file\" and there's no top-level \"image\""
                    ));
                    continue;
                }
            }
        }
        if let Err(e) = check_file_name(&a.file) {
            problems.push(e);
            continue;
        }
        let size = if let Some(b) = files.get(&a.file) {
            png_size(b)?
        } else {
            let inside = src_dir
                .join(&a.file)
                .canonicalize()
                .ok()
                .filter(|p| p.starts_with(&src_dir));
            let Some(path) = inside else {
                problems.push(format!("{}: not found in the buddy.json folder", a.file));
                continue;
            };
            match read_png(&path) {
                Ok((b, s)) => {
                    files.insert(a.file.clone(), b);
                    s
                }
                Err(e) => {
                    problems.push(format!("{}: {e}", a.file));
                    continue;
                }
            }
        };
        if let Err(e) = check_anim(action, frame, size, a) {
            problems.push(e);
        }
    }
    if !problems.is_empty() {
        return Err(format!(
            "Couldn't import this buddy:\n• {}",
            problems.join("\n• ")
        ));
    }
    m.image = None;
    let id = new_id(root);
    let d = dir(root, &id)?;
    std::fs::create_dir_all(&d).map_err(err)?;
    for (name, bytes) in &files {
        std::fs::write(d.join(name), bytes).map_err(err)?;
    }
    save(root, &id, &m)
}

/// The "make your own buddy" kit: a guide with every prompt, the clean-up
/// script and an example buddy.json. Written to `<dir>/studybell-buddy-kit/`.
pub fn save_kit(dir: &Path) -> Result<PathBuf> {
    const FILES: &[(&str, &[u8])] = &[
        ("GUIDE.md", include_bytes!("../buddy-kit/GUIDE.md")),
        (
            "make_strips.py",
            include_bytes!("../buddy-kit/make_strips.py"),
        ),
        ("buddy.json", include_bytes!("../buddy-kit/buddy.json")),
        (
            "missy-character.png",
            include_bytes!("../buddy-kit/missy-character.png"),
        ),
    ];
    let out = dir.join("studybell-buddy-kit");
    std::fs::create_dir_all(&out)
        .map_err(|e| format!("Could not create {}: {e}", out.display()))?;
    for (name, text) in FILES {
        std::fs::write(out.join(name), text).map_err(err)?;
    }
    Ok(out)
}

/// Every image of a pack as a data URL, keyed by file name.
pub fn images(root: &Path, id: &str) -> Result<BTreeMap<String, String>> {
    let m = load(root, id)?;
    let d = dir(root, id)?;
    let mut out = BTreeMap::new();
    for a in m.animations.values() {
        if out.contains_key(&a.file) {
            continue;
        }
        let bytes = std::fs::read(d.join(&a.file)).map_err(err)?;
        let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
        out.insert(a.file.clone(), format!("data:image/png;base64,{b64}"));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png(w: u32, h: u32) -> Vec<u8> {
        let mut b = vec![137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13];
        b.extend_from_slice(b"IHDR");
        b.extend_from_slice(&w.to_be_bytes());
        b.extend_from_slice(&h.to_be_bytes());
        b.extend_from_slice(&[8, 6, 0, 0, 0]);
        b
    }

    fn tmp() -> PathBuf {
        let d = std::env::temp_dir().join(format!(
            "studybell-buddy-{}-{}",
            std::process::id(),
            chrono::Utc::now().timestamp_nanos_opt().unwrap()
        ));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn roaming_shows_are_spread_out_around_the_chosen_interval() {
        for seed in 0..200 {
            let d = next_roam_in(30, seed).as_secs();
            assert!((21 * 60..=39 * 60).contains(&d), "{d}");
        }
        assert_eq!(
            next_roam_in(1, 30).as_secs(),
            5 * 60,
            "at least every 5 minutes"
        );
    }

    #[test]
    fn reads_png_size_and_rejects_others() {
        assert_eq!(png_size(&png(512, 64)).unwrap(), (512, 64));
        assert!(png_size(b"GIF89a.................").is_err());
        assert!(png_size(&png(0, 10)).is_err());
    }

    #[test]
    fn first_strip_sets_frame_size() {
        // Square frames are detected automatically.
        assert_eq!(
            fit_strip(None, 512, 64, None).unwrap(),
            (
                Frame {
                    width: 64,
                    height: 64
                },
                8
            )
        );
        // Non-square needs a count.
        assert!(fit_strip(None, 500, 120, None).is_err());
        assert_eq!(
            fit_strip(None, 500, 120, Some(5)).unwrap(),
            (
                Frame {
                    width: 100,
                    height: 120
                },
                5
            )
        );
        assert!(fit_strip(None, 500, 120, Some(3)).is_err());
    }

    #[test]
    fn later_strips_must_match_frame_size() {
        let f = Some(Frame {
            width: 64,
            height: 64,
        });
        assert_eq!(fit_strip(f, 384, 64, None).unwrap().1, 6);
        assert!(fit_strip(f, 384, 80, None)
            .unwrap_err()
            .contains("80px tall"));
        assert!(fit_strip(f, 400, 64, None).is_err());
    }

    #[test]
    fn sheet_rows_and_frames_are_checked() {
        let f = Frame {
            width: 64,
            height: 64,
        };
        let a = |row, frames| Anim {
            file: "s.png".into(),
            row,
            frames,
            fps: 8,
            looped: None,
            edge: None,
        };
        assert!(check_anim("idle", f, (512, 256), &a(3, 8)).is_ok());
        let walled = Anim {
            edge: Some(40),
            ..a(0, 8)
        };
        assert!(check_anim("peek", f, (512, 256), &walled).is_ok());
        let outside = Anim {
            edge: Some(65),
            ..a(0, 8)
        };
        assert!(check_anim("peek", f, (512, 256), &outside).is_err());
        assert!(check_anim("idle", f, (512, 256), &a(4, 8))
            .unwrap_err()
            .contains("row 4"));
        assert!(check_anim("idle", f, (512, 256), &a(0, 9)).is_err());
        assert!(check_anim("idle", f, (500, 256), &a(0, 2)).is_err());
    }

    #[test]
    fn strips_round_trip_through_a_pack() {
        let root = tmp();
        let src = tmp();
        std::fs::write(src.join("idle.png"), png(256, 64)).unwrap();
        std::fs::write(src.join("wave.png"), png(512, 64)).unwrap();
        std::fs::write(src.join("big.png"), png(512, 128)).unwrap();

        let p = create(&root, "Fox").unwrap();
        let p = set_strip(&root, &p.id, "idle", &src.join("idle.png"), None).unwrap();
        assert_eq!(
            p.manifest.frame,
            Some(Frame {
                width: 64,
                height: 64
            })
        );
        let p = set_strip(&root, &p.id, "wave", &src.join("wave.png"), None).unwrap();
        assert_eq!(p.manifest.animations["wave"].frames, 8);
        assert_eq!(p.sizes["wave.png"], [512, 64]);
        assert!(set_strip(&root, &p.id, "cheer", &src.join("big.png"), None).is_err());
        assert!(set_strip(&root, &p.id, "dance", &src.join("idle.png"), None).is_err());

        let p = set_options(&root, &p.id, "wave", 12, Some(false)).unwrap();
        assert_eq!(p.manifest.animations["wave"].fps, 12);
        assert_eq!(images(&root, &p.id).unwrap().len(), 2);

        remove_anim(&root, &p.id, "wave").unwrap();
        let p = remove_anim(&root, &p.id, "idle").unwrap();
        assert_eq!(
            p.manifest.frame, None,
            "an empty pack accepts a new frame size"
        );
        assert_eq!(list(&root).len(), 1);
        delete(&root, &p.id).unwrap();
        assert!(list(&root).is_empty());
        assert!(delete(&root, "../etc").is_err());
    }

    #[test]
    fn imports_a_sheet_with_buddy_json() {
        let root = tmp();
        let src = tmp();
        std::fs::write(src.join("sheet.png"), png(512, 192)).unwrap();
        let json = r#"{ "name": "Sheet Fox", "image": "sheet.png", "frame": { "width": 64, "height": 64 },
            "animations": { "idle": { "row": 0, "frames": 6 }, "wave": { "row": 1, "frames": 8, "fps": 10, "loop": false },
                            "run": { "row": 2, "frames": 8 } } }"#;
        std::fs::write(src.join("buddy.json"), json).unwrap();
        let p = import_sheet(&root, &src.join("buddy.json")).unwrap();
        assert_eq!(p.manifest.animations["wave"].file, "sheet.png");
        assert_eq!(p.manifest.animations["wave"].looped, Some(false));
        assert!(root.join(&p.id).join("sheet.png").exists());

        let bad = r#"{ "name": "Bad", "image": "sheet.png", "frame": { "width": 64, "height": 64 },
            "animations": { "idle": { "row": 5, "frames": 6 }, "dance": { "row": 0, "frames": 1 },
                            "wave": { "file": "../x.png", "frames": 1 } } }"#;
        std::fs::write(src.join("bad.json"), bad).unwrap();
        let e = import_sheet(&root, &src.join("bad.json")).unwrap_err();
        assert!(
            e.contains("row 5") && e.contains("dance") && e.contains("../x.png"),
            "{e}"
        );

        let no_idle = r#"{ "name": "No idle", "image": "sheet.png", "frame": { "width": 64, "height": 64 },
            "animations": { "wave": { "row": 1, "frames": 8 } } }"#;
        std::fs::write(src.join("no-idle.json"), no_idle).unwrap();
        assert!(import_sheet(&root, &src.join("no-idle.json"))
            .unwrap_err()
            .contains("idle"));
    }

    #[test]
    fn missy_is_installed_valid_and_read_only() {
        let root = tmp();
        install_bundled(&root).unwrap();
        install_bundled(&root).unwrap(); // second run is a no-op
        let p = pack(&root, MISSY).unwrap();
        assert!(p.built_in);
        assert_eq!(p.manifest.name, "Missy");
        let frame = p.manifest.frame.unwrap();
        for (action, a) in &p.manifest.animations {
            check_action(action).unwrap();
            check_anim(action, frame, (p.sizes[&a.file][0], p.sizes[&a.file][1]), a).unwrap();
        }
        assert_eq!(
            p.manifest.animations.len(),
            ACTIONS.len(),
            "Missy has every action"
        );
        assert!(delete(&root, MISSY).is_err());
        assert!(rename(&root, MISSY, "X").is_err());
        assert_eq!(
            BuddySettings::default().pack,
            MISSY,
            "Missy is the default buddy"
        );
    }

    #[test]
    fn kit_is_complete_and_its_example_imports() {
        let out = save_kit(&tmp()).unwrap();
        for f in [
            "GUIDE.md",
            "make_strips.py",
            "buddy.json",
            "missy-character.png",
        ] {
            assert!(out.join(f).exists(), "{f}");
        }
        // The example lists every action the app knows, and nothing else.
        let m: Manifest = serde_json::from_str(include_str!("../buddy-kit/buddy.json")).unwrap();
        let mut names: Vec<_> = m.animations.keys().map(String::as_str).collect();
        let mut all = ACTIONS.to_vec();
        names.sort();
        all.sort();
        assert_eq!(names, all);
        let guide = include_str!("../buddy-kit/GUIDE.md");
        for a in ACTIONS {
            assert!(
                guide.contains(&format!("**{a} (")),
                "GUIDE.md has a prompt for {a}"
            );
        }
    }

    #[test]
    fn replacing_one_action_keeps_a_shared_sheet() {
        let root = tmp();
        let src = tmp();
        std::fs::write(src.join("idle.png"), png(512, 128)).unwrap();
        let json = r#"{ "name": "Shared", "image": "idle.png", "frame": { "width": 64, "height": 64 },
            "animations": { "idle": { "row": 0, "frames": 8 }, "wave": { "row": 1, "frames": 8 } } }"#;
        std::fs::write(src.join("buddy.json"), json).unwrap();
        let p = import_sheet(&root, &src.join("buddy.json")).unwrap();

        std::fs::write(src.join("new-idle.png"), png(256, 64)).unwrap();
        let p = set_strip(&root, &p.id, "idle", &src.join("new-idle.png"), None).unwrap();
        let idle = &p.manifest.animations["idle"].file;
        assert_ne!(idle, "idle.png", "the shared sheet is not overwritten");
        assert_eq!(p.sizes["idle.png"], [512, 128], "wave still has its sheet");
        assert_eq!(p.sizes[idle], [256, 64]);
    }

    #[test]
    fn replacing_the_only_action_keeps_its_frame_size() {
        let root = tmp();
        let src = tmp();
        std::fs::write(src.join("idle.png"), png(500, 120)).unwrap();
        let p = create(&root, "Tall").unwrap();
        let p = set_strip(&root, &p.id, "idle", &src.join("idle.png"), Some(5)).unwrap();
        // Same non-square strip again, without a frame count.
        let p = set_strip(&root, &p.id, "idle", &src.join("idle.png"), None).unwrap();
        assert_eq!(
            p.manifest.frame,
            Some(Frame {
                width: 100,
                height: 120
            })
        );
        assert_eq!(p.manifest.animations["idle"].frames, 5);
    }
}

use crate::buddy::{self, BuddySettings};
use crate::db::{self, err, Result};
use crate::reminder::{ReminderKind, ReminderSettings};
use crate::service::{
    self, ImportResult, ItemRef, JournalFilter, LogDay, PlanSummary, PlanView, SearchHit,
    SessionView,
};
use crate::{plan, profile, scheduler, AppState};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;

type S<'a> = State<'a, AppState>;

#[tauri::command]
pub fn list_plans(s: S) -> Result<Vec<PlanSummary>> {
    service::list_plans(&s.db.lock().unwrap())
}

#[tauri::command]
pub fn import_plan(app: AppHandle, s: S, path: String) -> Result<ImportResult> {
    let text = std::fs::read_to_string(&path).map_err(|e| format!("Could not read {path}: {e}"))?;
    let r = service::import_plan(&mut s.db.lock().unwrap(), &text)?;
    crate::data_changed(&app);
    Ok(r)
}

#[tauri::command]
pub fn set_active_plan(app: AppHandle, s: S, id: String) -> Result<()> {
    service::set_active_plan(&s.db.lock().unwrap(), &id)?;
    crate::data_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn delete_plan(app: AppHandle, s: S, id: String) -> Result<()> {
    service::delete_plan(&mut s.db.lock().unwrap(), &id)?;
    crate::data_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn set_start_override(app: AppHandle, s: S, id: String, date: Option<String>) -> Result<()> {
    service::set_start_override(&s.db.lock().unwrap(), &id, date)?;
    crate::data_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn get_plan_view(s: S) -> Result<Option<PlanView>> {
    service::plan_view(&s.db.lock().unwrap(), service::today())
}

#[tauri::command]
pub fn set_chapter_complete(
    app: AppHandle,
    s: S,
    course_id: String,
    chapter_id: String,
    done: bool,
) -> Result<Option<String>> {
    let conn = s.db.lock().unwrap();
    let before = win_before(&conn);
    let r = service::set_chapter_complete(&conn, &course_id, &chapter_id, done)?;
    if done {
        let w = win_after(&conn, before, &[course_id.as_str()]);
        react(&app, service::reaction(w, "giggle"));
    }
    drop(conn);
    crate::data_changed(&app);
    Ok(r)
}

/// Save a recall check and schedule the next review. Returns the next due date.
#[tauri::command]
pub fn record_review(
    app: AppHandle,
    s: S,
    course_id: String,
    chapter_id: String,
    rating: String,
    answer: String,
) -> Result<String> {
    let conn = s.db.lock().unwrap();
    let due = crate::review::record(
        &conn,
        &course_id,
        &chapter_id,
        &rating,
        &answer,
        &service::now_iso(),
        service::today(),
    )?;
    drop(conn);
    react(
        &app,
        match rating.as_str() {
            "got" => "thumbsup",
            "partly" => "curious",
            _ => "worried",
        },
    );
    crate::data_changed(&app);
    Ok(due)
}

#[tauri::command]
pub fn list_exams(s: S) -> Result<Vec<crate::exams::Exam>> {
    crate::exams::list(&s.db.lock().unwrap())
}

#[tauri::command]
pub fn save_exam(app: AppHandle, s: S, exam: crate::exams::Exam) -> Result<i64> {
    let id = crate::exams::save(&s.db.lock().unwrap(), &exam)?;
    crate::data_changed(&app);
    Ok(id)
}

#[tauri::command]
pub fn delete_exam(app: AppHandle, s: S, id: i64) -> Result<()> {
    crate::exams::delete(&s.db.lock().unwrap(), id)?;
    crate::data_changed(&app);
    Ok(())
}

/// Tell every window's buddy to play a short reaction (giggle, thumbsup, clap, laugh).
fn react(app: &AppHandle, action: &str) {
    let _ = app.emit("buddy:react", action);
}

/// Streak and week state before marking something done.
fn win_before(conn: &rusqlite::Connection) -> service::Win {
    service::Win {
        streak_before: service::current_streak(conn),
        week_finished: service::week_complete(conn, service::today()),
        ..Default::default()
    }
}

/// What changed: new streak, finished courses, and whether the week just got finished.
fn win_after(conn: &rusqlite::Connection, before: service::Win, courses: &[&str]) -> service::Win {
    service::Win {
        streak_before: before.streak_before,
        streak_after: service::current_streak(conn),
        course_finished: courses.iter().any(|c| service::course_complete(conn, c)),
        week_finished: !before.week_finished && service::week_complete(conn, service::today()),
    }
}

#[tauri::command]
pub fn save_chapter_notes(
    s: S,
    course_id: String,
    chapter_id: String,
    notes: String,
) -> Result<String> {
    service::save_chapter_notes(&s.db.lock().unwrap(), &course_id, &chapter_id, &notes)
}

#[tauri::command]
pub fn set_task_complete(
    app: AppHandle,
    s: S,
    task_id: String,
    done: bool,
) -> Result<Option<String>> {
    let conn = s.db.lock().unwrap();
    let before = win_before(&conn);
    let r = service::set_task_complete(&conn, &task_id, done)?;
    if done {
        react(
            &app,
            service::reaction(win_after(&conn, before, &[]), "giggle"),
        );
    }
    drop(conn);
    crate::data_changed(&app);
    Ok(r)
}

#[tauri::command]
pub fn save_task_note(s: S, task_id: String, note: String) -> Result<()> {
    service::save_task_note(&s.db.lock().unwrap(), &task_id, &note)
}

#[tauri::command]
pub fn set_certificate(
    app: AppHandle,
    s: S,
    course_id: String,
    earned_at: Option<String>,
    url: String,
) -> Result<()> {
    let earned = earned_at.is_some();
    service::set_certificate(&s.db.lock().unwrap(), &course_id, earned_at, url)?;
    if earned {
        react(&app, "trophy");
    }
    crate::data_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn get_log(s: S, date: String) -> Result<LogDay> {
    service::get_log(&s.db.lock().unwrap(), &date)
}

#[tauri::command]
pub fn save_log(s: S, date: String, body: String) -> Result<String> {
    service::save_log(&s.db.lock().unwrap(), &date, &body)
}

#[tauri::command]
pub fn get_journal(s: S, filter: JournalFilter) -> Result<Vec<LogDay>> {
    service::journal(&s.db.lock().unwrap(), &filter)
}

#[tauri::command]
pub fn search(s: S, query: String) -> Result<Vec<SearchHit>> {
    service::search(&s.db.lock().unwrap(), &query)
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub reminder: ReminderSettings,
    pub theme: String,
    pub onboarded: bool,
    #[serde(default)]
    pub buddy: BuddySettings,
}

#[tauri::command]
pub fn get_settings(s: S) -> Result<AppSettings> {
    let conn = s.db.lock().unwrap();
    Ok(AppSettings {
        reminder: scheduler::reminder_settings(&conn),
        theme: db::setting_json(&conn, "theme").unwrap_or_else(|| "system".into()),
        onboarded: db::setting_json(&conn, "onboarded").unwrap_or(false),
        buddy: {
            let mut b: BuddySettings = db::setting_json(&conn, "buddy").unwrap_or_default();
            // Ding, the old built-in bell, is gone: anyone who had it gets Missy.
            if b.pack == "ding" {
                b.pack = buddy::MISSY.into();
            }
            b
        },
    })
}

#[tauri::command]
pub fn save_settings(app: AppHandle, s: S, settings: AppSettings) -> Result<()> {
    if crate::reminder::parse_hm(&settings.reminder.time).is_none()
        || crate::reminder::parse_hm(&settings.reminder.weekly_time).is_none()
    {
        return Err("Times must be HH:MM".into());
    }
    if !buddy::MODES.contains(&settings.buddy.mode.as_str()) {
        return Err("Unknown buddy mode".into());
    }
    let conn = s.db.lock().unwrap();
    let old = scheduler::reminder_settings(&conn);
    db::set_setting_json(&conn, "reminder", &settings.reminder)?;
    db::set_setting_json(&conn, "theme", &settings.theme)?;
    db::set_setting_json(&conn, "onboarded", &settings.onboarded)?;
    db::set_setting_json(&conn, "buddy", &settings.buddy)?;
    let session_running = service::active_session(&conn).is_some();
    // Moving the reminder time later today re-arms it.
    if old.time != settings.reminder.time {
        db::state_set(&conn, "last_fired_date", None)?;
    }
    if old.weekly_time != settings.reminder.weekly_time
        || old.weekly_day != settings.reminder.weekly_day
    {
        db::state_set(&conn, "last_weekly_fired", None)?;
    }
    drop(conn);
    // Apply the buddy mode straight away if a session is running.
    if settings.buddy.mode == "app" {
        crate::hide_buddy(&app);
    } else if session_running {
        crate::show_buddy(&app);
    }
    let _ = app.emit("settings-changed", ());
    Ok(())
}

#[tauri::command]
pub fn write_bundled(name: String, path: String) -> Result<()> {
    let text = match name.as_str() {
        "sample" => plan::SAMPLE_JSON,
        "schema" => plan::SCHEMA_JSON,
        _ => return Err("unknown file".into()),
    };
    std::fs::write(&path, text).map_err(err)
}

#[tauri::command]
pub fn llm_prompt() -> String {
    service::llm_prompt()
}

#[tauri::command]
pub fn export_backup(s: S, path: String) -> Result<()> {
    let v = service::export_backup(&s.db.lock().unwrap())?;
    std::fs::write(&path, serde_json::to_string_pretty(&v).map_err(err)?).map_err(err)
}

#[tauri::command]
pub fn restore_backup(app: AppHandle, s: S, path: String) -> Result<()> {
    let text = std::fs::read_to_string(&path).map_err(err)?;
    service::restore_backup(&mut s.db.lock().unwrap(), &text)?;
    crate::data_changed(&app);
    let _ = app.emit("settings-changed", ());
    Ok(())
}

#[tauri::command]
pub fn export_report(s: S, path: String) -> Result<()> {
    let md = service::progress_report(&s.db.lock().unwrap())?;
    std::fs::write(&path, md).map_err(err)
}

#[tauri::command]
pub fn open_data_folder(app: AppHandle, s: S) -> Result<()> {
    app.opener()
        .open_path(s.data_dir.to_string_lossy(), None::<&str>)
        .map_err(err)
}

#[tauri::command]
pub fn open_url(app: AppHandle, url: String) -> Result<()> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Only web links can be opened".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(err)
}

#[tauri::command]
pub fn popup_kind(s: S) -> String {
    s.popup_kind.lock().unwrap().clone()
}

/// Buttons in the reminder popup.
#[tauri::command]
pub fn reminder_action(app: AppHandle, s: S, action: String) -> Result<()> {
    let kind = s.popup_kind.lock().unwrap().clone();
    match action.as_str() {
        // "OK, I started learning": start a session, show the buddy, open the chapter.
        "start" => {
            let url = {
                let conn = s.db.lock().unwrap();
                service::start_session(&conn)?;
                service::plan_view(&conn, service::today())?
                    .and_then(|v| v.next_up)
                    .and_then(|n| n.url)
            };
            crate::show_buddy(&app);
            if let Some(u) = url {
                let _ = app.opener().open_url(u, None::<&str>);
            }
        }
        "open" => {
            crate::show_main(&app);
            let _ = app.emit_to("main", "navigate", "today");
        }
        "snooze" => scheduler::snooze(&app, &kind),
        "skip" => scheduler::skip_today(&app),
        _ => {}
    }
    if let Some(w) = app.get_webview_window("reminder") {
        let _ = w.hide();
    }
    crate::data_changed(&app);
    Ok(())
}

/// Settings → "Test reminder": fire now without touching schedule state.
#[tauri::command]
pub fn test_reminder(app: AppHandle, kind: String) {
    let k = match kind.as_str() {
        "weekly" => ReminderKind::Weekly,
        "behind" => ReminderKind::Behind,
        _ => ReminderKind::Daily,
    };
    scheduler::fire(&app, k);
}

// ---------------------------------------------------------------- profile + lock

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LockState {
    pub profile: Option<profile::Profile>,
    pub locked: bool,
}

#[tauri::command]
pub fn get_lock_state(s: S) -> LockState {
    let profile = profile::get(&s.db.lock().unwrap());
    let locked = *s.locked.lock().unwrap() && profile.as_ref().is_some_and(|p| p.has_pin);
    LockState { profile, locked }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UnlockResult {
    pub ok: bool,
    /// Seconds to wait before trying again (after 5 wrong PINs).
    pub wait_seconds: u64,
}

#[tauri::command]
pub fn unlock(s: S, pin: String) -> UnlockResult {
    let mut f = s.pin_failures.lock().unwrap();
    if let Some(until) = f.1 {
        let now = std::time::Instant::now();
        if now < until {
            return UnlockResult {
                ok: false,
                wait_seconds: (until - now).as_secs() + 1,
            };
        }
        f.1 = None;
    }
    if profile::verify(&s.db.lock().unwrap(), &pin) {
        *f = (0, None);
        *s.locked.lock().unwrap() = false;
        return UnlockResult {
            ok: true,
            wait_seconds: 0,
        };
    }
    f.0 += 1;
    if f.0 >= 5 {
        f.0 = 0;
        f.1 = Some(std::time::Instant::now() + std::time::Duration::from_secs(30));
        return UnlockResult {
            ok: false,
            wait_seconds: 30,
        };
    }
    UnlockResult {
        ok: false,
        wait_seconds: 0,
    }
}

#[tauri::command]
pub fn lock_now(app: AppHandle) {
    crate::lock_if_pin(&app);
}

/// Create/update the profile. Changing an existing PIN needs the current one.
#[tauri::command]
pub fn save_profile(
    s: S,
    name: String,
    pin: Option<String>,
    current_pin: Option<String>,
) -> Result<profile::Profile> {
    let conn = s.db.lock().unwrap();
    if pin.is_some()
        && profile::has_pin(&conn)
        && !profile::verify(&conn, current_pin.as_deref().unwrap_or(""))
    {
        return Err("Current PIN is wrong".into());
    }
    profile::save(&conn, &name, pin.as_deref())
}

#[tauri::command]
pub fn remove_pin(s: S, current_pin: String) -> Result<()> {
    let conn = s.db.lock().unwrap();
    if !profile::verify(&conn, &current_pin) {
        return Err("Current PIN is wrong".into());
    }
    profile::remove_pin(&conn)
}

// ---------------------------------------------------------------- study sessions + buddy

#[tauri::command]
pub fn start_session(app: AppHandle, s: S) -> Result<SessionView> {
    let v = service::start_session(&s.db.lock().unwrap())?;
    if let Some(w) = app.get_webview_window("reminder") {
        let _ = w.hide();
    }
    crate::show_buddy(&app);
    crate::data_changed(&app);
    Ok(v)
}

#[tauri::command]
pub fn get_active_session(s: S) -> Option<SessionView> {
    service::active_session(&s.db.lock().unwrap())
}

#[tauri::command]
pub fn finish_session(app: AppHandle, s: S, items: Vec<ItemRef>) -> Result<SessionView> {
    let v = {
        let conn = s.db.lock().unwrap();
        let before = win_before(&conn);
        let v = service::finish_session(&conn, &items)?;
        let courses: Vec<&str> = items
            .iter()
            .filter_map(|i| i.course_id.as_deref())
            .collect();
        react(
            &app,
            service::reaction(win_after(&conn, before, &courses), "thumbsup"),
        );
        v
    };
    crate::hide_buddy(&app);
    crate::data_changed(&app);
    let n = v.items.len();
    crate::notify(
        &app,
        "Session complete 🎉",
        &format!(
            "{} min{}. See it on your timeline.",
            v.minutes.unwrap_or(0),
            if n > 0 {
                format!(", {n} item{} done", if n == 1 { "" } else { "s" })
            } else {
                String::new()
            }
        ),
    );
    Ok(v)
}

#[tauri::command]
pub fn cancel_session(app: AppHandle, s: S) -> Result<()> {
    service::cancel_session(&s.db.lock().unwrap())?;
    crate::hide_buddy(&app);
    crate::data_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn set_session_minutes(app: AppHandle, s: S, id: i64, minutes: i64) -> Result<SessionView> {
    let v = service::set_session_minutes(&s.db.lock().unwrap(), id, minutes)?;
    crate::data_changed(&app);
    Ok(v)
}

#[tauri::command]
pub fn buddy_expand(app: AppHandle, expanded: bool) {
    crate::resize_buddy(&app, expanded);
}

#[tauri::command]
pub fn open_main(app: AppHandle, view: Option<String>) {
    crate::show_main(&app);
    if let Some(v) = view {
        let _ = app.emit_to("main", "navigate", v);
    }
}

// ---------------------------------------------------------------- plan builder

#[tauri::command]
pub fn get_plan_json(s: S) -> Result<Option<String>> {
    service::active_plan_json(&s.db.lock().unwrap())
}

#[tauri::command]
pub fn save_plan_json(app: AppHandle, s: S, json: String) -> Result<ImportResult> {
    let r = service::import_plan(&mut s.db.lock().unwrap(), &json)?;
    crate::data_changed(&app);
    Ok(r)
}

// ---------------------------------------------------------------- custom buddies

fn buddy_root(s: &S) -> std::path::PathBuf {
    buddy::root(&s.data_dir)
}

fn buddy_changed(app: &AppHandle) {
    let _ = app.emit("buddy-changed", ());
}

#[tauri::command]
pub fn buddy_packs(s: S) -> Vec<buddy::Pack> {
    buddy::list(&buddy_root(&s))
}

#[tauri::command]
pub fn buddy_create(s: S, name: String) -> Result<buddy::Pack> {
    buddy::create(&buddy_root(&s), &name)
}

#[tauri::command]
pub fn buddy_rename(app: AppHandle, s: S, id: String, name: String) -> Result<buddy::Pack> {
    let p = buddy::rename(&buddy_root(&s), &id, &name)?;
    buddy_changed(&app);
    Ok(p)
}

/// Delete a pack; if it was in use, switch back to Missy.
#[tauri::command]
pub fn buddy_delete(app: AppHandle, s: S, id: String) -> Result<()> {
    buddy::delete(&buddy_root(&s), &id)?;
    let conn = s.db.lock().unwrap();
    let mut b: BuddySettings = db::setting_json(&conn, "buddy").unwrap_or_default();
    if b.pack == id {
        b.pack = buddy::MISSY.into();
        db::set_setting_json(&conn, "buddy", &b)?;
        drop(conn);
        let _ = app.emit("settings-changed", ());
    }
    buddy_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn buddy_set_strip(
    app: AppHandle,
    s: S,
    id: String,
    action: String,
    path: String,
    frames: Option<u32>,
) -> Result<buddy::Pack> {
    let p = buddy::set_strip(
        &buddy_root(&s),
        &id,
        &action,
        std::path::Path::new(&path),
        frames,
    )?;
    buddy_changed(&app);
    Ok(p)
}

#[tauri::command]
pub fn buddy_set_options(
    app: AppHandle,
    s: S,
    id: String,
    action: String,
    fps: u32,
    looped: Option<bool>,
) -> Result<buddy::Pack> {
    let p = buddy::set_options(&buddy_root(&s), &id, &action, fps, looped)?;
    buddy_changed(&app);
    Ok(p)
}

#[tauri::command]
pub fn buddy_remove_anim(app: AppHandle, s: S, id: String, action: String) -> Result<buddy::Pack> {
    let p = buddy::remove_anim(&buddy_root(&s), &id, &action)?;
    buddy_changed(&app);
    Ok(p)
}

#[tauri::command]
pub fn buddy_import_sheet(s: S, path: String) -> Result<buddy::Pack> {
    buddy::import_sheet(&buddy_root(&s), std::path::Path::new(&path))
}

/// Save the "make your own buddy" kit into a folder the user picked, then open it.
#[tauri::command]
pub fn buddy_save_kit(app: AppHandle, dir: String) -> Result<String> {
    let out = buddy::save_kit(std::path::Path::new(&dir))?;
    let _ = app.opener().open_path(out.to_string_lossy(), None::<&str>);
    Ok(out.to_string_lossy().into_owned())
}

/// The usable screen area (above the taskbar / Dock) in logical pixels, where
/// the roaming buddy walks.
#[derive(Serialize)]
pub struct Stage {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[tauri::command]
pub fn buddy_stage(app: AppHandle) -> Result<Stage> {
    let w = app.get_webview_window("buddy").ok_or("No buddy window")?;
    let m = w
        .primary_monitor()
        .map_err(err)?
        .ok_or("No monitor found")?;
    let (a, s) = (m.work_area(), m.scale_factor());
    Ok(Stage {
        x: a.position.x as f64 / s,
        y: a.position.y as f64 / s,
        width: a.size.width as f64 / s,
        height: a.size.height as f64 / s,
    })
}

/// Move the buddy window (logical pixels, top-left corner).
#[tauri::command]
pub fn buddy_move(app: AppHandle, x: f64, y: f64) {
    if let Some(w) = app.get_webview_window("buddy") {
        let _ = w.set_position(tauri::LogicalPosition::new(x, y));
    }
}

/// Settings → "Play a show now" / "Try now" on a buddy card (`pack` previews that buddy).
#[tauri::command]
pub fn buddy_roam_now(app: AppHandle, pack: Option<String>) -> Result<()> {
    crate::start_roam(&app, pack)
}

#[tauri::command]
pub fn buddy_roam_end(app: AppHandle) {
    crate::end_roam(&app);
}

#[tauri::command]
pub fn buddy_images(s: S, id: String) -> Result<std::collections::BTreeMap<String, String>> {
    buddy::images(&buddy_root(&s), &id)
}

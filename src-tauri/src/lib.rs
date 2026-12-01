mod buddy;
mod commands;
mod db;
mod exams;
mod plan;
mod profile;
mod reminder;
mod review;
mod scheduler;
mod service;

use reminder::ReminderKind;
use rusqlite::Connection;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_notification::NotificationExt;

pub struct AppState {
    pub db: Mutex<Connection>,
    pub data_dir: PathBuf,
    /// What the reminder popup should show next time it renders.
    pub popup_kind: Mutex<String>,
    /// The main window asks for the PIN while this is true.
    pub locked: Mutex<bool>,
    /// Failed PIN attempts and when the current cool-down ends.
    pub pin_failures: Mutex<(u32, Option<std::time::Instant>)>,
    /// Roam mode: when the next desktop show starts, and whether one is on now.
    pub roam: Mutex<(Option<std::time::Instant>, bool)>,
}

/// Lock the main window if a PIN is set (called whenever it gets hidden).
pub fn lock_if_pin(app: &AppHandle) {
    let st = app.state::<AppState>();
    let has_pin = profile::has_pin(&st.db.lock().unwrap());
    if has_pin {
        *st.locked.lock().unwrap() = true;
        let _ = app.emit_to("main", "locked", ());
    }
}

const BUDDY_SMALL: (f64, f64) = (136.0, 156.0);
const BUDDY_LARGE: (f64, f64) = (380.0, 520.0);

/// Show the desktop buddy in the bottom-right corner, compact.
pub fn show_buddy(app: &AppHandle) {
    let mode = {
        let st = app.state::<AppState>();
        let conn = st.db.lock().unwrap();
        db::setting_json::<buddy::BuddySettings>(&conn, "buddy")
            .unwrap_or_default()
            .mode
    };
    // "Inside the app only": no desktop buddy.
    if mode == "app" {
        return;
    }
    let Some(w) = app.get_webview_window("buddy") else {
        return;
    };
    // A session wins over a roaming show: sit in the corner (and take clicks for notes).
    app.state::<AppState>().roam.lock().unwrap().1 = false;
    let _ = w.set_focusable(true);
    let _ = w.set_size(tauri::LogicalSize::new(BUDDY_SMALL.0, BUDDY_SMALL.1));
    if let Ok(Some(m)) = w.current_monitor().or_else(|_| w.primary_monitor()) {
        let area = m.work_area();
        let scale = m.scale_factor();
        let (bw, bh) = (
            (BUDDY_SMALL.0 * scale) as i32,
            (BUDDY_SMALL.1 * scale) as i32,
        );
        let margin = (12.0 * scale) as i32;
        let x = area.position.x + area.size.width as i32 - bw - margin;
        let y = area.position.y + area.size.height as i32 - bh - margin;
        let _ = w.set_position(tauri::PhysicalPosition::new(x, y));
    }
    let _ = w.emit("buddy:show", ());
    let _ = w.show();
    let _ = w.set_always_on_top(true);
}

fn buddy_settings(app: &AppHandle) -> buddy::BuddySettings {
    let st = app.state::<AppState>();
    let conn = st.db.lock().unwrap();
    db::setting_json(&conn, "buddy").unwrap_or_default()
}

/// Start a roaming show: the buddy window appears (without taking focus) and
/// its page plays a random sequence, then calls `end_roam`.
pub fn start_roam(app: &AppHandle, pack: Option<String>) -> Result<(), String> {
    let st = app.state::<AppState>();
    if service::active_session(&st.db.lock().unwrap()).is_some() {
        return Err("Your buddy is busy studying with you right now".into());
    }
    let w = app.get_webview_window("buddy").ok_or("No buddy window")?;
    st.roam.lock().unwrap().1 = true;
    let _ = w.set_focusable(false);
    let _ = w.set_size(tauri::LogicalSize::new(BUDDY_SMALL.0, BUDDY_SMALL.1));
    // Start off-screen; the page moves it into place.
    if let Ok(Some(m)) = w.primary_monitor() {
        let a = m.work_area();
        let _ = w.set_position(tauri::PhysicalPosition::new(
            a.position.x + a.size.width as i32 + 50,
            a.position.y + a.size.height as i32,
        ));
    }
    let _ = w.emit("buddy:roam", pack);
    let _ = w.set_always_on_top(true);
    let _ = w.show();
    Ok(())
}

pub fn end_roam(app: &AppHandle) {
    let st = app.state::<AppState>();
    let was = std::mem::replace(&mut st.roam.lock().unwrap().1, false);
    let session = service::active_session(&st.db.lock().unwrap()).is_some();
    if was && !session {
        hide_buddy(app);
    }
    if let Some(w) = app.get_webview_window("buddy") {
        let _ = w.set_focusable(true);
    }
}

/// Called every scheduler tick: in roam mode, bring the buddy out now and then.
pub fn maybe_roam(app: &AppHandle) {
    let b = buddy_settings(app);
    let st = app.state::<AppState>();
    let now = std::time::Instant::now();
    let seed = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64 / 1000)
        .unwrap_or(0);
    let mut r = st.roam.lock().unwrap();
    if b.mode != "roam" {
        r.0 = None;
        return;
    }
    let due = match r.0 {
        None => {
            r.0 = Some(now + buddy::next_roam_in(b.roam_minutes, seed));
            false
        }
        Some(t) => now >= t,
    };
    if !due || r.1 {
        return;
    }
    r.0 = Some(now + buddy::next_roam_in(b.roam_minutes, seed));
    drop(r);
    let busy = service::active_session(&st.db.lock().unwrap()).is_some()
        || app
            .get_webview_window("buddy")
            .and_then(|w| w.is_visible().ok())
            .unwrap_or(true);
    if !busy {
        let _ = start_roam(app, None);
    }
}

pub fn hide_buddy(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("buddy") {
        let _ = w.hide();
    }
}

/// Grow/shrink the buddy, keeping its bottom-right corner where it is and on screen.
pub fn resize_buddy(app: &AppHandle, expanded: bool) {
    let Some(w) = app.get_webview_window("buddy") else {
        return;
    };
    let (Ok(pos), Ok(size), Ok(scale)) = (w.outer_position(), w.outer_size(), w.scale_factor())
    else {
        return;
    };
    let (lw, lh) = if expanded { BUDDY_LARGE } else { BUDDY_SMALL };
    let (nw, nh) = ((lw * scale) as i32, (lh * scale) as i32);
    let right = pos.x + size.width as i32;
    let bottom = pos.y + size.height as i32;
    let (mut x, mut y) = (right - nw, bottom - nh);
    if let Ok(Some(m)) = w.current_monitor() {
        let a = m.work_area();
        x = x.clamp(a.position.x, a.position.x + a.size.width as i32 - nw);
        y = y.clamp(a.position.y, a.position.y + a.size.height as i32 - nh);
    }
    let _ = w.set_size(tauri::LogicalSize::new(lw, lh));
    let _ = w.set_position(tauri::PhysicalPosition::new(x, y));
    if expanded {
        let _ = w.set_focus();
    }
}

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Show the (pre-created) reminder popup in the bottom-right of the work area.
pub fn show_popup(app: &AppHandle, kind: &str) {
    *app.state::<AppState>().popup_kind.lock().unwrap() = kind.to_string();
    let Some(w) = app.get_webview_window("reminder") else {
        return;
    };
    if let Ok(Some(m)) = w.current_monitor().or_else(|_| w.primary_monitor()) {
        let area = m.work_area();
        let scale = m.scale_factor();
        let size = w.outer_size().unwrap_or(tauri::PhysicalSize::new(
            (420.0 * scale) as u32,
            (280.0 * scale) as u32,
        ));
        let margin = (16.0 * scale) as i32;
        let x = area.position.x + area.size.width as i32 - size.width as i32 - margin;
        let y = area.position.y + area.size.height as i32 - size.height as i32 - margin;
        let _ = w.set_position(tauri::PhysicalPosition::new(x, y));
    }
    let _ = w.emit("reminder:show", kind);
    let _ = w.show();
    let _ = w.set_always_on_top(true);
    let _ = w.set_focus();
}

pub fn notify(app: &AppHandle, title: &str, body: &str) {
    let _ = app.notification().builder().title(title).body(body).show();
}

pub fn data_changed(app: &AppHandle) {
    let _ = app.emit("data-changed", ());
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open", true, None::<&str>)?;
    let today = MenuItem::with_id(app, "today", "Today's chapter", true, None::<&str>)?;
    let snooze = MenuItem::with_id(app, "snooze1h", "Snooze reminders 1h", true, None::<&str>)?;
    let pause = MenuItem::with_id(app, "pause", "Pause reminders today", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &today, &sep, &snooze, &pause, &sep2, &quit])?;
    TrayIconBuilder::with_id("main-tray")
        .icon(app.default_window_icon().unwrap().clone())
        .tooltip("Studybell")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id.as_ref() {
            "open" => show_main(app),
            "today" => show_popup(app, "manual"),
            "snooze1h" => {
                scheduler::pause_for(app, 60);
                notify(app, "Reminders snoozed", "No reminders for the next hour.");
            }
            "pause" => {
                scheduler::skip_today(app);
                notify(app, "Reminders paused", "No more reminders today.");
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = e
            {
                show_main(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let start_minimized = std::env::args().any(|a| a == "--minimized");
    let reset_pin = std::env::args().any(|a| a == "--reset-pin");

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main(app)
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(move |app| {
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            // Missy, the buddy that comes with Studybell.
            if let Err(e) = buddy::install_bundled(&buddy::root(&data_dir)) {
                eprintln!("Could not install the built-in buddy: {e}");
            }
            let conn =
                db::open(&data_dir.join("tracker.db")).map_err(|e| format!("Database: {e}"))?;

            // First run: start at login by default (release builds only, so dev
            // runs don't register target/debug in the Run key).
            let first_run = db::setting_json::<bool>(&conn, "first_run_done").is_none();
            if first_run {
                if !cfg!(debug_assertions) {
                    let _ = app.autolaunch().enable();
                }
                let _ = db::set_setting_json(&conn, "first_run_done", &true);
            }

            if reset_pin {
                let _ = profile::remove_pin(&conn);
            }
            let locked = profile::has_pin(&conn);
            let session_running = service::active_session(&conn).is_some();
            app.manage(AppState {
                db: Mutex::new(conn),
                data_dir,
                popup_kind: Mutex::new("manual".into()),
                locked: Mutex::new(locked),
                pin_failures: Mutex::new((0, None)),
                roam: Mutex::new((None, false)),
            });
            // Windows are created here, after state is managed, so the frontend
            // never calls a command before the database is ready.
            for cfg in app.config().app.windows.clone() {
                tauri::WebviewWindowBuilder::from_config(app.handle(), &cfg)?.build()?;
            }
            if session_running {
                show_buddy(app.handle());
            }
            build_tray(app.handle())?;

            if !start_minimized {
                show_main(app.handle());
            }
            scheduler::start(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                // Both windows hide instead of closing; quit lives in the tray.
                api.prevent_close();
                let _ = window.hide();
                if window.label() == "main" {
                    let app = window.app_handle();
                    lock_if_pin(app);
                    let st = app.state::<AppState>();
                    let conn = st.db.lock().unwrap();
                    if db::setting_json::<bool>(&conn, "tray_hint_shown").is_none() {
                        let _ = db::set_setting_json(&conn, "tray_hint_shown", &true);
                        drop(conn);
                        notify(
                            app,
                            "Still running in the tray",
                            "Studybell keeps your reminders going. Quit from the tray icon.",
                        );
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_plans,
            commands::import_plan,
            commands::set_active_plan,
            commands::record_review,
            commands::list_exams,
            commands::save_exam,
            commands::delete_exam,
            commands::delete_plan,
            commands::set_start_override,
            commands::get_plan_view,
            commands::set_chapter_complete,
            commands::save_chapter_notes,
            commands::set_task_complete,
            commands::save_task_note,
            commands::set_certificate,
            commands::get_log,
            commands::save_log,
            commands::get_journal,
            commands::search,
            commands::get_settings,
            commands::save_settings,
            commands::write_bundled,
            commands::llm_prompt,
            commands::export_backup,
            commands::restore_backup,
            commands::export_report,
            commands::open_data_folder,
            commands::open_url,
            commands::popup_kind,
            commands::reminder_action,
            commands::test_reminder,
            commands::get_lock_state,
            commands::unlock,
            commands::lock_now,
            commands::save_profile,
            commands::remove_pin,
            commands::start_session,
            commands::get_active_session,
            commands::finish_session,
            commands::cancel_session,
            commands::set_session_minutes,
            commands::buddy_expand,
            commands::open_main,
            commands::get_plan_json,
            commands::save_plan_json,
            commands::buddy_packs,
            commands::buddy_create,
            commands::buddy_rename,
            commands::buddy_delete,
            commands::buddy_set_strip,
            commands::buddy_set_options,
            commands::buddy_remove_anim,
            commands::buddy_import_sheet,
            commands::buddy_images,
            commands::buddy_save_kit,
            commands::buddy_stage,
            commands::buddy_move,
            commands::buddy_roam_now,
            commands::buddy_roam_end,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

pub fn kind_str(k: ReminderKind) -> &'static str {
    match k {
        ReminderKind::Daily => "daily",
        ReminderKind::Weekly => "weekly",
        ReminderKind::Behind => "behind",
    }
}

//! Background loop: every 30 s ask `should_fire`, then toast + popup. Also
//! takes the daily automatic DB backup.

use crate::reminder::{should_fire, ReminderKind, ReminderSettings, ReminderState};
use crate::{db, kind_str, service, AppState};
use chrono::{Duration, Local, NaiveDate, NaiveDateTime};
use rusqlite::Connection;
use tauri::{AppHandle, Manager};

const DT: &str = "%Y-%m-%dT%H:%M:%S";

pub fn reminder_settings(conn: &Connection) -> ReminderSettings {
    db::setting_json(conn, "reminder").unwrap_or_default()
}

fn date_key(conn: &Connection, k: &str) -> Option<NaiveDate> {
    db::state_get(conn, k).and_then(|s| NaiveDate::parse_from_str(&s, "%Y-%m-%d").ok())
}

pub fn load_state(conn: &Connection, today: NaiveDate) -> ReminderState {
    let active = service::load_active(conn);
    ReminderState {
        last_fired_date: date_key(conn, "last_fired_date"),
        last_weekly_fired: date_key(conn, "last_weekly_fired"),
        skipped_date: date_key(conn, "skipped_date"),
        snoozed_until: db::state_get(conn, "snoozed_until")
            .and_then(|s| NaiveDateTime::parse_from_str(&s, DT).ok()),
        snooze_refire: db::state_get(conn, "snooze_refire").and_then(|s| match s.as_str() {
            "daily" => Some(ReminderKind::Daily),
            "weekly" => Some(ReminderKind::Weekly),
            "behind" => Some(ReminderKind::Behind),
            _ => None,
        }),
        last_behind_fired: date_key(conn, "last_behind_fired"),
        done_today: active
            .as_ref()
            .is_some_and(|a| service::done_today(conn, &a.id, today)),
        has_plan: active.is_some(),
        behind_count: service::behind_for_active(conn, today),
        session_active: service::active_session(conn).is_some(),
    }
}

fn record_fire(conn: &Connection, kind: ReminderKind, from_snooze: bool, today: NaiveDate) {
    let d = today.to_string();
    if from_snooze {
        let _ = db::state_set(conn, "snoozed_until", None);
        let _ = db::state_set(conn, "snooze_refire", None);
    }
    let key = match kind {
        ReminderKind::Daily => "last_fired_date",
        ReminderKind::Weekly => "last_weekly_fired",
        ReminderKind::Behind => "last_behind_fired",
    };
    let _ = db::state_set(conn, key, Some(&d));
}

/// Hold all reminders for `minutes` without re-firing afterwards (tray action).
pub fn pause_for(app: &AppHandle, minutes: i64) {
    let st = app.state::<AppState>();
    let conn = st.db.lock().unwrap();
    let until = (Local::now().naive_local() + Duration::minutes(minutes))
        .format(DT)
        .to_string();
    let _ = db::state_set(&conn, "snoozed_until", Some(&until));
    let _ = db::state_set(&conn, "snooze_refire", None);
}

/// Popup "Snooze": re-fire this kind after the configured snooze length.
pub fn snooze(app: &AppHandle, kind: &str) {
    let st = app.state::<AppState>();
    let conn = st.db.lock().unwrap();
    let mins = reminder_settings(&conn).snooze_minutes.max(1) as i64;
    let until = (Local::now().naive_local() + Duration::minutes(mins))
        .format(DT)
        .to_string();
    let refire = match kind {
        "weekly" => "weekly",
        "behind" => "behind",
        _ => "daily",
    };
    let _ = db::state_set(&conn, "snoozed_until", Some(&until));
    let _ = db::state_set(&conn, "snooze_refire", Some(refire));
}

pub fn skip_today(app: &AppHandle) {
    let st = app.state::<AppState>();
    let conn = st.db.lock().unwrap();
    let _ = db::state_set(
        &conn,
        "skipped_date",
        Some(&Local::now().date_naive().to_string()),
    );
    let _ = db::state_set(&conn, "snoozed_until", None);
    let _ = db::state_set(&conn, "snooze_refire", None);
}

/// Toast text, e.g. "Week 12 · makemore: bigram, 1h57m".
pub fn toast_text(conn: &Connection, kind: ReminderKind) -> (String, String) {
    let today = Local::now().date_naive();
    let Ok(Some(v)) = service::plan_view(conn, today) else {
        return ("Time to learn".into(), String::new());
    };
    let wk = v.current_week.clamp(1, v.total_weeks as i64);
    match kind {
        ReminderKind::Behind => {
            let n = v.behind_count;
            (
                "You're falling behind".into(),
                format!("{n} item{} from past weeks still open. A short session today gets you back on track.", if n == 1 { " is" } else { "s are" }),
            )
        }
        ReminderKind::Weekly => {
            let open = v
                .phases
                .iter()
                .flat_map(|p| &p.weeks)
                .filter(|w| w.week as i64 == wk)
                .map(|w| {
                    let ch = w
                        .chapters
                        .iter()
                        .filter(|r| {
                            v.courses
                                .iter()
                                .find(|c| c.id == r.course_id)
                                .and_then(|c| c.chapters.iter().find(|x| x.id == r.chapter_id))
                                .is_some_and(|x| x.completed_at.is_none())
                        })
                        .count();
                    ch + w.tasks.iter().filter(|t| t.completed_at.is_none()).count()
                })
                .sum::<usize>();
            (
                format!("Weekly review · Week {wk}"),
                format!(
                    "{open} open item{} this week",
                    if open == 1 { "" } else { "s" }
                ),
            )
        }
        ReminderKind::Daily => {
            let body = match &v.next_up {
                Some(n) => {
                    let dur = service::duration_label(n.duration_minutes);
                    let mut s = format!("Week {} · {}", n.week, n.title);
                    if !dur.is_empty() {
                        s += &format!(", {dur}");
                    }
                    s
                }
                None => format!("Week {wk} · everything scheduled is done 🎉"),
            };
            let body = match v.reviews.len() {
                0 => body,
                1 => format!(
                    "{body}
Plus 1 quick review"
                ),
                r => format!(
                    "{body}
Plus {r} quick reviews"
                ),
            };
            ("Time to learn".into(), body)
        }
    }
}

fn auto_backup(st: &AppState) {
    let dir = st.data_dir.join("backups");
    if std::fs::create_dir_all(&dir).is_err() {
        return;
    }
    let today = Local::now().format("%Y-%m-%d").to_string();
    let target = dir.join(format!("tracker-{today}.db"));
    if target.exists() {
        return;
    }
    {
        let conn = st.db.lock().unwrap();
        let p = target.to_string_lossy().replace('\'', "''");
        if let Err(e) = conn.execute_batch(&format!("VACUUM INTO '{p}'")) {
            eprintln!("auto backup failed: {e}");
            return;
        }
    }
    let mut files: Vec<_> = std::fs::read_dir(&dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().starts_with("tracker-"))
        .map(|e| e.path())
        .collect();
    files.sort();
    while files.len() > 7 {
        let _ = std::fs::remove_file(files.remove(0));
    }
}

pub fn fire(app: &AppHandle, kind: ReminderKind) {
    let st = app.state::<AppState>();
    let (settings, (title, body)) = {
        let conn = st.db.lock().unwrap();
        (reminder_settings(&conn), toast_text(&conn, kind))
    };
    if settings.notify {
        crate::notify(app, &title, &body);
    }
    if settings.popup {
        crate::show_popup(app, kind_str(kind));
    }
}

fn tick(app: &AppHandle) {
    let st = app.state::<AppState>();
    let fired = {
        let conn = st.db.lock().unwrap();
        let now = Local::now().naive_local();
        let settings = reminder_settings(&conn);
        let state = load_state(&conn, now.date());
        let f = should_fire(now, &settings, &state);
        if let Some(f) = f {
            record_fire(&conn, f.kind, f.from_snooze, now.date());
        }
        f
    };
    if let Some(f) = fired {
        fire(app, f.kind);
    }
    let exam_alerts = {
        let conn = st.db.lock().unwrap();
        crate::exams::take_alerts(&conn, Local::now().naive_local())
    };
    for (title, body) in exam_alerts {
        crate::notify(app, &title, &body);
    }
    crate::maybe_roam(app);
    auto_backup(&st);
}

pub fn start(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        // Small delay so windows exist before a catch-up reminder fires at startup.
        tokio::time::sleep(std::time::Duration::from_secs(3)).await;
        let mut iv = tokio::time::interval(std::time::Duration::from_secs(30));
        loop {
            iv.tick().await;
            tick(&app);
        }
    });
}

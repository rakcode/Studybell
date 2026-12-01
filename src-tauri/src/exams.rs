//! Exam, quiz and assignment dates you add yourself, with reminders a few days
//! ahead. Studybell doesn't run the exams; it just makes sure none sneaks up on you.

use crate::db::{self, err, Result};
use chrono::{Duration, NaiveDate, NaiveDateTime, NaiveTime};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

/// Reminders go out from this time on their day (or at the first check after it).
const ALERT_AT: (u32, u32) = (8, 0);

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Exam {
    #[serde(default)]
    pub id: i64,
    pub title: String,
    /// exam, quiz, assignment or other
    pub kind: String,
    /// YYYY-MM-DD
    pub date: String,
    /// HH:MM, optional
    pub time: Option<String>,
    pub course_id: Option<String>,
    #[serde(default)]
    pub notes: String,
    /// Days before to remind, e.g. [7, 1, 0] (0 = the morning of).
    pub remind: Vec<i64>,
    /// Score or how it went, filled in afterwards.
    #[serde(default)]
    pub result: String,
}

fn row(r: &rusqlite::Row) -> rusqlite::Result<Exam> {
    let remind: String = r.get(7)?;
    Ok(Exam {
        id: r.get(0)?,
        title: r.get(1)?,
        kind: r.get(2)?,
        date: r.get(3)?,
        time: r.get(4)?,
        course_id: r.get(5)?,
        notes: r.get(6)?,
        remind: serde_json::from_str(&remind).unwrap_or_default(),
        result: r.get(8)?,
    })
}

const COLS: &str = "id,title,kind,date,time,course_id,notes,remind,result";

pub fn list(conn: &Connection) -> Result<Vec<Exam>> {
    let mut st = conn
        .prepare(&format!(
            "SELECT {COLS} FROM exams ORDER BY date, COALESCE(time,''), id"
        ))
        .map_err(err)?;
    let rows = st.query_map([], row).map_err(err)?;
    rows.collect::<std::result::Result<_, _>>().map_err(err)
}

fn check(e: &Exam) -> Result<()> {
    if e.title.trim().is_empty() {
        return Err("Give it a name, e.g. \"Rust midterm\"".into());
    }
    NaiveDate::parse_from_str(&e.date, "%Y-%m-%d").map_err(|_| "Pick a date".to_string())?;
    if let Some(t) = e.time.as_deref().filter(|t| !t.is_empty()) {
        NaiveTime::parse_from_str(t, "%H:%M").map_err(|_| format!("Bad time: {t}"))?;
    }
    if !["exam", "quiz", "assignment", "other"].contains(&e.kind.as_str()) {
        return Err(format!("Unknown type: {}", e.kind));
    }
    Ok(())
}

/// Add (id 0) or update an exam. Returns its id.
pub fn save(conn: &Connection, e: &Exam) -> Result<i64> {
    check(e)?;
    let time = e.time.clone().filter(|t| !t.is_empty());
    let remind = serde_json::to_string(&e.remind).map_err(err)?;
    if e.id == 0 {
        conn.execute(
            "INSERT INTO exams(title,kind,date,time,course_id,notes,remind,result) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
            params![e.title.trim(), e.kind, e.date, time, e.course_id, e.notes, remind, e.result],
        )
        .map_err(err)?;
        return Ok(conn.last_insert_rowid());
    }
    let old: Option<(String, Option<String>)> = conn
        .query_row("SELECT date, time FROM exams WHERE id=?1", [e.id], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .optional()
        .map_err(err)?;
    let Some(old) = old else {
        return Err("That exam no longer exists".into());
    };
    conn.execute(
        "UPDATE exams SET title=?2,kind=?3,date=?4,time=?5,course_id=?6,notes=?7,remind=?8,result=?9 WHERE id=?1",
        params![e.id, e.title.trim(), e.kind, e.date, time, e.course_id, e.notes, remind, e.result],
    )
    .map_err(err)?;
    // Moved to another day: its reminders go out again for the new date.
    if old != (e.date.clone(), time) {
        forget_alerts(conn, e.id)?;
    }
    Ok(e.id)
}

pub fn delete(conn: &Connection, id: i64) -> Result<()> {
    conn.execute("DELETE FROM exams WHERE id=?1", [id])
        .map_err(err)?;
    forget_alerts(conn, id)
}

fn forget_alerts(conn: &Connection, id: i64) -> Result<()> {
    conn.execute(
        "DELETE FROM reminder_state WHERE key LIKE ?1",
        [format!("exam:{id}:%")],
    )
    .map(|_| ())
    .map_err(err)
}

fn starts(e: &Exam) -> Option<NaiveDateTime> {
    let d = NaiveDate::parse_from_str(&e.date, "%Y-%m-%d").ok()?;
    let t = e
        .time
        .as_deref()
        .and_then(|t| NaiveTime::parse_from_str(t, "%H:%M").ok())
        .unwrap_or(NaiveTime::from_hms_opt(23, 59, 0)?);
    Some(d.and_time(t))
}

/// Which reminder (days before) is due now, if any. Only the closest one goes
/// out: after a few days with the computer off you get one alert, not three.
pub fn due_alert(e: &Exam, now: NaiveDateTime, fired: &dyn Fn(i64) -> bool) -> Option<i64> {
    let start = starts(e)?;
    if now >= start {
        return None;
    }
    let day = NaiveDate::parse_from_str(&e.date, "%Y-%m-%d").ok()?;
    let at = NaiveTime::from_hms_opt(ALERT_AT.0, ALERT_AT.1, 0)?;
    let closest = e
        .remind
        .iter()
        .copied()
        .filter(|&d| d >= 0 && now >= (day - Duration::days(d)).and_time(at))
        .min()?;
    (!fired(closest)).then_some(closest)
}

pub fn alert_text(e: &Exam, days: i64) -> (String, String) {
    let kind = match e.kind.as_str() {
        "quiz" => "Quiz",
        "assignment" => "Assignment due",
        "other" => "Coming up",
        _ => "Exam",
    };
    let when = match days {
        0 => "today".to_string(),
        1 => "tomorrow".to_string(),
        d => format!("in {d} days"),
    };
    let date = NaiveDate::parse_from_str(&e.date, "%Y-%m-%d")
        .map(|d| d.format("%a %-d %b").to_string())
        .unwrap_or_else(|_| e.date.clone());
    let at = e
        .time
        .as_deref()
        .map(|t| format!(", {t}"))
        .unwrap_or_default();
    (
        format!("{kind} {when}: {}", e.title),
        format!("{date}{at}. A short review session now pays off."),
    )
}

/// Reminders due right now, marked as sent. Called from the scheduler tick.
pub fn take_alerts(conn: &Connection, now: NaiveDateTime) -> Vec<(String, String)> {
    let Ok(exams) = list(conn) else { return vec![] };
    let mut out = vec![];
    for e in exams {
        let fired = |d: i64| db::state_get(conn, &format!("exam:{}:{d}", e.id)).is_some();
        if let Some(days) = due_alert(&e, now, &fired) {
            // Mark this one and every earlier (larger) one as sent.
            for d in e.remind.iter().filter(|&&d| d >= days) {
                let _ = db::state_set(
                    conn,
                    &format!("exam:{}:{d}", e.id),
                    Some(&now.date().to_string()),
                );
            }
            out.push(alert_text(&e, days));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn exam(date: &str, time: Option<&str>, remind: &[i64]) -> Exam {
        Exam {
            id: 0,
            title: "Rust midterm".into(),
            kind: "exam".into(),
            date: date.into(),
            time: time.map(Into::into),
            course_id: None,
            notes: String::new(),
            remind: remind.to_vec(),
            result: String::new(),
        }
    }
    fn at(s: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M").unwrap()
    }

    #[test]
    fn alert_timing() {
        let e = exam("2026-12-12", Some("10:00"), &[7, 1, 0]);
        let none = |_| false;
        assert_eq!(
            due_alert(&e, at("2026-12-05 07:59"), &none),
            None,
            "before 8am"
        );
        assert_eq!(due_alert(&e, at("2026-12-05 08:00"), &none), Some(7));
        assert_eq!(
            due_alert(&e, at("2026-12-05 08:00"), &|d| d == 7),
            None,
            "already sent"
        );
        assert_eq!(
            due_alert(&e, at("2026-12-11 20:00"), &none),
            Some(1),
            "only the closest"
        );
        assert_eq!(due_alert(&e, at("2026-12-12 09:00"), &none), Some(0));
        assert_eq!(
            due_alert(&e, at("2026-12-12 10:00"), &none),
            None,
            "it has started"
        );
        let no_time = exam("2026-12-12", None, &[0]);
        assert_eq!(due_alert(&no_time, at("2026-12-12 22:00"), &none), Some(0));
        assert_eq!(
            due_alert(
                &exam("2026-12-12", None, &[]),
                at("2026-12-12 09:00"),
                &none
            ),
            None
        );
    }

    #[test]
    fn save_list_alert_and_move() {
        let conn = db::open_memory();
        let id = save(&conn, &exam("2026-12-12", Some("10:00"), &[7, 1])).unwrap();
        assert_eq!(list(&conn).unwrap()[0].remind, vec![7, 1]);
        assert!(save(&conn, &exam("nope", None, &[])).is_err());

        let a = take_alerts(&conn, at("2026-12-11 09:00"));
        assert_eq!(a[0].0, "Exam tomorrow: Rust midterm");
        assert!(
            take_alerts(&conn, at("2026-12-11 09:30")).is_empty(),
            "sent once"
        );

        // Moving it to a new date lets its reminders go out again.
        let mut e = list(&conn).unwrap().remove(0);
        e.date = "2026-12-19".into();
        save(&conn, &e).unwrap();
        assert_eq!(take_alerts(&conn, at("2026-12-18 09:00")).len(), 1);

        delete(&conn, id).unwrap();
        assert!(list(&conn).unwrap().is_empty());
    }

    #[test]
    fn text() {
        let e = exam("2026-12-12", Some("10:00"), &[3]);
        assert_eq!(alert_text(&e, 3).0, "Exam in 3 days: Rust midterm");
        assert!(alert_text(&e, 0).1.starts_with("Sat 12 Dec, 10:00"));
    }
}

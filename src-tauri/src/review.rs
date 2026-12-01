//! Recall checks and spaced reviews.
//!
//! Finishing a chapter queues a recall check for today: write down what you
//! remember, compare with your notes, rate yourself. Each "Got it" pushes the
//! next review further out (1, 3, 7, 21, 60, 150 days); "Partly" repeats the
//! current gap at a shorter step; "Missed it" starts over tomorrow.

use crate::db::{self, err, Result};
use chrono::{Duration, NaiveDate};
use rusqlite::{params, Connection};
use serde::Serialize;

/// Days until the next review after `step` successful recalls.
const LADDER: [i64; 6] = [1, 3, 7, 21, 60, 150];

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DueReview {
    pub course_id: String,
    pub chapter_id: String,
    /// Successful recalls so far; 0 means the first check after finishing.
    pub step: i64,
    pub due: String,
    pub last_rating: Option<String>,
}

/// New step and days until the next review, for a rating at `step`.
pub fn next(step: i64, rating: &str) -> (i64, i64) {
    let at = |s: i64| LADDER[s.clamp(0, LADDER.len() as i64 - 1) as usize];
    match rating {
        "got" => (step + 1, at(step)),
        "partly" => (step, at(step - 1)),
        _ => (0, 1),
    }
}

fn active_id(conn: &Connection) -> Result<String> {
    db::active_plan_row(conn)
        .map(|r| r.0)
        .ok_or_else(|| "No active plan".to_string())
}

/// A chapter was finished: ask for a recall check today (kept if already queued).
pub fn queue(
    conn: &Connection,
    plan: &str,
    course: &str,
    chapter: &str,
    today: NaiveDate,
) -> Result<()> {
    conn.execute(
        "INSERT OR IGNORE INTO reviews(plan_id,course_id,chapter_id,step,due) VALUES(?1,?2,?3,0,?4)",
        params![plan, course, chapter, today.to_string()],
    )
    .map(|_| ())
    .map_err(err)
}

/// A chapter was unticked: no more reviews for it.
pub fn forget(conn: &Connection, plan: &str, course: &str, chapter: &str) -> Result<()> {
    conn.execute(
        "DELETE FROM reviews WHERE plan_id=?1 AND course_id=?2 AND chapter_id=?3",
        params![plan, course, chapter],
    )
    .map(|_| ())
    .map_err(err)
}

/// Reviews due today or earlier for a plan, oldest first.
pub fn due(conn: &Connection, plan: &str, today: NaiveDate) -> Result<Vec<DueReview>> {
    let mut st = conn
        .prepare(
            "SELECT course_id, chapter_id, step, due, last_rating FROM reviews
             WHERE plan_id=?1 AND due<=?2 ORDER BY due, step, course_id, chapter_id",
        )
        .map_err(err)?;
    let rows = st
        .query_map(params![plan, today.to_string()], |r| {
            Ok(DueReview {
                course_id: r.get(0)?,
                chapter_id: r.get(1)?,
                step: r.get(2)?,
                due: r.get(3)?,
                last_rating: r.get(4)?,
            })
        })
        .map_err(err)?;
    rows.collect::<std::result::Result<_, _>>().map_err(err)
}

/// Save a recall: log it and schedule the next review. Returns the next due date.
pub fn record(
    conn: &Connection,
    course: &str,
    chapter: &str,
    rating: &str,
    answer: &str,
    now: &str,
    today: NaiveDate,
) -> Result<String> {
    if !["got", "partly", "missed"].contains(&rating) {
        return Err(format!("Unknown rating: {rating}"));
    }
    let plan = active_id(conn)?;
    let step: i64 = conn
        .query_row(
            "SELECT step FROM reviews WHERE plan_id=?1 AND course_id=?2 AND chapter_id=?3",
            params![plan, course, chapter],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let (step, days) = next(step, rating);
    let due = (today + Duration::days(days)).to_string();
    conn.execute(
        "INSERT INTO reviews(plan_id,course_id,chapter_id,step,due,last_rating,last_at) VALUES(?1,?2,?3,?4,?5,?6,?7)
         ON CONFLICT(plan_id,course_id,chapter_id) DO UPDATE SET step=excluded.step, due=excluded.due,
           last_rating=excluded.last_rating, last_at=excluded.last_at",
        params![plan, course, chapter, step, due, rating, now],
    )
    .map_err(err)?;
    conn.execute(
        "INSERT INTO review_log(plan_id,course_id,chapter_id,at,rating,answer_md) VALUES(?1,?2,?3,?4,?5,?6)",
        params![plan, course, chapter, now, rating, answer],
    )
    .map_err(err)?;
    // The first recall becomes the chapter's notes if it has none yet.
    if !answer.trim().is_empty() {
        conn.execute(
            "UPDATE chapter_progress SET notes_md=?4, notes_updated_at=?5
             WHERE plan_id=?1 AND course_id=?2 AND chapter_id=?3 AND TRIM(notes_md)=''",
            params![plan, course, chapter, answer.trim(), now],
        )
        .map_err(err)?;
    }
    Ok(due)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
    }

    #[test]
    fn ladder_steps() {
        assert_eq!(next(0, "got"), (1, 1));
        assert_eq!(next(1, "got"), (2, 3));
        assert_eq!(next(3, "got"), (4, 21));
        assert_eq!(next(9, "got"), (10, 150), "stays at the longest gap");
        assert_eq!(next(0, "partly"), (0, 1));
        assert_eq!(next(3, "partly"), (3, 7), "one step shorter, same step");
        assert_eq!(next(4, "missed"), (0, 1), "starts over tomorrow");
    }

    #[test]
    fn queue_record_and_due() {
        let conn = db::open_memory();
        conn.execute(
            "INSERT INTO plans(id,title,json,imported_at,updated_at,is_active) VALUES('p','P','{}','x','x',1)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO chapter_progress(plan_id,course_id,chapter_id,completed_at) VALUES('p','c','a','x')",
            [],
        )
        .unwrap();
        let today = d("2026-12-01");
        queue(&conn, "p", "c", "a", today).unwrap();
        queue(&conn, "p", "c", "a", d("2026-12-05")).unwrap(); // already queued: unchanged
        assert_eq!(due(&conn, "p", today).unwrap().len(), 1);

        let next_due = record(
            &conn,
            "c",
            "a",
            "got",
            "attention is weighted lookup",
            "now",
            today,
        )
        .unwrap();
        assert_eq!(next_due, "2026-12-02");
        assert!(due(&conn, "p", today).unwrap().is_empty());
        let r = &due(&conn, "p", d("2026-12-02")).unwrap()[0];
        assert_eq!((r.step, r.last_rating.as_deref()), (1, Some("got")));

        let notes: String = conn
            .query_row(
                "SELECT notes_md FROM chapter_progress WHERE chapter_id='a'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(
            notes, "attention is weighted lookup",
            "first recall fills empty notes"
        );
        record(&conn, "c", "a", "got", "something else", "now", today).unwrap();
        let notes: String = conn
            .query_row(
                "SELECT notes_md FROM chapter_progress WHERE chapter_id='a'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(
            notes, "attention is weighted lookup",
            "existing notes are never overwritten"
        );

        assert!(record(&conn, "c", "a", "meh", "", "now", today).is_err());
        forget(&conn, "p", "c", "a").unwrap();
        assert!(due(&conn, "p", d("2027-12-01")).unwrap().is_empty());
    }
}

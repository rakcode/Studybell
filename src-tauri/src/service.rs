//! Business logic over a SQLite connection. Tauri-free so it can be unit tested.

use crate::db::{self, err, Result};
use crate::plan::{self, PlanFile, TitledText};
use chrono::{Duration, Local, NaiveDate, SecondsFormat};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, HashMap, HashSet};

pub fn now_iso() -> String {
    Local::now().to_rfc3339_opts(SecondsFormat::Secs, false)
}

pub fn today() -> NaiveDate {
    Local::now().date_naive()
}

fn parse_date(s: &str) -> Option<NaiveDate> {
    NaiveDate::parse_from_str(s.get(..10)?, "%Y-%m-%d").ok()
}

// ---------------------------------------------------------------- plans

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub ok: bool,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
    pub plan_id: Option<String>,
    pub title: Option<String>,
    pub updated: bool,
    pub orphaned: usize,
}

pub fn import_plan(conn: &mut Connection, text: &str) -> Result<ImportResult> {
    let (parsed, v) = plan::validate(text);
    let Some(p) = parsed else {
        return Ok(ImportResult {
            ok: false,
            errors: v.errors,
            warnings: v.warnings,
            plan_id: None,
            title: None,
            updated: false,
            orphaned: 0,
        });
    };
    // Store a normalised copy of the validated JSON.
    let json = serde_json::to_string(&p).map_err(err)?;
    let now = now_iso();
    let tx = conn.transaction().map_err(err)?;
    let exists: bool = tx
        .query_row("SELECT 1 FROM plans WHERE id=?1", [&p.plan.id], |_| Ok(()))
        .optional()
        .map_err(err)?
        .is_some();
    if exists {
        tx.execute(
            "UPDATE plans SET title=?2, subtitle=?3, json=?4, updated_at=?5 WHERE id=?1",
            params![p.plan.id, p.plan.title, p.plan.subtitle, json, now],
        )
        .map_err(err)?;
    } else {
        tx.execute("UPDATE plans SET is_active=0", [])
            .map_err(err)?;
        tx.execute(
            "INSERT INTO plans(id,title,subtitle,json,imported_at,updated_at,is_active) VALUES(?1,?2,?3,?4,?5,?5,1)",
            params![p.plan.id, p.plan.title, p.plan.subtitle, json, now],
        )
        .map_err(err)?;
    }
    tx.commit().map_err(err)?;
    let orphaned = orphans(conn, &p.plan.id, &p)?.len();
    Ok(ImportResult {
        ok: true,
        errors: vec![],
        warnings: v.warnings,
        plan_id: Some(p.plan.id.clone()),
        title: Some(p.plan.title.clone()),
        updated: exists,
        orphaned,
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanSummary {
    pub id: String,
    pub title: String,
    pub subtitle: Option<String>,
    pub start_date: String,
    pub start_date_override: Option<String>,
    pub imported_at: String,
    pub updated_at: String,
    pub is_active: bool,
    pub total_weeks: u32,
}

pub fn list_plans(conn: &Connection) -> Result<Vec<PlanSummary>> {
    let mut st = conn
        .prepare("SELECT id,title,subtitle,json,start_date_override,imported_at,updated_at,is_active FROM plans ORDER BY imported_at")
        .map_err(err)?;
    let rows = st
        .query_map([], |r| {
            let json: String = r.get(3)?;
            let pf: Option<PlanFile> = serde_json::from_str(&json).ok();
            Ok(PlanSummary {
                id: r.get(0)?,
                title: r.get(1)?,
                subtitle: r.get(2)?,
                start_date: pf
                    .as_ref()
                    .map(|p| p.plan.start_date.clone())
                    .unwrap_or_default(),
                total_weeks: pf.as_ref().map(|p| p.total_weeks()).unwrap_or(0),
                start_date_override: r.get(4)?,
                imported_at: r.get(5)?,
                updated_at: r.get(6)?,
                is_active: r.get::<_, i64>(7)? == 1,
            })
        })
        .map_err(err)?;
    rows.collect::<std::result::Result<_, _>>().map_err(err)
}

pub fn set_active_plan(conn: &Connection, id: &str) -> Result<()> {
    conn.execute("UPDATE plans SET is_active = (id = ?1)", [id])
        .map_err(err)?;
    Ok(())
}

pub fn delete_plan(conn: &mut Connection, id: &str) -> Result<()> {
    let tx = conn.transaction().map_err(err)?;
    for t in [
        "chapter_progress",
        "task_progress",
        "certificates",
        "daily_logs",
        "sessions",
        "reviews",
        "review_log",
    ] {
        tx.execute(&format!("DELETE FROM {t} WHERE plan_id=?1"), [id])
            .map_err(err)?;
    }
    let was_active: bool = tx
        .query_row("SELECT is_active FROM plans WHERE id=?1", [id], |r| {
            r.get::<_, i64>(0)
        })
        .optional()
        .map_err(err)?
        == Some(1);
    tx.execute("DELETE FROM plans WHERE id=?1", [id])
        .map_err(err)?;
    if was_active {
        tx.execute(
            "UPDATE plans SET is_active=1 WHERE id=(SELECT id FROM plans ORDER BY updated_at DESC LIMIT 1)",
            [],
        )
        .map_err(err)?;
    }
    tx.commit().map_err(err)
}

pub fn set_start_override(conn: &Connection, id: &str, date: Option<String>) -> Result<()> {
    let date = date.filter(|d| !d.trim().is_empty());
    if let Some(d) = &date {
        NaiveDate::parse_from_str(d, "%Y-%m-%d")
            .map_err(|_| format!("\"{d}\" is not a valid date"))?;
    }
    conn.execute(
        "UPDATE plans SET start_date_override=?2 WHERE id=?1",
        params![id, date],
    )
    .map_err(err)?;
    Ok(())
}

pub struct Active {
    pub id: String,
    pub plan: PlanFile,
    pub start: NaiveDate,
    pub start_override: Option<String>,
}

pub fn load_active(conn: &Connection) -> Option<Active> {
    let (id, json, ovr) = db::active_plan_row(conn)?;
    let plan: PlanFile = serde_json::from_str(&json).ok()?;
    let start = ovr
        .as_deref()
        .and_then(parse_date)
        .unwrap_or_else(|| plan.start_date());
    Some(Active {
        id,
        plan,
        start,
        start_override: ovr,
    })
}

// ---------------------------------------------------------------- views

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ChapterView {
    pub id: String,
    pub title: String,
    pub url: Option<String>,
    pub duration_minutes: Option<u32>,
    pub completed_at: Option<String>,
    pub notes_md: String,
    pub notes_updated_at: Option<String>,
    pub week: Option<u32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Earned {
    pub earned_at: String,
    pub url: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CourseView {
    pub id: String,
    pub title: String,
    pub provider: Option<String>,
    pub url: Option<String>,
    pub optional: bool,
    pub certificate_available: bool,
    pub certificate_type: Option<String>,
    pub earned: Option<Earned>,
    pub chapters: Vec<ChapterView>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskView {
    pub id: String,
    pub text: String,
    pub completed_at: Option<String>,
    pub note: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RefView {
    pub course_id: String,
    pub chapter_id: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WeekView {
    pub week: u32,
    pub focus: String,
    pub start_date: String,
    pub end_date: String,
    pub chapters: Vec<RefView>,
    pub tasks: Vec<TaskView>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PhaseView {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub optional: bool,
    pub weeks: Vec<WeekView>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct NextUp {
    pub course_id: String,
    pub chapter_id: String,
    pub course_title: String,
    pub title: String,
    pub url: Option<String>,
    pub duration_minutes: Option<u32>,
    pub week: u32,
    pub overdue: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Orphan {
    pub kind: String,
    pub id: String,
    pub completed_at: Option<String>,
    pub has_notes: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanView {
    pub id: String,
    pub title: String,
    pub subtitle: Option<String>,
    pub hours_per_week: Option<f64>,
    pub start_date: String,
    pub original_start_date: String,
    pub start_date_override: Option<String>,
    pub today: String,
    pub total_weeks: u32,
    /// Raw: < 1 before the start, > total after the end.
    pub current_week: i64,
    pub ground_rules: Vec<TitledText>,
    pub notes: Vec<TitledText>,
    pub courses: Vec<CourseView>,
    pub phases: Vec<PhaseView>,
    pub orphans: Vec<Orphan>,
    pub next_up: Option<NextUp>,
    pub streak: u32,
    pub done_today: bool,
    /// Open chapters + tasks in weeks that already ended.
    pub behind_count: u32,
    /// Recall checks and reviews due today or earlier.
    pub reviews: Vec<crate::review::DueReview>,
}

pub fn week_start(start: NaiveDate, n: u32) -> NaiveDate {
    start + Duration::days(7 * (n as i64 - 1))
}

pub fn current_week(start: NaiveDate, today: NaiveDate) -> i64 {
    let d = (today - start).num_days();
    d.div_euclid(7) + 1
}

/// (course_id, chapter_id) -> (completed_at, notes_md, notes_updated_at)
type ChapterProgress = HashMap<(String, String), (Option<String>, String, Option<String>)>;

struct Progress {
    chapters: ChapterProgress,
    tasks: HashMap<String, (Option<String>, String)>,
    certs: HashMap<String, (String, String)>,
}

fn load_progress(conn: &Connection, plan_id: &str) -> Result<Progress> {
    let mut chapters = HashMap::new();
    let mut st = conn
        .prepare("SELECT course_id,chapter_id,completed_at,notes_md,notes_updated_at FROM chapter_progress WHERE plan_id=?1")
        .map_err(err)?;
    let rows = st
        .query_map([plan_id], |r| {
            Ok(((r.get(0)?, r.get(1)?), (r.get(2)?, r.get(3)?, r.get(4)?)))
        })
        .map_err(err)?;
    for r in rows {
        let (k, v) = r.map_err(err)?;
        chapters.insert(k, v);
    }
    let mut tasks = HashMap::new();
    let mut st = conn
        .prepare("SELECT task_id,completed_at,note FROM task_progress WHERE plan_id=?1")
        .map_err(err)?;
    let rows = st
        .query_map([plan_id], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?))))
        .map_err(err)?;
    for r in rows {
        let (k, v) = r.map_err(err)?;
        tasks.insert(k, v);
    }
    let mut certs = HashMap::new();
    let mut st = conn
        .prepare("SELECT course_id,earned_at,url FROM certificates WHERE plan_id=?1")
        .map_err(err)?;
    let rows = st
        .query_map([plan_id], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?))))
        .map_err(err)?;
    for r in rows {
        let (k, v) = r.map_err(err)?;
        certs.insert(k, v);
    }
    Ok(Progress {
        chapters,
        tasks,
        certs,
    })
}

pub fn orphans(conn: &Connection, plan_id: &str, plan: &PlanFile) -> Result<Vec<Orphan>> {
    let pr = load_progress(conn, plan_id)?;
    let mut out = vec![];
    for ((c, ch), (done, notes, _)) in &pr.chapters {
        if plan.chapter(c, ch).is_none() && (done.is_some() || !notes.is_empty()) {
            out.push(Orphan {
                kind: "chapter".into(),
                id: format!("{c} / {ch}"),
                completed_at: done.clone(),
                has_notes: !notes.is_empty(),
            });
        }
    }
    for (t, (done, note)) in &pr.tasks {
        if plan.task(t).is_none() && (done.is_some() || !note.is_empty()) {
            out.push(Orphan {
                kind: "task".into(),
                id: t.clone(),
                completed_at: done.clone(),
                has_notes: !note.is_empty(),
            });
        }
    }
    for (c, (at, _)) in &pr.certs {
        if plan.course(c).is_none() {
            out.push(Orphan {
                kind: "certificate".into(),
                id: c.clone(),
                completed_at: Some(at.clone()),
                has_notes: false,
            });
        }
    }
    out.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(out)
}

fn activity_dates(conn: &Connection, plan_id: &str) -> Result<HashSet<NaiveDate>> {
    let mut st = conn
        .prepare(
            "SELECT completed_at FROM chapter_progress WHERE plan_id=?1 AND completed_at IS NOT NULL
             UNION ALL SELECT completed_at FROM task_progress WHERE plan_id=?1 AND completed_at IS NOT NULL
             UNION ALL SELECT date FROM daily_logs WHERE plan_id=?1 AND trim(body_md) <> ''",
        )
        .map_err(err)?;
    let rows = st
        .query_map([plan_id], |r| r.get::<_, String>(0))
        .map_err(err)?;
    Ok(rows
        .filter_map(|r| r.ok())
        .filter_map(|s| parse_date(&s))
        .collect())
}

/// Consecutive days with activity, ending today (or yesterday if today has none yet).
pub fn streak(dates: &HashSet<NaiveDate>, today: NaiveDate) -> u32 {
    let mut d = if dates.contains(&today) {
        today
    } else {
        today - Duration::days(1)
    };
    let mut n = 0;
    while dates.contains(&d) {
        n += 1;
        d -= Duration::days(1);
    }
    n
}

pub fn done_today(conn: &Connection, plan_id: &str, today: NaiveDate) -> bool {
    let d = today.format("%Y-%m-%d").to_string();
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM chapter_progress WHERE plan_id=?1 AND substr(completed_at,1,10)=?2)
             OR EXISTS(SELECT 1 FROM task_progress WHERE plan_id=?1 AND substr(completed_at,1,10)=?2)",
        params![plan_id, d],
        |r| r.get::<_, bool>(0),
    )
    .unwrap_or(false)
}

fn open_chapter<'a>(
    pr: &Progress,
    w: &'a crate::plan::Week,
) -> Option<&'a crate::plan::ChapterRef> {
    w.chapters.iter().find(|r| {
        pr.chapters
            .get(&(r.course_id.clone(), r.chapter_id.clone()))
            .and_then(|x| x.0.as_ref())
            .is_none()
    })
}

/// Chapters + tasks of a week that aren't done yet.
fn open_in_week(w: &crate::plan::Week, pr: &Progress) -> usize {
    let ch = w
        .chapters
        .iter()
        .filter(|r| {
            pr.chapters
                .get(&(r.course_id.clone(), r.chapter_id.clone()))
                .and_then(|x| x.0.as_ref())
                .is_none()
        })
        .count();
    let t = w
        .tasks
        .iter()
        .filter(|t| pr.tasks.get(&t.id).and_then(|x| x.0.as_ref()).is_none())
        .count();
    ch + t
}

fn behind_count(a: &Active, pr: &Progress, today: NaiveDate) -> u32 {
    a.plan
        .weeks()
        .filter(|(_, w)| week_start(a.start, w.week) + Duration::days(6) < today)
        .map(|(_, w)| open_in_week(w, pr) as u32)
        .sum()
}

/// This calendar week of the plan has items and all of them are done.
pub fn week_complete(conn: &Connection, today: NaiveDate) -> bool {
    let Some(a) = load_active(conn) else {
        return false;
    };
    let Ok(pr) = load_progress(conn, &a.id) else {
        return false;
    };
    let cur = current_week(a.start, today);
    let done = a
        .plan
        .weeks()
        .find(|(_, w)| w.week as i64 == cur)
        .is_some_and(|(_, w)| {
            !(w.chapters.is_empty() && w.tasks.is_empty()) && open_in_week(w, &pr) == 0
        });
    done
}

pub fn behind_for_active(conn: &Connection, today: NaiveDate) -> u32 {
    let Some(a) = load_active(conn) else { return 0 };
    load_progress(conn, &a.id)
        .map(|pr| behind_count(&a, &pr, today))
        .unwrap_or(0)
}

fn next_up(a: &Active, pr: &Progress, cur: i64) -> Option<NextUp> {
    let total = a.plan.total_weeks() as i64;
    // After the plan ends this still surfaces overdue leftovers.
    let cur = cur.clamp(1, total.max(1)) as u32;
    let open = |w| open_chapter(pr, w);
    let make = |w: u32, r: &crate::plan::ChapterRef, overdue: bool| {
        let (c, ch) = a.plan.chapter(&r.course_id, &r.chapter_id)?;
        Some(NextUp {
            course_id: c.id.clone(),
            chapter_id: ch.id.clone(),
            course_title: c.title.clone(),
            title: ch.title.clone(),
            url: ch.url.clone().or_else(|| c.url.clone()),
            duration_minutes: ch.duration_minutes,
            week: w,
            overdue,
        })
    };
    if let Some((_, w)) = a.plan.weeks().find(|(_, w)| w.week == cur) {
        if let Some(r) = open(w) {
            return make(w.week, r, false);
        }
    }
    a.plan
        .weeks()
        .filter(|(_, w)| w.week < cur)
        .find_map(|(_, w)| open(w).and_then(|r| make(w.week, r, true)))
}

pub fn plan_view(conn: &Connection, today: NaiveDate) -> Result<Option<PlanView>> {
    let Some(a) = load_active(conn) else {
        return Ok(None);
    };
    let pr = load_progress(conn, &a.id)?;
    let mut chapter_week: HashMap<(&str, &str), u32> = HashMap::new();
    for (_, w) in a.plan.weeks() {
        for r in &w.chapters {
            chapter_week
                .entry((r.course_id.as_str(), r.chapter_id.as_str()))
                .or_insert(w.week);
        }
    }
    let courses = a
        .plan
        .courses
        .iter()
        .map(|c| CourseView {
            id: c.id.clone(),
            title: c.title.clone(),
            provider: c.provider.clone(),
            url: c.url.clone(),
            optional: c.optional,
            certificate_available: c.certificate.as_ref().is_some_and(|x| x.available),
            certificate_type: c.certificate.as_ref().and_then(|x| x.kind.clone()),
            earned: pr.certs.get(&c.id).map(|(e, u)| Earned {
                earned_at: e.clone(),
                url: u.clone(),
            }),
            chapters: c
                .chapters
                .iter()
                .map(|ch| {
                    let p = pr.chapters.get(&(c.id.clone(), ch.id.clone()));
                    ChapterView {
                        id: ch.id.clone(),
                        title: ch.title.clone(),
                        url: ch.url.clone(),
                        duration_minutes: ch.duration_minutes,
                        completed_at: p.and_then(|x| x.0.clone()),
                        notes_md: p.map(|x| x.1.clone()).unwrap_or_default(),
                        notes_updated_at: p.and_then(|x| x.2.clone()),
                        week: chapter_week.get(&(c.id.as_str(), ch.id.as_str())).copied(),
                    }
                })
                .collect(),
        })
        .collect();
    let phases = a
        .plan
        .phases
        .iter()
        .map(|p| PhaseView {
            id: p.id.clone(),
            title: p.title.clone(),
            description: p.description.clone(),
            optional: p.optional,
            weeks: p
                .weeks
                .iter()
                .map(|w| {
                    let s = week_start(a.start, w.week);
                    WeekView {
                        week: w.week,
                        focus: w.focus.clone(),
                        start_date: s.to_string(),
                        end_date: (s + Duration::days(6)).to_string(),
                        chapters: w
                            .chapters
                            .iter()
                            .map(|r| RefView {
                                course_id: r.course_id.clone(),
                                chapter_id: r.chapter_id.clone(),
                            })
                            .collect(),
                        tasks: w
                            .tasks
                            .iter()
                            .map(|t| {
                                let p = pr.tasks.get(&t.id);
                                TaskView {
                                    id: t.id.clone(),
                                    text: t.text.clone(),
                                    completed_at: p.and_then(|x| x.0.clone()),
                                    note: p.map(|x| x.1.clone()).unwrap_or_default(),
                                }
                            })
                            .collect(),
                    }
                })
                .collect(),
        })
        .collect();
    let cur = current_week(a.start, today);
    let dates = activity_dates(conn, &a.id)?;
    let behind_count = behind_count(&a, &pr, today);
    Ok(Some(PlanView {
        id: a.id.clone(),
        title: a.plan.plan.title.clone(),
        subtitle: a.plan.plan.subtitle.clone(),
        hours_per_week: a.plan.plan.hours_per_week,
        start_date: a.start.to_string(),
        original_start_date: a.plan.plan.start_date.clone(),
        start_date_override: a.start_override.clone(),
        today: today.to_string(),
        total_weeks: a.plan.total_weeks(),
        current_week: cur,
        ground_rules: a.plan.ground_rules.clone(),
        notes: a.plan.notes.clone(),
        courses,
        phases,
        orphans: orphans(conn, &a.id, &a.plan)?,
        next_up: next_up(&a, &pr, cur),
        streak: streak(&dates, today),
        done_today: done_today(conn, &a.id, today),
        behind_count,
        reviews: crate::review::due(conn, &a.id, today)?
            .into_iter()
            .filter(|r| a.plan.chapter(&r.course_id, &r.chapter_id).is_some())
            .collect(),
    }))
}

// ---------------------------------------------------------------- progress

fn active_id(conn: &Connection) -> Result<String> {
    db::active_plan_row(conn)
        .map(|r| r.0)
        .ok_or_else(|| "No active plan".to_string())
}

pub fn set_chapter_complete(
    conn: &Connection,
    course: &str,
    chapter: &str,
    done: bool,
) -> Result<Option<String>> {
    let pid = active_id(conn)?;
    let at = done.then(now_iso);
    conn.execute(
        "INSERT INTO chapter_progress(plan_id,course_id,chapter_id,completed_at) VALUES(?1,?2,?3,?4)
         ON CONFLICT(plan_id,course_id,chapter_id) DO UPDATE SET completed_at=excluded.completed_at",
        params![pid, course, chapter, at],
    )
    .map_err(err)?;
    if done {
        crate::review::queue(conn, &pid, course, chapter, today())?;
    } else {
        crate::review::forget(conn, &pid, course, chapter)?;
    }
    Ok(at)
}

pub fn save_chapter_notes(
    conn: &Connection,
    course: &str,
    chapter: &str,
    md: &str,
) -> Result<String> {
    let pid = active_id(conn)?;
    let now = now_iso();
    conn.execute(
        "INSERT INTO chapter_progress(plan_id,course_id,chapter_id,notes_md,notes_updated_at) VALUES(?1,?2,?3,?4,?5)
         ON CONFLICT(plan_id,course_id,chapter_id) DO UPDATE SET notes_md=excluded.notes_md, notes_updated_at=excluded.notes_updated_at",
        params![pid, course, chapter, md, now],
    )
    .map_err(err)?;
    Ok(now)
}

pub fn set_task_complete(conn: &Connection, task: &str, done: bool) -> Result<Option<String>> {
    let pid = active_id(conn)?;
    let at = done.then(now_iso);
    conn.execute(
        "INSERT INTO task_progress(plan_id,task_id,completed_at) VALUES(?1,?2,?3)
         ON CONFLICT(plan_id,task_id) DO UPDATE SET completed_at=excluded.completed_at",
        params![pid, task, at],
    )
    .map_err(err)?;
    Ok(at)
}

// ---------------------------------------------------------------- buddy reactions

/// Streak lengths worth a big celebration.
const STREAK_MILESTONES: &[u32] = &[7, 14, 30, 50, 100, 200, 365];

/// The active plan's current streak (0 without a plan).
pub fn current_streak(conn: &Connection) -> u32 {
    active_id(conn)
        .and_then(|id| activity_dates(conn, &id))
        .map(|d| streak(&d, today()))
        .unwrap_or(0)
}

/// Every chapter of this course is done.
pub fn course_complete(conn: &Connection, course: &str) -> bool {
    let Some(a) = load_active(conn) else {
        return false;
    };
    let Some(c) = a.plan.course(course) else {
        return false;
    };
    let done: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM chapter_progress WHERE plan_id=?1 AND course_id=?2 AND completed_at IS NOT NULL",
            params![a.id, course],
            |r| r.get(0),
        )
        .unwrap_or(0);
    !c.chapters.is_empty() && done as usize >= c.chapters.len()
}

/// What just happened, to pick the buddy's reaction.
#[derive(Default, Clone, Copy)]
pub struct Win {
    pub streak_before: u32,
    pub streak_after: u32,
    pub course_finished: bool,
    /// This week's last open item was just done.
    pub week_finished: bool,
}

/// How the buddy reacts to finishing something: laugh for a finished course
/// or a streak milestone, clap for finishing the week, else `small`
/// ("giggle" for one item, "thumbsup" for a finished session).
pub fn reaction(w: Win, small: &'static str) -> &'static str {
    let milestone = w.streak_after > w.streak_before && STREAK_MILESTONES.contains(&w.streak_after);
    if w.course_finished || milestone {
        "laugh"
    } else if w.week_finished {
        "clap"
    } else {
        small
    }
}

pub fn save_task_note(conn: &Connection, task: &str, note: &str) -> Result<()> {
    let pid = active_id(conn)?;
    conn.execute(
        "INSERT INTO task_progress(plan_id,task_id,note) VALUES(?1,?2,?3)
         ON CONFLICT(plan_id,task_id) DO UPDATE SET note=excluded.note",
        params![pid, task, note],
    )
    .map_err(err)?;
    Ok(())
}

pub fn set_certificate(
    conn: &Connection,
    course: &str,
    earned_at: Option<String>,
    url: String,
) -> Result<()> {
    let pid = active_id(conn)?;
    match earned_at {
        Some(at) => conn.execute(
            "INSERT INTO certificates(plan_id,course_id,earned_at,url) VALUES(?1,?2,?3,?4)
             ON CONFLICT(plan_id,course_id) DO UPDATE SET earned_at=excluded.earned_at, url=excluded.url",
            params![pid, course, at, url],
        ),
        None => conn.execute("DELETE FROM certificates WHERE plan_id=?1 AND course_id=?2", params![pid, course]),
    }
    .map_err(err)?;
    Ok(())
}

// ---------------------------------------------------------------- journal

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Completion {
    pub kind: String,
    pub at: String,
    pub title: String,
    pub course_id: Option<String>,
    pub course_title: Option<String>,
    pub chapter_id: Option<String>,
    pub phase_id: Option<String>,
    pub week: Option<u32>,
    pub has_notes: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogDay {
    pub date: String,
    pub body_md: String,
    pub updated_at: Option<String>,
    pub completions: Vec<Completion>,
    pub sessions: Vec<SessionView>,
}

fn all_completions(conn: &Connection, a: &Active) -> Result<Vec<Completion>> {
    let mut week_of: HashMap<(&str, &str), (u32, &str)> = HashMap::new();
    for (p, w) in a.plan.weeks() {
        for r in &w.chapters {
            week_of
                .entry((r.course_id.as_str(), r.chapter_id.as_str()))
                .or_insert((w.week, p.id.as_str()));
        }
    }
    let mut out = vec![];
    let mut st = conn
        .prepare("SELECT course_id,chapter_id,completed_at,notes_md FROM chapter_progress WHERE plan_id=?1 AND completed_at IS NOT NULL")
        .map_err(err)?;
    let rows = st
        .query_map([&a.id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
            ))
        })
        .map_err(err)?;
    for r in rows {
        let (c, ch, at, notes) = r.map_err(err)?;
        let found = a.plan.chapter(&c, &ch);
        let wk = week_of.get(&(c.as_str(), ch.as_str()));
        out.push(Completion {
            kind: "chapter".into(),
            at,
            title: found
                .map(|x| x.1.title.clone())
                .unwrap_or_else(|| format!("{ch} (orphaned)")),
            course_title: found.map(|x| x.0.title.clone()),
            course_id: Some(c.clone()),
            chapter_id: Some(ch.clone()),
            phase_id: wk.map(|x| x.1.to_string()),
            week: wk.map(|x| x.0),
            has_notes: !notes.trim().is_empty(),
        });
    }
    let mut st = conn
        .prepare("SELECT task_id,completed_at FROM task_progress WHERE plan_id=?1 AND completed_at IS NOT NULL")
        .map_err(err)?;
    let rows = st
        .query_map([&a.id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })
        .map_err(err)?;
    for r in rows {
        let (t, at) = r.map_err(err)?;
        let found = a.plan.task(&t);
        out.push(Completion {
            kind: "task".into(),
            at,
            title: found
                .map(|x| x.2.text.clone())
                .unwrap_or_else(|| format!("{t} (orphaned)")),
            course_id: None,
            course_title: None,
            chapter_id: None,
            phase_id: found.map(|x| x.0.id.clone()),
            week: found.map(|x| x.1.week),
            has_notes: false,
        });
    }
    out.sort_by(|a, b| a.at.cmp(&b.at));
    Ok(out)
}

pub fn get_log(conn: &Connection, date: &str) -> Result<LogDay> {
    let a = load_active(conn).ok_or("No active plan")?;
    let row: Option<(String, String)> = conn
        .query_row(
            "SELECT body_md,updated_at FROM daily_logs WHERE plan_id=?1 AND date=?2",
            params![a.id, date],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(err)?;
    let completions = all_completions(conn, &a)?
        .into_iter()
        .filter(|c| c.at.get(..10) == Some(date))
        .collect();
    let sessions = sessions_for(conn, &a.id)?
        .into_iter()
        .filter(|x| x.started_at.get(..10) == Some(date))
        .collect();
    Ok(LogDay {
        date: date.to_string(),
        body_md: row.as_ref().map(|r| r.0.clone()).unwrap_or_default(),
        updated_at: row.map(|r| r.1),
        completions,
        sessions,
    })
}

pub fn save_log(conn: &Connection, date: &str, body: &str) -> Result<String> {
    let pid = active_id(conn)?;
    parse_date(date).ok_or("Invalid date")?;
    let now = now_iso();
    if body.trim().is_empty() {
        conn.execute(
            "DELETE FROM daily_logs WHERE plan_id=?1 AND date=?2",
            params![pid, date],
        )
        .map_err(err)?;
    } else {
        conn.execute(
            "INSERT INTO daily_logs(plan_id,date,body_md,updated_at) VALUES(?1,?2,?3,?4)
             ON CONFLICT(plan_id,date) DO UPDATE SET body_md=excluded.body_md, updated_at=excluded.updated_at",
            params![pid, date, body, now],
        )
        .map_err(err)?;
    }
    Ok(now)
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct JournalFilter {
    pub course_id: Option<String>,
    pub phase_id: Option<String>,
    pub query: Option<String>,
}

pub fn journal(conn: &Connection, f: &JournalFilter) -> Result<Vec<LogDay>> {
    let Some(a) = load_active(conn) else {
        return Ok(vec![]);
    };
    let q = f
        .query
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_lowercase);
    let mut days: BTreeMap<String, LogDay> = BTreeMap::new();
    let filtering = f.course_id.is_some() || f.phase_id.is_some();
    for c in all_completions(conn, &a)? {
        if f.course_id
            .as_ref()
            .is_some_and(|x| c.course_id.as_ref() != Some(x))
        {
            continue;
        }
        if f.phase_id
            .as_ref()
            .is_some_and(|x| c.phase_id.as_ref() != Some(x))
        {
            continue;
        }
        let d = c.at[..10].to_string();
        days.entry(d.clone())
            .or_insert_with(|| LogDay {
                date: d,
                body_md: String::new(),
                updated_at: None,
                completions: vec![],
                sessions: vec![],
            })
            .completions
            .push(c);
    }
    let mut st = conn
        .prepare("SELECT date,body_md,updated_at FROM daily_logs WHERE plan_id=?1")
        .map_err(err)?;
    let rows = st
        .query_map([&a.id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
            ))
        })
        .map_err(err)?;
    for r in rows {
        let (d, body, up) = r.map_err(err)?;
        // With a course/phase filter, show logs only on days that have matching completions.
        if filtering && !days.contains_key(&d) {
            continue;
        }
        let e = days.entry(d.clone()).or_insert_with(|| LogDay {
            date: d,
            body_md: String::new(),
            updated_at: None,
            completions: vec![],
            sessions: vec![],
        });
        e.body_md = body;
        e.updated_at = Some(up);
    }
    if !filtering {
        for sv in sessions_for(conn, &a.id)? {
            let d = sv.started_at[..10].to_string();
            days.entry(d.clone())
                .or_insert_with(|| LogDay {
                    date: d,
                    body_md: String::new(),
                    updated_at: None,
                    completions: vec![],
                    sessions: vec![],
                })
                .sessions
                .push(sv);
        }
    }
    let mut out: Vec<LogDay> = days.into_values().rev().collect();
    if let Some(q) = q {
        out.retain(|d| {
            d.body_md.to_lowercase().contains(&q)
                || d.completions
                    .iter()
                    .any(|c| c.title.to_lowercase().contains(&q))
        });
    }
    Ok(out)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub kind: String,
    pub title: String,
    pub subtitle: String,
    pub snippet: String,
    pub date: Option<String>,
    pub course_id: Option<String>,
    pub chapter_id: Option<String>,
}

fn snippet(text: &str, q: &str) -> String {
    let lower = text.to_lowercase();
    let pos = lower.find(&q.to_lowercase()).unwrap_or(0);
    let chars: Vec<char> = text.chars().collect();
    let char_pos = text[..pos.min(text.len())].chars().count();
    let s = char_pos.saturating_sub(40);
    let e = (char_pos + q.chars().count() + 80).min(chars.len());
    let mut out: String = chars[s..e].iter().collect::<String>().replace('\n', " ");
    if s > 0 {
        out = format!("…{out}");
    }
    if e < chars.len() {
        out.push('…');
    }
    out
}

pub fn search(conn: &Connection, q: &str) -> Result<Vec<SearchHit>> {
    let q = q.trim();
    let Some(a) = load_active(conn) else {
        return Ok(vec![]);
    };
    if q.is_empty() {
        return Ok(vec![]);
    }
    let ql = q.to_lowercase();
    let mut hits = vec![];
    // Chapter titles (navigation)
    for c in &a.plan.courses {
        for ch in &c.chapters {
            if ch.title.to_lowercase().contains(&ql) || c.title.to_lowercase().contains(&ql) {
                hits.push(SearchHit {
                    kind: "chapter".into(),
                    title: ch.title.clone(),
                    subtitle: c.title.clone(),
                    snippet: String::new(),
                    date: None,
                    course_id: Some(c.id.clone()),
                    chapter_id: Some(ch.id.clone()),
                });
            }
        }
    }
    let like = format!(
        "%{}%",
        q.replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_")
    );
    let mut st = conn
        .prepare("SELECT course_id,chapter_id,notes_md,notes_updated_at FROM chapter_progress WHERE plan_id=?1 AND notes_md LIKE ?2 ESCAPE '\\'")
        .map_err(err)?;
    let rows = st
        .query_map(params![a.id, like], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, Option<String>>(3)?,
            ))
        })
        .map_err(err)?;
    for r in rows {
        let (c, ch, md, up) = r.map_err(err)?;
        let found = a.plan.chapter(&c, &ch);
        hits.push(SearchHit {
            kind: "note".into(),
            title: found.map(|x| x.1.title.clone()).unwrap_or(ch.clone()),
            subtitle: found.map(|x| x.0.title.clone()).unwrap_or(c.clone()),
            snippet: snippet(&md, q),
            date: up.and_then(|u| u.get(..10).map(String::from)),
            course_id: Some(c),
            chapter_id: Some(ch),
        });
    }
    let mut st = conn
        .prepare("SELECT date,body_md FROM daily_logs WHERE plan_id=?1 AND body_md LIKE ?2 ESCAPE '\\' ORDER BY date DESC")
        .map_err(err)?;
    let rows = st
        .query_map(params![a.id, like], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })
        .map_err(err)?;
    for r in rows {
        let (d, body) = r.map_err(err)?;
        hits.push(SearchHit {
            kind: "log".into(),
            title: format!("Log · {d}"),
            subtitle: "Daily log".into(),
            snippet: snippet(&body, q),
            date: Some(d),
            course_id: None,
            chapter_id: None,
        });
    }
    Ok(hits)
}

// ---------------------------------------------------------------- study sessions

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SessionView {
    pub id: i64,
    pub started_at: String,
    pub ended_at: Option<String>,
    pub minutes: Option<i64>,
    /// Titles of what was marked done when the session finished.
    pub items: Vec<String>,
}

fn minutes_between(a: &str, b: &str) -> Option<i64> {
    let a = chrono::DateTime::parse_from_rfc3339(a).ok()?;
    let b = chrono::DateTime::parse_from_rfc3339(b).ok()?;
    Some((b - a).num_minutes().max(0))
}

fn sessions_for(conn: &Connection, plan_id: &str) -> Result<Vec<SessionView>> {
    let mut st = conn
        .prepare("SELECT id,started_at,ended_at,items_json FROM sessions WHERE plan_id=?1 ORDER BY started_at")
        .map_err(err)?;
    let rows = st
        .query_map([plan_id], |r| {
            let started: String = r.get(1)?;
            let ended: Option<String> = r.get(2)?;
            let items: String = r.get(3)?;
            Ok(SessionView {
                id: r.get(0)?,
                minutes: ended.as_deref().and_then(|e| minutes_between(&started, e)),
                started_at: started,
                ended_at: ended,
                items: serde_json::from_str(&items).unwrap_or_default(),
            })
        })
        .map_err(err)?;
    rows.collect::<std::result::Result<_, _>>().map_err(err)
}

pub fn active_session(conn: &Connection) -> Option<SessionView> {
    let a = db::active_plan_row(conn)?;
    sessions_for(conn, &a.0)
        .ok()?
        .into_iter()
        .rev()
        .find(|s| s.ended_at.is_none())
}

pub fn start_session(conn: &Connection) -> Result<SessionView> {
    if let Some(s) = active_session(conn) {
        return Ok(s);
    }
    let pid = active_id(conn)?;
    conn.execute(
        "INSERT INTO sessions(plan_id,started_at) VALUES(?1,?2)",
        params![pid, now_iso()],
    )
    .map_err(err)?;
    active_session(conn).ok_or_else(|| "Could not start session".into())
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ItemRef {
    pub kind: String,
    pub course_id: Option<String>,
    pub chapter_id: Option<String>,
    pub task_id: Option<String>,
}

/// End the running session, marking the selected chapters/tasks done.
pub fn finish_session(conn: &Connection, items: &[ItemRef]) -> Result<SessionView> {
    let a = load_active(conn).ok_or("No active plan")?;
    let s = active_session(conn).ok_or("No session is running")?;
    let now = now_iso();
    let mut titles = vec![];
    for it in items {
        match (it.kind.as_str(), &it.course_id, &it.chapter_id, &it.task_id) {
            ("chapter", Some(c), Some(ch), _) => {
                conn.execute(
                    "INSERT INTO chapter_progress(plan_id,course_id,chapter_id,completed_at) VALUES(?1,?2,?3,?4)
                     ON CONFLICT(plan_id,course_id,chapter_id) DO UPDATE SET completed_at=COALESCE(chapter_progress.completed_at, excluded.completed_at)",
                    params![a.id, c, ch, now],
                )
                .map_err(err)?;
                crate::review::queue(conn, &a.id, c, ch, today())?;
                if let Some((course, chap)) = a.plan.chapter(c, ch) {
                    titles.push(format!("{} · {}", course.title, chap.title));
                }
            }
            ("task", _, _, Some(t)) => {
                conn.execute(
                    "INSERT INTO task_progress(plan_id,task_id,completed_at) VALUES(?1,?2,?3)
                     ON CONFLICT(plan_id,task_id) DO UPDATE SET completed_at=COALESCE(task_progress.completed_at, excluded.completed_at)",
                    params![a.id, t, now],
                )
                .map_err(err)?;
                if let Some((_, _, task)) = a.plan.task(t) {
                    titles.push(task.text.clone());
                }
            }
            _ => return Err(format!("Bad item: {it:?}")),
        }
    }
    conn.execute(
        "UPDATE sessions SET ended_at=?2, items_json=?3 WHERE id=?1",
        params![s.id, now, serde_json::to_string(&titles).map_err(err)?],
    )
    .map_err(err)?;
    sessions_for(conn, &a.id)?
        .into_iter()
        .find(|x| x.id == s.id)
        .ok_or_else(|| "session vanished".into())
}

pub fn cancel_session(conn: &Connection) -> Result<()> {
    if let Some(s) = active_session(conn) {
        conn.execute("DELETE FROM sessions WHERE id=?1", [s.id])
            .map_err(err)?;
    }
    Ok(())
}

/// Correct how long a finished session took: keeps the start time and moves
/// the end time to start + `minutes` (same UTC offset as the start).
pub fn set_session_minutes(conn: &Connection, id: i64, minutes: i64) -> Result<SessionView> {
    if !(1..=24 * 60).contains(&minutes) {
        return Err("Duration must be between 1 minute and 24 hours".into());
    }
    let (started, ended, plan_id): (String, Option<String>, String) = conn
        .query_row(
            "SELECT started_at, ended_at, plan_id FROM sessions WHERE id=?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()
        .map_err(err)?
        .ok_or("Session not found")?;
    if ended.is_none() {
        return Err("This session is still running".into());
    }
    let start = chrono::DateTime::parse_from_rfc3339(&started).map_err(err)?;
    let end = (start + Duration::minutes(minutes)).to_rfc3339_opts(SecondsFormat::Secs, false);
    conn.execute(
        "UPDATE sessions SET ended_at=?2 WHERE id=?1",
        params![id, end],
    )
    .map_err(err)?;
    sessions_for(conn, &plan_id)?
        .into_iter()
        .find(|s| s.id == id)
        .ok_or_else(|| "Session not found".into())
}

pub fn active_plan_json(conn: &Connection) -> Result<Option<String>> {
    Ok(db::active_plan_row(conn).map(|r| r.1))
}

// ---------------------------------------------------------------- backup + report

const BACKUP_TABLES: &[&str] = &[
    "plans",
    "chapter_progress",
    "task_progress",
    "certificates",
    "daily_logs",
    "settings",
    "profile",
    "sessions",
    "reviews",
    "review_log",
    "exams",
];

pub fn export_backup(conn: &Connection) -> Result<Value> {
    let mut tables = Map::new();
    for t in BACKUP_TABLES {
        let mut st = conn.prepare(&format!("SELECT * FROM {t}")).map_err(err)?;
        let cols: Vec<String> = st.column_names().iter().map(|s| s.to_string()).collect();
        let rows = st
            .query_map([], |r| {
                let mut m = Map::new();
                for (i, c) in cols.iter().enumerate() {
                    let v: rusqlite::types::Value = r.get(i)?;
                    m.insert(
                        c.clone(),
                        match v {
                            rusqlite::types::Value::Null => Value::Null,
                            rusqlite::types::Value::Integer(n) => Value::from(n),
                            rusqlite::types::Value::Real(f) => Value::from(f),
                            rusqlite::types::Value::Text(s) => Value::from(s),
                            rusqlite::types::Value::Blob(_) => Value::Null,
                        },
                    );
                }
                Ok(Value::Object(m))
            })
            .map_err(err)?;
        let rows: Vec<Value> = rows.collect::<std::result::Result<_, _>>().map_err(err)?;
        tables.insert(t.to_string(), Value::Array(rows));
    }
    Ok(serde_json::json!({
        "app": "studybell",
        "backupVersion": 1,
        "exportedAt": now_iso(),
        "tables": tables,
    }))
}

pub fn restore_backup(conn: &mut Connection, text: &str) -> Result<()> {
    let v: Value =
        serde_json::from_str(text).map_err(|e| format!("Not a valid backup file: {e}"))?;
    if v["app"] != "studybell" && v["app"] != "learning-tracker" {
        return Err("This file is not a Studybell backup".into());
    }
    let tables = v["tables"].as_object().ok_or("Backup has no tables")?;
    let tx = conn.transaction().map_err(err)?;
    for t in BACKUP_TABLES {
        tx.execute(&format!("DELETE FROM {t}"), []).map_err(err)?;
        let Some(rows) = tables.get(*t).and_then(|x| x.as_array()) else {
            continue;
        };
        for row in rows {
            let obj = row.as_object().ok_or("Bad row in backup")?;
            let cols: Vec<&String> = obj.keys().collect();
            let sql = format!(
                "INSERT INTO {t}({}) VALUES({})",
                cols.iter()
                    .map(|c| format!("\"{}\"", c.replace('"', "")))
                    .collect::<Vec<_>>()
                    .join(","),
                (1..=cols.len())
                    .map(|i| format!("?{i}"))
                    .collect::<Vec<_>>()
                    .join(",")
            );
            let vals: Vec<rusqlite::types::Value> = cols
                .iter()
                .map(|c| match &obj[*c] {
                    Value::Null => rusqlite::types::Value::Null,
                    Value::Bool(b) => rusqlite::types::Value::Integer(*b as i64),
                    Value::Number(n) => n
                        .as_i64()
                        .map(rusqlite::types::Value::Integer)
                        .unwrap_or_else(|| rusqlite::types::Value::Real(n.as_f64().unwrap_or(0.0))),
                    Value::String(s) => rusqlite::types::Value::Text(s.clone()),
                    other => rusqlite::types::Value::Text(other.to_string()),
                })
                .collect();
            tx.execute(&sql, rusqlite::params_from_iter(vals))
                .map_err(|e| format!("Restoring {t}: {e}"))?;
        }
    }
    tx.commit().map_err(err)
}

fn fmt_minutes(m: u32) -> String {
    match (m / 60, m % 60) {
        (0, m) => format!("{m}m"),
        (h, 0) => format!("{h}h"),
        (h, m) => format!("{h}h{m:02}m"),
    }
}

pub fn duration_label(m: Option<u32>) -> String {
    m.map(fmt_minutes).unwrap_or_default()
}

pub fn progress_report(conn: &Connection) -> Result<String> {
    let v = plan_view(conn, today())?.ok_or("No active plan")?;
    let chap: HashMap<(&str, &str), (&CourseView, &ChapterView)> = v
        .courses
        .iter()
        .flat_map(|c| {
            c.chapters
                .iter()
                .map(move |ch| ((c.id.as_str(), ch.id.as_str()), (c, ch)))
        })
        .collect();
    let total: usize = v.courses.iter().map(|c| c.chapters.len()).sum::<usize>()
        + v.phases
            .iter()
            .flat_map(|p| &p.weeks)
            .map(|w| w.tasks.len())
            .sum::<usize>();
    let done: usize = v
        .courses
        .iter()
        .flat_map(|c| &c.chapters)
        .filter(|c| c.completed_at.is_some())
        .count()
        + v.phases
            .iter()
            .flat_map(|p| &p.weeks)
            .flat_map(|w| &w.tasks)
            .filter(|t| t.completed_at.is_some())
            .count();
    let d = |s: &Option<String>| {
        s.as_deref()
            .and_then(|x| x.get(..10))
            .unwrap_or("")
            .to_string()
    };

    let mut md = format!("# {}\n\n", v.title);
    if let Some(s) = &v.subtitle {
        md += &format!("_{s}_\n\n");
    }
    md += &format!(
        "Started {} · {} weeks · {done}/{total} items done ({}%) · report generated {}\n\n",
        v.start_date,
        v.total_weeks,
        (done * 100).checked_div(total).unwrap_or(0),
        v.today
    );
    let earned: Vec<_> = v
        .courses
        .iter()
        .filter_map(|c| c.earned.as_ref().map(|e| (c, e)))
        .collect();
    if !earned.is_empty() {
        md += "## Certificates earned\n\n";
        for (c, e) in earned {
            md += &format!("- **{}** — {}", c.title, e.earned_at);
            if !e.url.is_empty() {
                md += &format!(" · [verify]({})", e.url);
            }
            md += "\n";
        }
        md += "\n";
    }
    for p in &v.phases {
        md += &format!(
            "## {}{}\n\n",
            p.title,
            if p.optional { " (optional)" } else { "" }
        );
        if let Some(desc) = &p.description {
            md += &format!("{desc}\n\n");
        }
        for w in &p.weeks {
            md += &format!(
                "### Week {} · {} → {}\n\n{}\n\n",
                w.week, w.start_date, w.end_date, w.focus
            );
            for r in &w.chapters {
                if let Some((c, ch)) = chap.get(&(r.course_id.as_str(), r.chapter_id.as_str())) {
                    let mark = if ch.completed_at.is_some() { "x" } else { " " };
                    md += &format!("- [{mark}] {} — {}", c.title, ch.title);
                    if ch.completed_at.is_some() {
                        md += &format!(" _(done {})_", d(&ch.completed_at));
                    }
                    md += "\n";
                    if !ch.notes_md.trim().is_empty() {
                        for line in ch.notes_md.trim().lines() {
                            md += &format!("  > {line}\n");
                        }
                    }
                }
            }
            for t in &w.tasks {
                let mark = if t.completed_at.is_some() { "x" } else { " " };
                md += &format!("- [{mark}] {}", t.text);
                if t.completed_at.is_some() {
                    md += &format!(" _(done {})_", d(&t.completed_at));
                }
                if !t.note.trim().is_empty() {
                    md += &format!(" — {}", t.note.trim());
                }
                md += "\n";
            }
            md += "\n";
        }
    }
    Ok(md)
}

pub fn llm_prompt() -> String {
    format!(
        r#"Create a learning plan as JSON that strictly follows the JSON Schema below.
Rules:
- One plan with phases → weeks → chapters and tasks. Week numbers start at 1 and are
  contiguous across all phases.
- Every course lists its chapters (videos/modules/lessons/assignments) with unique ids
  (lowercase, digits, dashes). Chapter ids and task ids must be unique across the whole plan.
- Each week references chapters by courseId + chapterId, has a one-line "focus",
  and 2–4 concrete tasks.
- Include groundRules and notes (cost, hardware, tips) if relevant.
- Use real, official course URLs only; omit a URL if unsure.
- Output only the JSON, no commentary.

My goal: <describe what you want to learn>
Hours per week: <n>   Start date: <YYYY-MM-DD>
Courses/resources I want to use (optional): <list>

JSON Schema:
{}
"#,
        plan::SCHEMA_JSON.trim()
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    const REAL: &str = include_str!("../../examples/llm-learning-plan.json");

    #[test]
    fn import_reimport_keeps_progress_and_flags_orphans() {
        let mut conn = db::open_memory();
        let r = import_plan(&mut conn, plan::SAMPLE_JSON).unwrap();
        assert!(r.ok && !r.updated);
        set_chapter_complete(&conn, "numpy-basics", "np-1", true).unwrap();
        save_chapter_notes(&conn, "numpy-basics", "np-3", "broadcast rules").unwrap();

        // Re-import with np-3 removed from the course and from week 2.
        let mut v: Value = serde_json::from_str(plan::SAMPLE_JSON).unwrap();
        v["courses"][0]["chapters"].as_array_mut().unwrap().pop();
        v["phases"][0]["weeks"][1]["chapters"] = Value::Array(vec![]);
        let r = import_plan(&mut conn, &v.to_string()).unwrap();
        assert!(r.ok && r.updated, "{:?}", r.errors);
        assert_eq!(r.orphaned, 1);

        let view = plan_view(&conn, NaiveDate::from_ymd_opt(2026, 12, 8).unwrap())
            .unwrap()
            .unwrap();
        assert!(view.courses[0].chapters[0].completed_at.is_some());
        assert_eq!(view.orphans.len(), 1);
        assert_eq!(view.current_week, 1);
        assert_eq!(view.next_up.unwrap().chapter_id, "np-2");
    }

    #[test]
    fn failed_import_writes_nothing() {
        let mut conn = db::open_memory();
        let r = import_plan(
            &mut conn,
            include_str!("../../examples/broken/bad-chapter-ref.json"),
        )
        .unwrap();
        assert!(!r.ok);
        assert!(list_plans(&conn).unwrap().is_empty());
    }

    #[test]
    fn real_plan_view_and_report() {
        let mut conn = db::open_memory();
        assert!(import_plan(&mut conn, REAL).unwrap().ok);
        let v = plan_view(&conn, NaiveDate::from_ymd_opt(2027, 3, 1).unwrap())
            .unwrap()
            .unwrap();
        assert_eq!(v.total_weeks, 47);
        assert_eq!(v.current_week, 14);
        assert!(v.next_up.is_some());
        assert!(progress_report(&conn).unwrap().contains("### Week 47"));
    }

    #[test]
    fn override_start_and_week_math() {
        let mut conn = db::open_memory();
        import_plan(&mut conn, plan::SAMPLE_JSON).unwrap();
        set_start_override(&conn, "sample-plan", Some("2026-12-14".into())).unwrap();
        let v = plan_view(&conn, NaiveDate::from_ymd_opt(2026, 12, 10).unwrap())
            .unwrap()
            .unwrap();
        assert_eq!(v.start_date, "2026-12-14");
        assert_eq!(v.current_week, 0); // before start
        assert_eq!(v.phases[0].weeks[1].start_date, "2026-12-21");
        // re-import keeps the override
        import_plan(&mut conn, plan::SAMPLE_JSON).unwrap();
        assert_eq!(
            list_plans(&conn).unwrap()[0].start_date_override.as_deref(),
            Some("2026-12-14")
        );
        assert_eq!(
            current_week(
                NaiveDate::from_ymd_opt(2026, 12, 14).unwrap(),
                NaiveDate::from_ymd_opt(2026, 12, 13).unwrap()
            ),
            0
        );
        assert_eq!(
            current_week(
                NaiveDate::from_ymd_opt(2026, 12, 14).unwrap(),
                NaiveDate::from_ymd_opt(2026, 12, 20).unwrap()
            ),
            1
        );
        assert_eq!(
            current_week(
                NaiveDate::from_ymd_opt(2026, 12, 14).unwrap(),
                NaiveDate::from_ymd_opt(2026, 12, 21).unwrap()
            ),
            2
        );
    }

    #[test]
    fn buddy_reacts_bigger_to_big_wins() {
        let w = |b, a| Win {
            streak_before: b,
            streak_after: a,
            ..Default::default()
        };
        assert_eq!(reaction(w(3, 3), "giggle"), "giggle");
        assert_eq!(reaction(w(3, 3), "thumbsup"), "thumbsup");
        assert_eq!(reaction(w(6, 7), "giggle"), "laugh", "7-day streak reached");
        assert_eq!(
            reaction(w(7, 7), "giggle"),
            "giggle",
            "milestone already reached today"
        );
        assert_eq!(reaction(w(8, 9), "giggle"), "giggle");
        let course = Win {
            course_finished: true,
            week_finished: true,
            ..w(2, 2)
        };
        assert_eq!(
            reaction(course, "giggle"),
            "laugh",
            "finished a course beats the week"
        );
        let week = Win {
            week_finished: true,
            ..w(2, 2)
        };
        assert_eq!(reaction(week, "thumbsup"), "clap", "finished the week");
    }

    #[test]
    fn week_complete_needs_every_item() {
        let mut conn = db::open_memory();
        import_plan(&mut conn, plan::SAMPLE_JSON).unwrap(); // week 1 (from 2026-12-07): np-1, np-2 + 1 task
        let day = NaiveDate::from_ymd_opt(2026, 12, 9).unwrap();
        assert!(!week_complete(&conn, day));
        set_chapter_complete(&conn, "numpy-basics", "np-1", true).unwrap();
        set_chapter_complete(&conn, "numpy-basics", "np-2", true).unwrap();
        assert!(!week_complete(&conn, day));
        let task = load_active(&conn)
            .unwrap()
            .plan
            .weeks()
            .next()
            .unwrap()
            .1
            .tasks[0]
            .id
            .clone();
        set_task_complete(&conn, &task, true).unwrap();
        assert!(week_complete(&conn, day));
    }

    #[test]
    fn streak_counts_back_from_today_or_yesterday() {
        let t = NaiveDate::from_ymd_opt(2026, 12, 10).unwrap();
        let s: HashSet<_> = [
            t - Duration::days(1),
            t - Duration::days(2),
            t - Duration::days(4),
        ]
        .into();
        assert_eq!(streak(&s, t), 2);
        let mut s2 = s.clone();
        s2.insert(t);
        assert_eq!(streak(&s2, t), 3);
        assert_eq!(streak(&HashSet::new(), t), 0);
    }

    #[test]
    fn backup_roundtrip() {
        let mut conn = db::open_memory();
        import_plan(&mut conn, plan::SAMPLE_JSON).unwrap();
        set_task_complete(&conn, "w1-t1", true).unwrap();
        save_log(&conn, "2026-12-07", "first day").unwrap();
        let b = export_backup(&conn).unwrap();
        let mut other = db::open_memory();
        restore_backup(&mut other, &b.to_string()).unwrap();
        assert_eq!(get_log(&other, "2026-12-07").unwrap().body_md, "first day");
        assert_eq!(list_plans(&other).unwrap().len(), 1);
        let hits = search(&other, "FIRST").unwrap();
        assert!(hits.iter().any(|h| h.kind == "log"));
    }

    #[test]
    fn session_lifecycle_marks_items_and_shows_in_timeline() {
        let mut conn = db::open_memory();
        import_plan(&mut conn, plan::SAMPLE_JSON).unwrap();
        assert!(active_session(&conn).is_none());
        let s = start_session(&conn).unwrap();
        assert_eq!(
            start_session(&conn).unwrap().id,
            s.id,
            "start is idempotent"
        );
        let items = vec![
            ItemRef {
                kind: "chapter".into(),
                course_id: Some("numpy-basics".into()),
                chapter_id: Some("np-1".into()),
                task_id: None,
            },
            ItemRef {
                kind: "task".into(),
                course_id: None,
                chapter_id: None,
                task_id: Some("w1-t1".into()),
            },
        ];
        let done = finish_session(&conn, &items).unwrap();
        assert_eq!(done.items.len(), 2);
        assert!(done.ended_at.is_some() && active_session(&conn).is_none());
        let j = journal(&conn, &JournalFilter::default()).unwrap();
        assert_eq!(j[0].sessions.len(), 1);
        assert_eq!(j[0].completions.len(), 2);
        // cancel removes an unfinished one
        start_session(&conn).unwrap();
        cancel_session(&conn).unwrap();
        assert!(active_session(&conn).is_none());
    }

    #[test]
    fn session_duration_can_be_corrected() {
        let mut conn = db::open_memory();
        import_plan(&mut conn, plan::SAMPLE_JSON).unwrap();
        let s = start_session(&conn).unwrap();
        assert!(
            set_session_minutes(&conn, s.id, 30).is_err(),
            "running session"
        );
        let done = finish_session(&conn, &[]).unwrap();
        assert_eq!(done.minutes, Some(0));
        let fixed = set_session_minutes(&conn, s.id, 95).unwrap();
        assert_eq!(fixed.minutes, Some(95));
        assert_eq!(fixed.started_at, s.started_at, "start time is kept");
        assert!(set_session_minutes(&conn, s.id, 0).is_err());
        assert!(set_session_minutes(&conn, s.id, 24 * 60 + 1).is_err());
        assert!(set_session_minutes(&conn, 999, 10).is_err());
    }

    #[test]
    fn behind_counts_only_ended_weeks() {
        let mut conn = db::open_memory();
        import_plan(&mut conn, plan::SAMPLE_JSON).unwrap(); // starts 2026-12-07; week1 has 2 chapters + 1 task
        assert_eq!(
            behind_for_active(&conn, NaiveDate::from_ymd_opt(2026, 12, 13).unwrap()),
            0
        );
        assert_eq!(
            behind_for_active(&conn, NaiveDate::from_ymd_opt(2026, 12, 14).unwrap()),
            3
        );
        set_chapter_complete(&conn, "numpy-basics", "np-1", true).unwrap();
        assert_eq!(
            behind_for_active(&conn, NaiveDate::from_ymd_opt(2026, 12, 14).unwrap()),
            2
        );
    }

    #[test]
    fn delete_plan_removes_progress_and_reassigns_active() {
        let mut conn = db::open_memory();
        import_plan(&mut conn, REAL).unwrap();
        import_plan(&mut conn, plan::SAMPLE_JSON).unwrap();
        set_chapter_complete(&conn, "numpy-basics", "np-1", true).unwrap();
        delete_plan(&mut conn, "sample-plan").unwrap();
        let plans = list_plans(&conn).unwrap();
        assert_eq!(plans.len(), 1);
        assert!(plans[0].is_active);
        let n: i64 = conn
            .query_row("SELECT count(*) FROM chapter_progress", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 0);
    }
}

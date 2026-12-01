use rusqlite::{params, Connection, OptionalExtension};
use rusqlite_migration::{Migrations, M};
use serde::{de::DeserializeOwned, Serialize};
use std::path::Path;

pub type Result<T> = std::result::Result<T, String>;

pub fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

fn migrations() -> Migrations<'static> {
    Migrations::new(vec![
        M::up(
            r#"
        CREATE TABLE plans(
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            subtitle TEXT,
            json TEXT NOT NULL,
            start_date_override TEXT NULL,
            imported_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            is_active INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE chapter_progress(
            plan_id TEXT NOT NULL,
            course_id TEXT NOT NULL,
            chapter_id TEXT NOT NULL,
            completed_at TEXT NULL,
            notes_md TEXT NOT NULL DEFAULT '',
            notes_updated_at TEXT NULL,
            PRIMARY KEY(plan_id, course_id, chapter_id)
        );
        CREATE TABLE task_progress(
            plan_id TEXT NOT NULL,
            task_id TEXT NOT NULL,
            completed_at TEXT NULL,
            note TEXT NOT NULL DEFAULT '',
            PRIMARY KEY(plan_id, task_id)
        );
        CREATE TABLE certificates(
            plan_id TEXT NOT NULL,
            course_id TEXT NOT NULL,
            earned_at TEXT NOT NULL,
            url TEXT NOT NULL DEFAULT '',
            PRIMARY KEY(plan_id, course_id)
        );
        CREATE TABLE daily_logs(
            plan_id TEXT NOT NULL,
            date TEXT NOT NULL,
            body_md TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL,
            PRIMARY KEY(plan_id, date)
        );
        CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE reminder_state(key TEXT PRIMARY KEY, value TEXT NOT NULL);
        "#,
        ),
        M::up(
            r#"
        CREATE TABLE profile(
            id INTEGER PRIMARY KEY CHECK (id = 1),
            name TEXT NOT NULL,
            pin_hash TEXT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE sessions(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            plan_id TEXT NOT NULL,
            started_at TEXT NOT NULL,
            ended_at TEXT NULL,
            items_json TEXT NOT NULL DEFAULT '[]'
        );
        "#,
        ),
        M::up(
            r#"
        CREATE TABLE reviews(
            plan_id TEXT NOT NULL,
            course_id TEXT NOT NULL,
            chapter_id TEXT NOT NULL,
            step INTEGER NOT NULL DEFAULT 0,
            due TEXT NOT NULL,
            last_rating TEXT NULL,
            last_at TEXT NULL,
            PRIMARY KEY(plan_id, course_id, chapter_id)
        );
        CREATE TABLE review_log(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            plan_id TEXT NOT NULL,
            course_id TEXT NOT NULL,
            chapter_id TEXT NOT NULL,
            at TEXT NOT NULL,
            rating TEXT NOT NULL,
            answer_md TEXT NOT NULL DEFAULT ''
        );
        "#,
        ),
        M::up(
            r#"
        CREATE TABLE exams(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            kind TEXT NOT NULL DEFAULT 'exam',
            date TEXT NOT NULL,
            time TEXT NULL,
            course_id TEXT NULL,
            notes TEXT NOT NULL DEFAULT '',
            remind TEXT NOT NULL DEFAULT '[7,1,0]',
            result TEXT NOT NULL DEFAULT ''
        );
        "#,
        ),
    ])
}

pub fn open(path: &Path) -> Result<Connection> {
    let mut conn = Connection::open(path).map_err(err)?;
    conn.pragma_update(None, "journal_mode", "WAL")
        .map_err(err)?;
    conn.pragma_update(None, "foreign_keys", "ON")
        .map_err(err)?;
    migrations().to_latest(&mut conn).map_err(err)?;
    Ok(conn)
}

#[cfg(test)]
pub fn open_memory() -> Connection {
    let mut conn = Connection::open_in_memory().unwrap();
    migrations().to_latest(&mut conn).unwrap();
    conn
}

fn kv_get(conn: &Connection, table: &str, key: &str) -> Option<String> {
    conn.query_row(
        &format!("SELECT value FROM {table} WHERE key=?1"),
        [key],
        |r| r.get(0),
    )
    .optional()
    .ok()
    .flatten()
}

fn kv_set(conn: &Connection, table: &str, key: &str, value: Option<&str>) -> Result<()> {
    match value {
        Some(v) => conn.execute(
            &format!("INSERT INTO {table}(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value"),
            params![key, v],
        ),
        None => conn.execute(&format!("DELETE FROM {table} WHERE key=?1"), [key]),
    }
    .map(|_| ())
    .map_err(err)
}

pub fn setting_json<T: DeserializeOwned>(conn: &Connection, key: &str) -> Option<T> {
    kv_get(conn, "settings", key).and_then(|s| serde_json::from_str(&s).ok())
}

pub fn set_setting_json<T: Serialize>(conn: &Connection, key: &str, v: &T) -> Result<()> {
    kv_set(
        conn,
        "settings",
        key,
        Some(&serde_json::to_string(v).map_err(err)?),
    )
}

pub fn state_get(conn: &Connection, key: &str) -> Option<String> {
    kv_get(conn, "reminder_state", key)
}

pub fn state_set(conn: &Connection, key: &str, v: Option<&str>) -> Result<()> {
    kv_set(conn, "reminder_state", key, v)
}

pub fn active_plan_row(conn: &Connection) -> Option<(String, String, Option<String>)> {
    conn.query_row(
        "SELECT id, json, start_date_override FROM plans WHERE is_active=1 LIMIT 1",
        [],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )
    .optional()
    .ok()
    .flatten()
}

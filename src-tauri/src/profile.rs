//! Local profile with an optional 4–6 digit PIN. This is a privacy lock for the
//! app UI, not encryption: the database itself is a normal SQLite file.

use crate::db::{err, Result};
use crate::service::now_iso;
use argon2::password_hash::{
    rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString,
};
use argon2::Argon2;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub name: String,
    pub has_pin: bool,
    pub created_at: String,
}

pub fn valid_pin(pin: &str) -> bool {
    (4..=6).contains(&pin.len()) && pin.chars().all(|c| c.is_ascii_digit())
}

fn hash_pin(pin: &str) -> Result<String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(pin.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(err)
}

pub fn get(conn: &Connection) -> Option<Profile> {
    conn.query_row(
        "SELECT name, pin_hash, created_at FROM profile WHERE id=1",
        [],
        |r| {
            Ok(Profile {
                name: r.get(0)?,
                has_pin: r.get::<_, Option<String>>(1)?.is_some(),
                created_at: r.get(2)?,
            })
        },
    )
    .optional()
    .ok()
    .flatten()
}

pub fn has_pin(conn: &Connection) -> bool {
    get(conn).is_some_and(|p| p.has_pin)
}

/// Create or update the profile. `pin: None` leaves the existing PIN untouched.
pub fn save(conn: &Connection, name: &str, pin: Option<&str>) -> Result<Profile> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Please enter a name".into());
    }
    let hash = match pin {
        Some(p) if !valid_pin(p) => return Err("PIN must be 4 to 6 digits".into()),
        Some(p) => Some(hash_pin(p)?),
        None => None,
    };
    conn.execute(
        "INSERT INTO profile(id,name,pin_hash,created_at) VALUES(1,?1,?2,?3)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, pin_hash=COALESCE(excluded.pin_hash, profile.pin_hash)",
        params![name, hash, now_iso()],
    )
    .map_err(err)?;
    Ok(get(conn).unwrap())
}

pub fn remove_pin(conn: &Connection) -> Result<()> {
    conn.execute("UPDATE profile SET pin_hash=NULL WHERE id=1", [])
        .map_err(err)?;
    Ok(())
}

pub fn verify(conn: &Connection, pin: &str) -> bool {
    let hash: Option<String> = conn
        .query_row("SELECT pin_hash FROM profile WHERE id=1", [], |r| r.get(0))
        .optional()
        .ok()
        .flatten()
        .flatten();
    let Some(hash) = hash else { return true };
    PasswordHash::new(&hash).is_ok_and(|h| {
        Argon2::default()
            .verify_password(pin.as_bytes(), &h)
            .is_ok()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pin_rules() {
        assert!(valid_pin("1234") && valid_pin("123456"));
        assert!(!valid_pin("123") && !valid_pin("1234567") && !valid_pin("12a4"));
    }

    #[test]
    fn profile_and_pin_flow() {
        let conn = crate::db::open_memory();
        assert!(get(&conn).is_none());
        assert!(save(&conn, "Rak", Some("12")).is_err());
        let p = save(&conn, "Rak", Some("4821")).unwrap();
        assert!(p.has_pin);
        assert!(verify(&conn, "4821"));
        assert!(!verify(&conn, "0000"));
        // renaming keeps the PIN
        save(&conn, "Rakesh", None).unwrap();
        assert!(verify(&conn, "4821") && !verify(&conn, "1111"));
        assert_eq!(get(&conn).unwrap().name, "Rakesh");
        remove_pin(&conn).unwrap();
        assert!(!has_pin(&conn) && verify(&conn, ""));
    }
}

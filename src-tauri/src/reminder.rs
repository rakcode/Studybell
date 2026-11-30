//! Reminder decision logic. `should_fire` is pure; the scheduler loop in
//! `scheduler.rs` feeds it the clock, settings and persisted state.

use chrono::{Datelike, NaiveDate, NaiveDateTime, NaiveTime};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct ReminderSettings {
    pub enabled: bool,
    /// "HH:MM"
    pub time: String,
    /// 0 = Monday … 6 = Sunday
    pub days: Vec<u8>,
    pub notify: bool,
    pub popup: bool,
    pub skip_if_done: bool,
    pub snooze_minutes: u32,
    pub weekly_enabled: bool,
    pub weekly_day: u8,
    pub weekly_time: String,
    /// Daily "you're behind your plan" alert when past weeks have open items.
    pub behind_enabled: bool,
}

impl Default for ReminderSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            time: "19:00".into(),
            days: (0..7).collect(),
            notify: true,
            popup: true,
            skip_if_done: true,
            snooze_minutes: 30,
            weekly_enabled: true,
            weekly_day: 6,
            weekly_time: "18:00".into(),
            behind_enabled: true,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ReminderKind {
    Daily,
    Weekly,
    Behind,
}

/// Persisted reminder state plus a couple of facts computed from the DB.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct ReminderState {
    pub last_fired_date: Option<NaiveDate>,
    pub last_weekly_fired: Option<NaiveDate>,
    pub skipped_date: Option<NaiveDate>,
    /// While `now < snoozed_until`, nothing fires.
    pub snoozed_until: Option<NaiveDateTime>,
    /// If set, the reminder of this kind re-fires once `snoozed_until` passes.
    pub snooze_refire: Option<ReminderKind>,
    pub last_behind_fired: Option<NaiveDate>,
    pub done_today: bool,
    pub has_plan: bool,
    /// Open chapters/tasks in weeks that have already ended.
    pub behind_count: u32,
    /// A study session is running: stay quiet.
    pub session_active: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Fire {
    pub kind: ReminderKind,
    /// True when this fire is the end of a snooze (caller clears the snooze).
    pub from_snooze: bool,
}

pub fn parse_hm(s: &str) -> Option<NaiveTime> {
    NaiveTime::parse_from_str(s.trim(), "%H:%M").ok()
}

pub fn should_fire(now: NaiveDateTime, s: &ReminderSettings, st: &ReminderState) -> Option<Fire> {
    if !st.has_plan || st.session_active {
        return None;
    }
    let today = now.date();
    if st.skipped_date == Some(today) {
        return None;
    }
    if let Some(until) = st.snoozed_until {
        if now < until {
            return None;
        }
        if let Some(kind) = st.snooze_refire {
            // A snoozed daily reminder doesn't nag if work got done meanwhile.
            if kind == ReminderKind::Daily && s.skip_if_done && st.done_today {
                return None;
            }
            return Some(Fire {
                kind,
                from_snooze: true,
            });
        }
    }

    let weekday = today.weekday().num_days_from_monday() as u8;

    if s.enabled
        && s.days.contains(&weekday)
        && parse_hm(&s.time).is_some_and(|t| now.time() >= t)
        && st.last_fired_date != Some(today)
        && !(s.skip_if_done && st.done_today)
    {
        return Some(Fire {
            kind: ReminderKind::Daily,
            from_snooze: false,
        });
    }

    // "You're behind" goes out once a day, after the daily reminder slot,
    // whether or not something was done today: the backlog is still there.
    let daily_slot_passed = s.enabled
        && s.days.contains(&weekday)
        && parse_hm(&s.time).is_some_and(|t| now.time() >= t);
    if s.behind_enabled
        && daily_slot_passed
        && st.behind_count > 0
        && st.last_behind_fired != Some(today)
        && (st.last_fired_date == Some(today) || (s.skip_if_done && st.done_today))
    {
        return Some(Fire {
            kind: ReminderKind::Behind,
            from_snooze: false,
        });
    }

    if s.weekly_enabled
        && weekday == s.weekly_day
        && parse_hm(&s.weekly_time).is_some_and(|t| now.time() >= t)
        && st.last_weekly_fired != Some(today)
    {
        return Some(Fire {
            kind: ReminderKind::Weekly,
            from_snooze: false,
        });
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Duration;

    // 2026-11-30 is a Monday.
    fn at(d: u32, hm: &str) -> NaiveDateTime {
        NaiveDate::from_ymd_opt(2026, 11, d)
            .or_else(|| NaiveDate::from_ymd_opt(2026, 12, d - 30))
            .unwrap()
            .and_time(parse_hm(hm).unwrap())
    }
    fn date(d: u32) -> NaiveDate {
        at(d, "00:00").date()
    }
    fn st() -> ReminderState {
        ReminderState {
            has_plan: true,
            ..Default::default()
        }
    }
    fn settings() -> ReminderSettings {
        ReminderSettings {
            weekly_enabled: false,
            ..Default::default()
        }
    }
    const DAILY: Option<Fire> = Some(Fire {
        kind: ReminderKind::Daily,
        from_snooze: false,
    });

    #[test]
    fn fires_at_and_after_time_not_before() {
        let s = settings();
        assert_eq!(should_fire(at(30, "18:59"), &s, &st()), None);
        assert_eq!(should_fire(at(30, "19:00"), &s, &st()), DAILY);
        assert_eq!(should_fire(at(30, "19:01"), &s, &st()), DAILY);
    }

    #[test]
    fn fires_once_per_day() {
        let s = settings();
        let state = ReminderState {
            last_fired_date: Some(date(30)),
            ..st()
        };
        assert_eq!(should_fire(at(30, "21:00"), &s, &state), None);
        // next day it fires again
        assert_eq!(should_fire(at(31, "19:00"), &s, &state), DAILY);
    }

    #[test]
    fn respects_days_of_week() {
        let s = ReminderSettings {
            days: vec![1, 2, 3, 4],
            ..settings()
        }; // Tue-Fri
        assert_eq!(should_fire(at(30, "20:00"), &s, &st()), None); // Monday
        assert_eq!(should_fire(at(31, "20:00"), &s, &st()), DAILY); // Tuesday Dec 1
    }

    #[test]
    fn no_plan_no_reminder() {
        let state = ReminderState {
            has_plan: false,
            ..st()
        };
        assert_eq!(should_fire(at(30, "20:00"), &settings(), &state), None);
    }

    #[test]
    fn disabled_daily() {
        let s = ReminderSettings {
            enabled: false,
            ..settings()
        };
        assert_eq!(should_fire(at(30, "20:00"), &s, &st()), None);
    }

    #[test]
    fn skip_if_done_today() {
        let s = settings();
        let state = ReminderState {
            done_today: true,
            ..st()
        };
        assert_eq!(should_fire(at(30, "20:00"), &s, &state), None);
        let s2 = ReminderSettings {
            skip_if_done: false,
            ..settings()
        };
        assert_eq!(should_fire(at(30, "20:00"), &s2, &state), DAILY);
    }

    #[test]
    fn skip_today_blocks_everything_today_only() {
        let s = ReminderSettings {
            weekly_enabled: true,
            weekly_day: 0,
            ..Default::default()
        };
        let state = ReminderState {
            skipped_date: Some(date(30)),
            ..st()
        };
        assert_eq!(should_fire(at(30, "23:00"), &s, &state), None);
        assert_eq!(should_fire(at(31, "19:30"), &settings(), &state), DAILY);
    }

    #[test]
    fn snooze_suppresses_then_refires() {
        let s = settings();
        let now = at(30, "19:00");
        let state = ReminderState {
            last_fired_date: Some(date(30)),
            snoozed_until: Some(now + Duration::minutes(30)),
            snooze_refire: Some(ReminderKind::Daily),
            ..st()
        };
        assert_eq!(should_fire(now + Duration::minutes(29), &s, &state), None);
        assert_eq!(
            should_fire(now + Duration::minutes(30), &s, &state),
            Some(Fire {
                kind: ReminderKind::Daily,
                from_snooze: true
            })
        );
    }

    #[test]
    fn snooze_crossing_midnight() {
        let s = settings();
        let state = ReminderState {
            last_fired_date: Some(date(30)),
            snoozed_until: Some(at(31, "00:15")),
            snooze_refire: Some(ReminderKind::Daily),
            ..st()
        };
        assert_eq!(should_fire(at(30, "23:59"), &s, &state), None);
        assert!(
            should_fire(at(31, "00:15"), &s, &state)
                .unwrap()
                .from_snooze
        );
    }

    #[test]
    fn snoozed_daily_dropped_if_done_meanwhile() {
        let state = ReminderState {
            snoozed_until: Some(at(30, "19:30")),
            snooze_refire: Some(ReminderKind::Daily),
            last_fired_date: Some(date(30)),
            done_today: true,
            ..st()
        };
        assert_eq!(should_fire(at(30, "19:45"), &settings(), &state), None);
    }

    #[test]
    fn pause_without_refire_delays_the_daily() {
        // Tray "snooze 1h" at 18:30: daily due at 19:00 is held until 19:30.
        let state = ReminderState {
            snoozed_until: Some(at(30, "19:30")),
            ..st()
        };
        assert_eq!(should_fire(at(30, "19:10"), &settings(), &state), None);
        assert_eq!(should_fire(at(30, "19:30"), &settings(), &state), DAILY);
    }

    #[test]
    fn missed_while_asleep_fires_on_wake_same_day_only() {
        // PC slept through 19:00 and woke at 22:40: still fires today.
        assert_eq!(should_fire(at(30, "22:40"), &settings(), &st()), DAILY);
        // Woke next morning before reminder time: yesterday's is not replayed.
        let state = ReminderState {
            last_fired_date: Some(date(29)),
            ..st()
        };
        assert_eq!(should_fire(at(31, "08:00"), &settings(), &state), None);
    }

    #[test]
    fn weekly_review() {
        let s = ReminderSettings {
            enabled: false,
            weekly_enabled: true,
            weekly_day: 6,
            weekly_time: "18:00".into(),
            ..Default::default()
        };
        // Sunday 2026-12-06
        let sun = NaiveDate::from_ymd_opt(2026, 12, 6).unwrap();
        let weekly = Some(Fire {
            kind: ReminderKind::Weekly,
            from_snooze: false,
        });
        assert_eq!(
            should_fire(sun.and_hms_opt(17, 59, 0).unwrap(), &s, &st()),
            None
        );
        assert_eq!(
            should_fire(sun.and_hms_opt(18, 0, 0).unwrap(), &s, &st()),
            weekly
        );
        assert_eq!(should_fire(at(30, "18:00"), &s, &st()), None); // Monday
        let fired = ReminderState {
            last_weekly_fired: Some(sun),
            ..st()
        };
        assert_eq!(
            should_fire(sun.and_hms_opt(20, 0, 0).unwrap(), &s, &fired),
            None
        );
    }

    #[test]
    fn daily_before_weekly_when_both_due() {
        let s = ReminderSettings {
            weekly_enabled: true,
            weekly_day: 0,
            weekly_time: "18:00".into(),
            ..Default::default()
        };
        assert_eq!(should_fire(at(30, "19:00"), &s, &st()), DAILY);
        let state = ReminderState {
            last_fired_date: Some(date(30)),
            ..st()
        };
        assert_eq!(
            should_fire(at(30, "19:00"), &s, &state).unwrap().kind,
            ReminderKind::Weekly
        );
    }

    #[test]
    fn behind_alert_after_daily_once_a_day() {
        let s = settings();
        let state = ReminderState {
            behind_count: 3,
            ..st()
        };
        // daily goes first
        assert_eq!(should_fire(at(30, "19:00"), &s, &state), DAILY);
        let after_daily = ReminderState {
            last_fired_date: Some(date(30)),
            ..state.clone()
        };
        let behind = Some(Fire {
            kind: ReminderKind::Behind,
            from_snooze: false,
        });
        assert_eq!(should_fire(at(30, "19:00"), &s, &after_daily), behind);
        // only once
        let fired = ReminderState {
            last_behind_fired: Some(date(30)),
            ..after_daily.clone()
        };
        assert_eq!(should_fire(at(30, "20:00"), &s, &fired), None);
        // not before reminder time, not when nothing is overdue, not when disabled
        assert_eq!(should_fire(at(30, "18:00"), &s, &after_daily), None);
        assert_eq!(
            should_fire(
                at(30, "19:30"),
                &s,
                &ReminderState {
                    behind_count: 0,
                    ..after_daily.clone()
                }
            ),
            None
        );
        let off = ReminderSettings {
            behind_enabled: false,
            ..settings()
        };
        assert_eq!(should_fire(at(30, "19:30"), &off, &after_daily), None);
    }

    #[test]
    fn behind_alert_even_if_daily_skipped_because_done() {
        // Did something today (daily suppressed) but older items are still open.
        let state = ReminderState {
            behind_count: 2,
            done_today: true,
            ..st()
        };
        assert_eq!(
            should_fire(at(30, "19:05"), &settings(), &state)
                .unwrap()
                .kind,
            ReminderKind::Behind
        );
    }

    #[test]
    fn quiet_during_session() {
        let state = ReminderState {
            session_active: true,
            behind_count: 4,
            ..st()
        };
        assert_eq!(should_fire(at(30, "21:00"), &settings(), &state), None);
    }

    #[test]
    fn bad_time_string_never_fires() {
        let s = ReminderSettings {
            time: "25:99".into(),
            ..settings()
        };
        assert_eq!(should_fire(at(30, "23:00"), &s, &st()), None);
    }
}

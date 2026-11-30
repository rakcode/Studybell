//! Plan file model + validation (JSON Schema + referential checks).

use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};

pub const SCHEMA_JSON: &str = include_str!("../../examples/plan.schema.json");
pub const SAMPLE_JSON: &str = include_str!("../../examples/sample-plan.json");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanFile {
    pub schema_version: u32,
    pub plan: PlanMeta,
    #[serde(default)]
    pub ground_rules: Vec<TitledText>,
    #[serde(default)]
    pub notes: Vec<TitledText>,
    pub courses: Vec<Course>,
    pub phases: Vec<Phase>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanMeta {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub subtitle: Option<String>,
    pub start_date: String,
    #[serde(default)]
    pub hours_per_week: Option<f64>,
    #[serde(default)]
    pub week_starts_on: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TitledText {
    pub title: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Course {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub provider: Option<String>,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub optional: bool,
    #[serde(default)]
    pub certificate: Option<Certificate>,
    pub chapters: Vec<Chapter>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Certificate {
    #[serde(default)]
    pub available: bool,
    #[serde(default, rename = "type")]
    pub kind: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Chapter {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub duration_minutes: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Phase {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub optional: bool,
    pub weeks: Vec<Week>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Week {
    pub week: u32,
    pub focus: String,
    #[serde(default)]
    pub chapters: Vec<ChapterRef>,
    #[serde(default)]
    pub tasks: Vec<Task>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChapterRef {
    pub course_id: String,
    pub chapter_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Task {
    pub id: String,
    pub text: String,
}

impl PlanFile {
    pub fn start_date(&self) -> NaiveDate {
        NaiveDate::parse_from_str(&self.plan.start_date, "%Y-%m-%d").expect("validated")
    }
    pub fn total_weeks(&self) -> u32 {
        self.phases.iter().map(|p| p.weeks.len() as u32).sum()
    }
    pub fn course(&self, id: &str) -> Option<&Course> {
        self.courses.iter().find(|c| c.id == id)
    }
    pub fn chapter(&self, course_id: &str, chapter_id: &str) -> Option<(&Course, &Chapter)> {
        let c = self.course(course_id)?;
        c.chapters
            .iter()
            .find(|ch| ch.id == chapter_id)
            .map(|ch| (c, ch))
    }
    /// All weeks in order with their phase.
    pub fn weeks(&self) -> impl Iterator<Item = (&Phase, &Week)> {
        self.phases
            .iter()
            .flat_map(|p| p.weeks.iter().map(move |w| (p, w)))
    }
    pub fn task(&self, task_id: &str) -> Option<(&Phase, &Week, &Task)> {
        self.weeks()
            .find_map(|(p, w)| w.tasks.iter().find(|t| t.id == task_id).map(|t| (p, w, t)))
    }
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct Validation {
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
}

/// `/phases/2/weeks/0` -> `phases[2].weeks[0]`
fn pointer_to_path(ptr: &str) -> String {
    let mut out = String::new();
    for seg in ptr.split('/').filter(|s| !s.is_empty()) {
        let seg = seg.replace("~1", "/").replace("~0", "~");
        if seg.chars().all(|c| c.is_ascii_digit()) {
            out.push_str(&format!("[{seg}]"));
        } else {
            if !out.is_empty() {
                out.push('.');
            }
            out.push_str(&seg);
        }
    }
    if out.is_empty() {
        "(root)".into()
    } else {
        out
    }
}

/// Parse + validate. Returns the typed plan only when there are no errors.
pub fn validate(text: &str) -> (Option<PlanFile>, Validation) {
    let mut v = Validation::default();
    let value: Value = match serde_json::from_str(text) {
        Ok(x) => x,
        Err(e) => {
            v.errors.push(format!("Not valid JSON: {e}"));
            return (None, v);
        }
    };

    let schema: Value = serde_json::from_str(SCHEMA_JSON).expect("bundled schema is JSON");
    let validator = jsonschema::options()
        .should_validate_formats(true)
        .build(&schema)
        .expect("bundled schema compiles");
    for err in validator.iter_errors(&value) {
        v.errors.push(format!(
            "{}: {}",
            pointer_to_path(&err.instance_path.to_string()),
            err
        ));
    }
    if !v.errors.is_empty() {
        return (None, v);
    }

    let plan: PlanFile = match serde_json::from_value(value) {
        Ok(p) => p,
        Err(e) => {
            v.errors.push(format!("(root): {e}"));
            return (None, v);
        }
    };

    referential_checks(&plan, &mut v);
    if v.errors.is_empty() {
        (Some(plan), v)
    } else {
        (None, v)
    }
}

fn referential_checks(plan: &PlanFile, v: &mut Validation) {
    if NaiveDate::parse_from_str(&plan.plan.start_date, "%Y-%m-%d").is_err() {
        v.errors.push(format!(
            "plan.startDate: \"{}\" is not a valid YYYY-MM-DD date",
            plan.plan.start_date
        ));
    }

    // course ids + chapter ids (unique across whole plan)
    let mut course_ids = HashSet::new();
    let mut chapter_ids: HashMap<&str, String> = HashMap::new();
    for (ci, c) in plan.courses.iter().enumerate() {
        if !course_ids.insert(c.id.as_str()) {
            v.errors.push(format!(
                "courses[{ci}].id: duplicate course id \"{}\"",
                c.id
            ));
        }
        for (hi, ch) in c.chapters.iter().enumerate() {
            let here = format!("courses[{ci}].chapters[{hi}]");
            if let Some(prev) = chapter_ids.get(ch.id.as_str()) {
                v.errors.push(format!(
                    "{here}.id: duplicate chapter id \"{}\" (already used at {prev})",
                    ch.id
                ));
            } else {
                chapter_ids.insert(ch.id.as_str(), here);
            }
        }
    }

    let mut phase_ids = HashSet::new();
    let mut task_ids: HashMap<&str, String> = HashMap::new();
    let mut scheduled: HashSet<(&str, &str)> = HashSet::new();
    let mut expected_week = 1u32;
    for (pi, p) in plan.phases.iter().enumerate() {
        if !phase_ids.insert(p.id.as_str()) {
            v.errors
                .push(format!("phases[{pi}].id: duplicate phase id \"{}\"", p.id));
        }
        for (wi, w) in p.weeks.iter().enumerate() {
            let wp = format!("phases[{pi}].weeks[{wi}]");
            if w.week != expected_week {
                v.errors.push(format!(
                    "{wp}.week: expected week {expected_week} but found {} (week numbers must be unique and contiguous from 1)",
                    w.week
                ));
            }
            expected_week = w.week.max(expected_week) + 1;
            for (ri, r) in w.chapters.iter().enumerate() {
                match plan.course(&r.course_id) {
                    None => v.errors.push(format!(
                        "{wp}.chapters[{ri}]: courseId \"{}\" not found",
                        r.course_id
                    )),
                    Some(c) => {
                        if c.chapters.iter().any(|ch| ch.id == r.chapter_id) {
                            scheduled.insert((r.course_id.as_str(), r.chapter_id.as_str()));
                        } else {
                            v.errors.push(format!(
                                "{wp}.chapters[{ri}]: chapterId \"{}\" not found in course \"{}\"",
                                r.chapter_id, r.course_id
                            ));
                        }
                    }
                }
            }
            for (ti, t) in w.tasks.iter().enumerate() {
                let here = format!("{wp}.tasks[{ti}]");
                if let Some(prev) = task_ids.get(t.id.as_str()) {
                    v.errors.push(format!(
                        "{here}.id: duplicate task id \"{}\" (already used at {prev})",
                        t.id
                    ));
                } else {
                    task_ids.insert(t.id.as_str(), here);
                }
            }
            if w.chapters.is_empty() && w.tasks.is_empty() {
                v.warnings.push(format!(
                    "{wp}: week {} has no chapters and no tasks",
                    w.week
                ));
            }
        }
    }

    for c in &plan.courses {
        for ch in &c.chapters {
            if !scheduled.contains(&(c.id.as_str(), ch.id.as_str())) {
                v.warnings.push(format!(
                    "Chapter \"{}\" ({} / {}) is not scheduled in any week",
                    ch.title, c.id, ch.id
                ));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const REAL: &str = include_str!("../../examples/llm-learning-plan.json");

    fn errors_of(text: &str) -> Vec<String> {
        validate(text).1.errors
    }

    #[test]
    fn real_plan_imports_cleanly() {
        let (plan, v) = validate(REAL);
        assert!(v.errors.is_empty(), "{:?}", v.errors);
        let plan = plan.unwrap();
        assert_eq!(plan.total_weeks(), 47);
    }

    #[test]
    fn sample_plan_imports_cleanly() {
        let (plan, v) = validate(SAMPLE_JSON);
        assert!(v.errors.is_empty(), "{:?}", v.errors);
        assert_eq!(plan.unwrap().total_weeks(), 2);
    }

    #[test]
    fn broken_fixtures_fail_with_paths() {
        let cases: &[(&str, &str)] = &[
            (include_str!("../../examples/broken/bad-chapter-ref.json"), "phases[0].weeks[0].chapters[1]: chapterId \"np-9\" not found in course \"numpy-basics\""),
            (include_str!("../../examples/broken/bad-course-ref.json"), "courseId \"nope\" not found"),
            (include_str!("../../examples/broken/dup-chapter.json"), "duplicate chapter id \"np-1\""),
            (include_str!("../../examples/broken/dup-task.json"), "duplicate task id \"w1-t1\""),
            (include_str!("../../examples/broken/week-gap.json"), "expected week 2 but found 3"),
            (include_str!("../../examples/broken/bad-date.json"), "plan.startDate"),
            (include_str!("../../examples/broken/missing-field.json"), "focus"),
            (include_str!("../../examples/broken/not-json.json"), "Not valid JSON"),
        ];
        for (text, needle) in cases {
            let errs = errors_of(text);
            assert!(
                errs.iter().any(|e| e.contains(needle)),
                "expected error containing {needle:?}, got {errs:?}"
            );
        }
    }

    #[test]
    fn warnings_for_unscheduled_and_empty() {
        let mut v: Value = serde_json::from_str(SAMPLE_JSON).unwrap();
        v["phases"][0]["weeks"][1]["chapters"] = Value::Array(vec![]);
        v["phases"][0]["weeks"][1]["tasks"] = Value::Array(vec![]);
        let (plan, val) = validate(&v.to_string());
        assert!(plan.is_some());
        assert!(val
            .warnings
            .iter()
            .any(|w| w.contains("no chapters and no tasks")));
        assert!(val
            .warnings
            .iter()
            .any(|w| w.contains("np-3") && w.contains("not scheduled")));
    }

    #[test]
    fn pointer_formatting() {
        assert_eq!(pointer_to_path("/phases/2/weeks/0"), "phases[2].weeks[0]");
        assert_eq!(pointer_to_path(""), "(root)");
    }
}

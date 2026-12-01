import { invoke } from "@tauri-apps/api/core";

export type TitledText = { title: string; text: string };

export type ChapterView = {
  id: string;
  title: string;
  url: string | null;
  durationMinutes: number | null;
  completedAt: string | null;
  notesMd: string;
  notesUpdatedAt: string | null;
  week: number | null;
};

export type CourseView = {
  id: string;
  title: string;
  provider: string | null;
  url: string | null;
  optional: boolean;
  certificateAvailable: boolean;
  certificateType: string | null;
  earned: { earnedAt: string; url: string } | null;
  chapters: ChapterView[];
};

export type TaskView = { id: string; text: string; completedAt: string | null; note: string };

export type WeekView = {
  week: number;
  focus: string;
  startDate: string;
  endDate: string;
  chapters: { courseId: string; chapterId: string }[];
  tasks: TaskView[];
};

export type PhaseView = {
  id: string;
  title: string;
  description: string | null;
  optional: boolean;
  weeks: WeekView[];
};

export type NextUp = {
  courseId: string;
  chapterId: string;
  courseTitle: string;
  title: string;
  url: string | null;
  durationMinutes: number | null;
  week: number;
  overdue: boolean;
};

export type Orphan = { kind: string; id: string; completedAt: string | null; hasNotes: boolean };

export type PlanView = {
  id: string;
  title: string;
  subtitle: string | null;
  hoursPerWeek: number | null;
  startDate: string;
  originalStartDate: string;
  startDateOverride: string | null;
  today: string;
  totalWeeks: number;
  currentWeek: number;
  groundRules: TitledText[];
  notes: TitledText[];
  courses: CourseView[];
  phases: PhaseView[];
  orphans: Orphan[];
  nextUp: NextUp | null;
  streak: number;
  doneToday: boolean;
  behindCount: number;
  /** Recall checks and reviews due today or earlier. */
  reviews: DueReview[];
};

export type DueReview = { courseId: string; chapterId: string; step: number; due: string; lastRating: Rating | null };
export type Rating = "got" | "partly" | "missed";

export type ExamKind = "exam" | "quiz" | "assignment" | "other";
export type Exam = {
  id: number;
  title: string;
  kind: ExamKind;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  time: string | null;
  courseId: string | null;
  notes: string;
  /** Days before to remind (0 = on the day). */
  remind: number[];
  result: string;
};

export type PlanSummary = {
  id: string;
  title: string;
  subtitle: string | null;
  startDate: string;
  startDateOverride: string | null;
  importedAt: string;
  updatedAt: string;
  isActive: boolean;
  totalWeeks: number;
};

export type ImportResult = {
  ok: boolean;
  errors: string[];
  warnings: string[];
  planId: string | null;
  title: string | null;
  updated: boolean;
  orphaned: number;
};

export type Completion = {
  kind: "chapter" | "task";
  at: string;
  title: string;
  courseId: string | null;
  courseTitle: string | null;
  chapterId: string | null;
  phaseId: string | null;
  week: number | null;
  hasNotes: boolean;
};

export type SessionView = { id: number; startedAt: string; endedAt: string | null; minutes: number | null; items: string[] };

export type LogDay = { date: string; bodyMd: string; updatedAt: string | null; completions: Completion[]; sessions: SessionView[] };

export type ItemRef =
  | { kind: "chapter"; courseId: string; chapterId: string }
  | { kind: "task"; taskId: string };

export type Profile = { name: string; hasPin: boolean; createdAt: string };
export type LockState = { profile: Profile | null; locked: boolean };

export type SearchHit = {
  kind: "chapter" | "note" | "log";
  title: string;
  subtitle: string;
  snippet: string;
  date: string | null;
  courseId: string | null;
  chapterId: string | null;
};

export type ReminderSettings = {
  enabled: boolean;
  time: string;
  days: number[];
  notify: boolean;
  popup: boolean;
  skipIfDone: boolean;
  snoozeMinutes: number;
  weeklyEnabled: boolean;
  weeklyDay: number;
  weeklyTime: string;
  behindEnabled: boolean;
};

export type BuddyMode = "roam" | "corner" | "app";
export type BuddySettings = { mode: BuddyMode; pack: string; roamMinutes: number };
export type AppSettings = { reminder: ReminderSettings; theme: "system" | "light" | "dark"; onboarded: boolean; buddy: BuddySettings };

export type BuddyAnim = {
  file: string;
  row: number;
  frames: number;
  fps: number;
  loop?: boolean | null;
  /** Peek only: where the wall is in the frame (px from the left). */
  edge?: number | null;
};
export type BuddyPack = {
  id: string;
  name: string;
  frame: { width: number; height: number } | null;
  animations: Record<string, BuddyAnim>;
  /** Pixel size [width, height] of each image file. */
  sizes: Record<string, [number, number]>;
  /** Changes whenever an image is replaced. */
  rev: number;
  /** Comes with Studybell (Missy): can't be edited or deleted. */
  builtIn: boolean;
};

export const api = {
  listPlans: () => invoke<PlanSummary[]>("list_plans"),
  importPlan: (path: string) => invoke<ImportResult>("import_plan", { path }),
  setActivePlan: (id: string) => invoke<void>("set_active_plan", { id }),
  deletePlan: (id: string) => invoke<void>("delete_plan", { id }),
  setStartOverride: (id: string, date: string | null) => invoke<void>("set_start_override", { id, date }),
  planView: () => invoke<PlanView | null>("get_plan_view"),
  setChapterComplete: (courseId: string, chapterId: string, done: boolean) =>
    invoke<string | null>("set_chapter_complete", { courseId, chapterId, done }),
  saveChapterNotes: (courseId: string, chapterId: string, notes: string) =>
    invoke<string>("save_chapter_notes", { courseId, chapterId, notes }),
  recordReview: (courseId: string, chapterId: string, rating: Rating, answer: string) =>
    invoke<string>("record_review", { courseId, chapterId, rating, answer }),
  listExams: () => invoke<Exam[]>("list_exams"),
  saveExam: (exam: Exam) => invoke<number>("save_exam", { exam }),
  deleteExam: (id: number) => invoke<void>("delete_exam", { id }),
  setTaskComplete: (taskId: string, done: boolean) => invoke<string | null>("set_task_complete", { taskId, done }),
  saveTaskNote: (taskId: string, note: string) => invoke<void>("save_task_note", { taskId, note }),
  setCertificate: (courseId: string, earnedAt: string | null, url: string) =>
    invoke<void>("set_certificate", { courseId, earnedAt, url }),
  getLog: (date: string) => invoke<LogDay>("get_log", { date }),
  saveLog: (date: string, body: string) => invoke<string>("save_log", { date, body }),
  journal: (filter: { courseId?: string | null; phaseId?: string | null; query?: string | null }) =>
    invoke<LogDay[]>("get_journal", { filter }),
  search: (query: string) => invoke<SearchHit[]>("search", { query }),
  getSettings: () => invoke<AppSettings>("get_settings"),
  saveSettings: (settings: AppSettings) => invoke<void>("save_settings", { settings }),
  writeBundled: (name: "sample" | "schema", path: string) => invoke<void>("write_bundled", { name, path }),
  llmPrompt: () => invoke<string>("llm_prompt"),
  exportBackup: (path: string) => invoke<void>("export_backup", { path }),
  restoreBackup: (path: string) => invoke<void>("restore_backup", { path }),
  exportReport: (path: string) => invoke<void>("export_report", { path }),
  openDataFolder: () => invoke<void>("open_data_folder"),
  openUrl: (url: string) => invoke<void>("open_url", { url }),
  popupKind: () => invoke<string>("popup_kind"),
  reminderAction: (action: "start" | "open" | "snooze" | "skip" | "close") => invoke<void>("reminder_action", { action }),
  testReminder: (kind: "daily" | "weekly" | "behind") => invoke<void>("test_reminder", { kind }),
  lockState: () => invoke<LockState>("get_lock_state"),
  unlock: (pin: string) => invoke<{ ok: boolean; waitSeconds: number }>("unlock", { pin }),
  lockNow: () => invoke<void>("lock_now"),
  saveProfile: (name: string, pin: string | null, currentPin: string | null) => invoke<Profile>("save_profile", { name, pin, currentPin }),
  removePin: (currentPin: string) => invoke<void>("remove_pin", { currentPin }),
  startSession: () => invoke<SessionView>("start_session"),
  activeSession: () => invoke<SessionView | null>("get_active_session"),
  finishSession: (items: ItemRef[]) => invoke<SessionView>("finish_session", { items }),
  cancelSession: () => invoke<void>("cancel_session"),
  setSessionMinutes: (id: number, minutes: number) => invoke<SessionView>("set_session_minutes", { id, minutes }),
  buddyExpand: (expanded: boolean) => invoke<void>("buddy_expand", { expanded }),
  openMain: (view?: string) => invoke<void>("open_main", { view: view ?? null }),
  planJson: () => invoke<string | null>("get_plan_json"),
  savePlanJson: (json: string) => invoke<ImportResult>("save_plan_json", { json }),
  buddyPacks: () => invoke<BuddyPack[]>("buddy_packs"),
  buddyCreate: (name: string) => invoke<BuddyPack>("buddy_create", { name }),
  buddyRename: (id: string, name: string) => invoke<BuddyPack>("buddy_rename", { id, name }),
  buddyDelete: (id: string) => invoke<void>("buddy_delete", { id }),
  buddySetStrip: (id: string, action: string, path: string, frames: number | null) =>
    invoke<BuddyPack>("buddy_set_strip", { id, action, path, frames }),
  buddySetOptions: (id: string, action: string, fps: number, looped: boolean | null) =>
    invoke<BuddyPack>("buddy_set_options", { id, action, fps, looped }),
  buddyRemoveAnim: (id: string, action: string) => invoke<BuddyPack>("buddy_remove_anim", { id, action }),
  buddyImportSheet: (path: string) => invoke<BuddyPack>("buddy_import_sheet", { path }),
  buddyImages: (id: string) => invoke<Record<string, string>>("buddy_images", { id }),
  buddySaveKit: (dir: string) => invoke<string>("buddy_save_kit", { dir }),
  buddyStage: () => invoke<{ x: number; y: number; width: number; height: number }>("buddy_stage"),
  buddyMove: (x: number, y: number) => invoke<void>("buddy_move", { x, y }),
  /** Play a roaming show now; `pack` previews a buddy that isn't in use. */
  buddyRoamNow: (pack?: string) => invoke<void>("buddy_roam_now", { pack: pack ?? null }),
  buddyRoamEnd: () => invoke<void>("buddy_roam_end"),
};

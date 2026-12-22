//! Scheduled prompts — a prompt that runs itself on a schedule.
//!
//! Each prompt owns one worktree (like an exploratory session) and every firing
//! is a *run*: a fresh Claude conversation keyed `sched:<runId>`, in a PTY or
//! as a chat agent (the prompt's `transport`), so the live terminal or chat,
//! replay and stop plumbing shared by board agents and sessions work on it
//! unchanged. The engine lives in
//! Rust (`runner`) so it fires whatever the renderer is doing — but only while
//! trace is open.
//!
//! - `timing` / `cron`: when a schedule fires next.
//! - `model` / `store` / `prompts`: the persisted shapes, their files, and CRUD.
//! - `precheck`: the shell line that decides whether a run goes ahead.
//! - `run`: launching and finishing one run; `completion` decides when its work
//!   (background tasks included) is done, from `claude::hooks` turn events;
//!   `wakeup` spots a turn that ended by scheduling its own next check-in.
//! - `transcript`: a finished run's PTY bytes on disk, replayable after restart
//!   (a chat run's journal is kept under its workspace id instead).
//! - `conversation`: a run's turns, read from Claude's own file.
//! - `template`: `{date}`-style variables substituted into the prompt.
//! - `handoff`: continuing a finished run as an exploratory session.
//! - `share`: exporting prompts to a portable file and importing them, paused.
//! - `activity`: runs on the activity log (started / finished / failed / blocked).

pub mod activity;
pub mod completion;
pub mod conversation;
pub mod cron;
pub mod handoff;
pub mod model;
pub mod precheck;
pub mod prompts;
pub mod run;
pub mod runner;
pub mod share;
pub mod store;
pub mod template;
pub mod timing;
pub mod transcript;
pub mod wakeup;

/// Workspace-id prefix of a run's PTY. Tells runs apart from issue keys, session
/// ids and `term:` shells everywhere a workspace id flows (mirrored in the
/// frontend's `domains/schedules/ids.ts`).
pub const RUN_PREFIX: &str = "sched:";

/// The workspace id a run's PTY, output history and conversation are keyed by.
pub fn run_workspace_id(run_id: &str) -> String {
    format!("{RUN_PREFIX}{run_id}")
}

/// Current time as epoch seconds — the unit every schedule timestamp uses.
pub fn now_secs() -> i64 {
    chrono::Utc::now().timestamp()
}

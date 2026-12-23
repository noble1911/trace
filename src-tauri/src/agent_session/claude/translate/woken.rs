//! Which subagent a line is about, when its call doesn't say.
//!
//! - **Woken:** a message to a finished subagent (`SendMessage`) sets it to work
//!   again. Claude reports that run under the same `task_id` but the message's
//!   call, while its own lines still name the call that first started it. It
//!   carries on in its row, whichever run of Claude started it (`knows_subagents`).
//! - **Unseen:** Claude streams the calls of the subagents the conversation
//!   started, but not of the ones those started. An agent begun there has only
//!   its `task_started`, so its row is made from that.
//! - **Listed:** `background_tasks_changed` is Claude's whole list of background
//!   tasks, sent whenever it changes, so trace's idea of who is running is put
//!   right by it (`background_list`) whatever other line was missed or misread.
//!
//! Recorded: `fixtures/subagent_resumed.jsonl`, `subagent_nested_ask.jsonl`.

use serde_json::{json, Value};

use super::subagents::SubRun;
use super::{tools, Out, Translator};
use crate::agent_session::claude::prompts::str_at;
use crate::agent_session::journal::{
    JournalBody, JournalRow, Subagent, SubagentState, ToolCall, ToolState,
};

impl Translator {
    /// The journal's subagents, finished with the last run of Claude: any of them
    /// can be woken in this one.
    pub fn knows_subagents(&mut self, rows: &[JournalRow]) {
        for row in rows {
            let JournalBody::Tool(call) = &row.body else {
                continue;
            };
            let (Some(subagent), Some(turn)) = (&call.subagent, &row.turn_id) else {
                continue;
            };
            let task_id = subagent
                .task_id
                .clone()
                .or_else(|| call.output.as_deref().and_then(agent_id_in));
            if let Some(task) = &task_id {
                self.tasks.insert(task.clone(), call.call_id.clone());
            }
            let run = SubRun {
                turn: turn.clone(),
                task_id,
                running: false,
                call_done: true,
                task_done: true,
                row: Some(row.clone()),
            };
            self.subagents.insert(call.call_id.clone(), run);
        }
    }

    pub(super) fn is_subagent(&self, call: &str) -> bool {
        self.subagents.contains_key(call)
    }

    pub(super) fn is_running_subagent(&self, call: &str) -> bool {
        self.subagents.get(call).is_some_and(|r| r.running)
    }

    /// The call of the subagent a `task_*` line is about. Its task id goes first:
    /// a woken one's line names another call.
    pub(super) fn subagent_named(&self, m: &Value) -> Option<String> {
        str_at(m, "task_id")
            .and_then(|t| self.tasks.get(t).map(String::as_str))
            .or_else(|| str_at(m, "tool_use_id"))
            .filter(|c| self.is_subagent(c))
            .map(str::to_string)
    }

    /// A finished subagent is at work again: its row reopens where it was.
    pub(super) fn wake_subagent(&mut self, call: &str, out: &mut Vec<Out>) {
        let Some(run) = self.subagents.get_mut(call).filter(|r| !r.running) else {
            return;
        };
        run.running = true;
        run.task_done = false;
        self.reopen_row(call);
        let now = self.book.now();
        self.update_subagent(call, out, |s| s.wake(now));
        self.count_subagents(out);
    }

    /// Take a closed subagent's row back, to change it once more.
    pub(super) fn reopen_row(&mut self, call: &str) {
        if let Some(row) = self.subagents.get_mut(call).and_then(|r| r.row.take()) {
            self.book.reopen(row);
        }
    }

    /// Claude's list of background tasks. A subagent in it is running; one the
    /// conversation left in the background that isn't in it has ended. (One that a
    /// subagent started may never be listed, so it's left to its own lines.)
    pub(super) fn background_list(&mut self, listed: &Value, out: &mut Vec<Out>) {
        let Some(listed) = listed.as_array() else {
            return;
        };
        let ids: Vec<&str> = listed.iter().filter_map(|t| str_at(t, "task_id")).collect();
        let at_work: Vec<String> = ids
            .iter()
            .filter_map(|t| self.tasks.get(*t).cloned())
            .collect();
        for call in at_work {
            self.wake_subagent(&call, out);
        }
        let gone: Vec<String> = self
            .subagents
            .iter()
            .filter(|(_, r)| r.running && r.call_done)
            .filter(|(_, r)| r.task_id.as_deref().is_some_and(|t| !ids.contains(&t)))
            .map(|(c, _)| c.clone())
            .filter(|c| !self.is_nested(c))
            .collect();
        self.end_these(gone, SubagentState::Stopped, out);
    }

    fn is_nested(&self, call: &str) -> bool {
        self.book
            .get(&format!("tool:{call}"))
            .is_some_and(|r| matches!(&r.body, JournalBody::Tool(t) if t.parent_call_id.is_some()))
    }

    /// A subagent started by another one whose calls Claude doesn't report: it gets
    /// the row its call would have had. None for any other task.
    pub(super) fn unseen_subagent(
        &mut self,
        m: &Value,
        subtype: &str,
        out: &mut Vec<Out>,
    ) -> Option<String> {
        if subtype != "task_started" || str_at(m, "task_type") != Some("local_agent") {
            return None;
        }
        let parent = self.tasks.get(str_at(m, "parent_task_id")?)?.clone();
        let call = str_at(m, "tool_use_id")?.to_string();
        let turn = self.subagents.get(&parent)?.turn.clone();
        let text = |k: &str| str_at(m, k).map(str::to_string);
        let input = json!({
            "description": text("description"),
            "subagent_type": text("subagent_type"),
            "prompt": text("prompt"),
        });
        let background = m["is_backgrounded"].as_bool().unwrap_or(false);
        let subagent = Subagent::running(text("subagent_type"), text("description"), background);
        let body = JournalBody::Tool(ToolCall {
            call_id: call.clone(),
            name: "Agent".to_string(),
            input: tools::cap_input(&input),
            // Its result won't be reported either; the subagent has its own state.
            state: ToolState::Completed,
            output: None,
            parent_call_id: Some(parent),
            subagent: Some(Box::new(subagent)),
        });
        let id = format!("tool:{call}");
        out.push(Out::Row(self.book.put(&id, Some(&turn), body)));
        self.started_subagent(&call, &turn, out);
        if let Some(run) = self.subagents.get_mut(&call) {
            run.call_done = true;
        }
        Some(call)
    }

    /// Whether a running subagent carries on when the turn fails: its call has
    /// returned (it's in the background), or it works for one that carries on.
    pub(super) fn outlives_turn(&self, call: &str) -> bool {
        self.is_running_subagent(call)
            && (self.subagents.get(call).is_some_and(|r| r.call_done)
                || self
                    .tools
                    .get(call)
                    .and_then(|c| c.parent.as_deref())
                    .is_some_and(|p| self.outlives_turn(p)))
    }
}

/// The agent id in an Agent call's output ("agentId: a1b2…"), for rows saved
/// before `Subagent::task_id` was kept.
fn agent_id_in(output: &str) -> Option<String> {
    let (_, rest) = output.split_once("agentId: ")?;
    let id: String = rest
        .chars()
        .take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    (!id.is_empty()).then_some(id)
}

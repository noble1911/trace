//! Subagents trace used to lose: one woken by a later message, one another
//! subagent started, and the permissions both ask for once the turn is over.

use serde_json::json;

use super::replay::{replay, replay_until, Run};
use crate::agent_session::claude::translate::Translator;
use crate::agent_session::journal::*;
use crate::agent_session::{settle, subagent};

const RESUMED: &str = include_str!("../fixtures/subagent_resumed.jsonl");
const NESTED: &str = include_str!("../fixtures/subagent_nested_ask.jsonl");
const RESTARTED: &str = "# --- claude restarted";
const ASKS: &str = "\"subtype\":\"can_use_tool\"";
const BACKGROUND: &str = include_str!("../fixtures/background_subagent.jsonl");

fn agent<'a>(run: &'a Run, description: &str) -> (&'a JournalRow, &'a ToolCall, &'a Subagent) {
    run.sorted()
        .into_iter()
        .find_map(|r| match &r.body {
            JournalBody::Tool(t) => t
                .subagent
                .as_deref()
                .filter(|s| s.description.as_deref() == Some(description))
                .map(|s| (r, t, s)),
            _ => None,
        })
        .unwrap_or_else(|| panic!("no subagent {description}"))
}

fn open_approvals(run: &Run) -> Vec<&Approval> {
    run.bodies()
        .into_iter()
        .filter_map(|b| match b {
            JournalBody::Approval(a) if a.resolution.is_none() => Some(a),
            _ => None,
        })
        .collect()
}

/// Replay up to and including the first line containing `last`.
fn replay_through(tr: &mut Translator, run: &mut Run, fixture: &str, last: &str) {
    let at = fixture.find(last).expect("the line");
    let end = fixture[at..].find('\n').map_or(fixture.len(), |n| at + n);
    replay_until(tr, run, &fixture[..end], None);
}

/// The woken run, from its first permission to its end, whoever started it.
fn wakes_in_place(tr: &mut Translator, run: &mut Run, second: &str) {
    let before = agent(run, "Run date command helper").0.clone();
    replay_through(tr, run, second, ASKS);
    let (row, call, s) = agent(run, "Run date command helper");
    assert_eq!((&row.id, row.seq), (&before.id, before.seq));
    assert!(s.is_running(), "it's at work again");
    assert_eq!(s.result, None, "the last run's report isn't this one's");
    assert!(s.background && s.resumed_at.is_some());
    assert_eq!(run.info.running_subagents, 1);
    assert!(run.info.background.is_empty(), "not a stranger beside it");
    let asks = open_approvals(run);
    assert_eq!(asks.len(), 1);
    assert_eq!(
        asks[0].parent_call_id.as_deref(),
        Some(call.call_id.as_str())
    );
    let id = call.call_id.clone();
    assert!(tr.stop_subagent(&id).is_ok(), "and can be stopped");
}

#[test]
fn a_message_wakes_a_finished_subagent_in_its_own_row() {
    let (first, second) = RESUMED.split_once(RESTARTED).unwrap();
    let mut tr = Translator::new(0, || 7);
    let mut run = Run::default();
    replay_until(&mut tr, &mut run, first, None);
    let s = agent(&run, "Run date command helper").2;
    assert_eq!(s.state, SubagentState::Completed);
    assert!(s.task_id.is_some() && s.resumed_at.is_none());
    wakes_in_place(&mut tr, &mut run, second);

    let whole = replay(RESUMED);
    let s = agent(&whole, "Run date command helper").2;
    assert_eq!(s.state, SubagentState::Completed);
    assert!(s.result.as_deref().unwrap().contains("d.txt"));
    assert_eq!(whole.info.running_subagents, 0);
}

#[test]
fn a_restarted_claude_wakes_a_subagent_from_the_journal() {
    let (first, second) = RESUMED.split_once(RESTARTED).unwrap();
    // With the id kept on the row, and for rows from before it was.
    for kept in [true, false] {
        let mut run = replay(first);
        let mut rows: Vec<JournalRow> = run.sorted().into_iter().cloned().collect();
        if !kept {
            for row in &mut rows {
                if let JournalBody::Tool(t) = &mut row.body {
                    if let Some(s) = t.subagent.as_mut() {
                        t.output = s.task_id.take().map(|id| format!("agentId: {id} (use"));
                    }
                }
            }
        }
        let known = subagent::rows(settle::settled(rows.clone()));
        assert_eq!(known.len(), 1);
        let next = rows.iter().map(|r| r.seq + 1).max().unwrap();
        let mut tr = Translator::new(next, || 7);
        tr.knows_subagents(&known);
        wakes_in_place(&mut tr, &mut run, second);
    }
}

#[test]
fn a_nested_subagents_permission_is_its_own_and_outlives_the_turn() {
    let mut tr = Translator::new(0, || 0);
    let mut run = Run::default();
    replay_through(&mut tr, &mut run, NESTED, ASKS);
    let inner = agent(&run, "inner").1.call_id.clone();
    let asks = open_approvals(&run);
    assert_eq!(asks.len(), 1);
    assert_eq!(asks[0].parent_call_id.as_deref(), Some(inner.as_str()));
    assert!(
        !run.info.busy,
        "asking opened no turn that nothing would close"
    );
    assert_eq!(run.info.running_subagents, 2);

    // Answered after the turn, it goes on and both finish.
    let run = replay(NESTED);
    assert!(open_approvals(&run).is_empty());
    for name in ["outer", "inner"] {
        assert_eq!(
            agent(&run, name).2.state,
            SubagentState::Completed,
            "{name}"
        );
    }
    assert_eq!(run.info.running_subagents, 0);
    assert!(run.info.background.is_empty());
}

/// Two turns in: the agent is asked something else while the subagent waits.
#[test]
fn another_turn_ending_leaves_a_background_subagents_prompt_open() {
    let result = |error: bool| {
        json!({"type": "result", "subtype": "success", "is_error": error, "result": "x"})
            .to_string()
    };
    let mut tr = Translator::new(0, || 0);
    let mut run = Run::default();
    replay_through(&mut tr, &mut run, NESTED, ASKS);
    // A turn that fails doesn't take the background with it either.
    for error in [false, true] {
        run.take(tr.send("How is it going?", &[], json!("How is it going?")));
        run.take(tr.line(&result(error)));
        assert_eq!(open_approvals(&run).len(), 1);
        assert_eq!(run.info.running_subagents, 2);
    }
    // Claude going away does.
    run.take(tr.exited(None));
    assert!(open_approvals(&run).is_empty());
    assert_eq!(run.info.running_subagents, 0);
}

#[test]
fn an_agent_whose_call_was_never_reported_gets_a_row() {
    let mut tr = Translator::new(0, || 0);
    let mut run = Run::default();
    replay_through(&mut tr, &mut run, NESTED, ASKS);
    let parent = agent(&run, "inner").2.task_id.clone().unwrap();
    let started = json!({
        "type": "system", "subtype": "task_started", "task_id": "deep", "tool_use_id": "toolu_deep",
        "parent_task_id": parent, "task_type": "local_agent", "description": "deepest",
        "subagent_type": "Explore", "prompt": "Look.", "is_backgrounded": false,
    });
    run.take(tr.line(&started.to_string()));
    let (_, call, s) = agent(&run, "deepest");
    assert!(s.is_running());
    assert_eq!(call.input["prompt"], "Look.");
    assert_eq!(run.info.running_subagents, 3);
}

#[test]
fn claudes_own_list_corrects_who_is_running() {
    let mut tr = Translator::new(0, || 0);
    let mut run = Run::default();
    // As far as the turn's end, with the subagent still at work.
    replay_through(&mut tr, &mut run, BACKGROUND, "\"type\":\"result\"");
    assert_eq!(run.info.running_subagents, 1);
    let task = run
        .tools()
        .iter()
        .find_map(|t| t.subagent.as_ref()?.task_id.clone())
        .unwrap();
    let list = |tasks: serde_json::Value| {
        json!({"type": "system", "subtype": "background_tasks_changed", "tasks": tasks}).to_string()
    };
    run.take(tr.line(&list(json!([]))));
    assert_eq!(run.info.running_subagents, 0);
    run.take(tr.line(&list(json!([{"task_id": task}]))));
    assert_eq!(run.info.running_subagents, 1);
}

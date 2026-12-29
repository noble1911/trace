use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use trace_peer::agents::AgentEntry;
use trace_peer::capabilities::ServerCapabilities;
use trace_peer::link::LinkError;

use super::*;

/// What a scripted machine does next.
#[allow(clippy::large_enum_variant)] // A few of them, in a test.
enum Step {
    Say(Event),
    HangUp,
}

#[derive(Default)]
struct Script {
    /// One per connection; none left means nothing answers.
    lines: VecDeque<VecDeque<Step>>,
    sent: Vec<Request>,
}

#[derive(Clone, Default)]
struct Machine(Arc<Mutex<Script>>);

struct FakeLink {
    machine: Machine,
    steps: VecDeque<Step>,
}

impl Connector for Machine {
    fn connect(&self, _: &str) -> Result<Box<dyn Link>, LinkError> {
        match self.0.lock().unwrap().lines.pop_front() {
            Some(steps) => Ok(Box::new(FakeLink {
                machine: self.clone(),
                steps,
            })),
            None => Err(LinkError::Unreachable("Nothing answered".into())),
        }
    }
}

impl Link for FakeLink {
    fn send(&mut self, request: &Request, _: Option<u64>) -> Result<(), LinkError> {
        self.machine.0.lock().unwrap().sent.push(request.clone());
        Ok(())
    }
    fn recv(&mut self, _: Duration) -> Result<Option<Event>, LinkError> {
        match self.steps.pop_front() {
            Some(Step::Say(e)) => Ok(Some(e)),
            _ => Err(LinkError::Lost("The server hung up.".into())),
        }
    }
    fn close(&mut self) {}
}

/// Writes down what it hears, and stops the line after `until` drops.
struct Notes {
    lines: Mutex<Vec<String>>,
    drops_left: Mutex<u32>,
    stop: Arc<Wake>,
}

impl Notes {
    fn note(&self, line: String) {
        self.lines.lock().unwrap().push(line);
    }
}

impl Sink for Notes {
    fn connecting(&self) {}
    fn connected(&self, machine: &str) {
        self.note(format!("connected {machine}"));
    }
    fn down(&self, why: &str) {
        self.note(format!("down {why}"));
        let mut left = self.drops_left.lock().unwrap();
        *left -= 1;
        if *left == 0 {
            self.stop.stop();
        }
    }
    fn agents(&self, agents: &[AgentEntry]) {
        self.note(format!("agents {}", agents.len()));
    }
    fn heard(&self, _: u64, _: u64) {}
    fn last_alert(&self) -> u64 {
        41
    }
    fn alert(&self, alert: Alert) {
        self.note(format!("alert {} {}", alert.seq, alert.title));
    }
    fn settled(&self, ids: &[String]) {
        self.note(format!("settled {}", ids.join(",")));
    }
    fn chat(&self, event: &Event) {
        self.note(match event {
            Event::Chat { rows, .. } => format!("rows {}", rows.len()),
            Event::Transcript { items, .. } => format!("items {}", items.len()),
            Event::Attached { cols, rows, .. } => format!("attached {cols}x{rows}"),
            Event::Screen { cols, rows, .. } => format!("screen {cols}x{rows}"),
            Event::Output { seq, .. } => format!("output {seq}"),
            other => format!("{other:?}"),
        });
    }
}

fn welcome() -> Step {
    Step::Say(Event::Welcome {
        capabilities: ServerCapabilities::new("box", vec![], vec![]),
    })
}

fn agent(id: &str, light: &str) -> AgentEntry {
    AgentEntry {
        workspace_id: id.into(),
        light: light.into(),
        ..AgentEntry::default()
    }
}

fn run(lines: Vec<Vec<Step>>, drops: u32) -> (Vec<String>, Vec<Request>) {
    run_with(lines, drops, &Asks::default())
}

fn run_with(lines: Vec<Vec<Step>>, drops: u32, asks: &Asks) -> (Vec<String>, Vec<Request>) {
    let machine = Machine::default();
    machine.0.lock().unwrap().lines = lines.into_iter().map(VecDeque::from).collect();
    let stop = Arc::new(Wake::default());
    let notes = Notes {
        lines: Mutex::default(),
        drops_left: Mutex::new(drops),
        stop: stop.clone(),
    };
    let peer = Peer {
        id: "m1".into(),
        name: "box".into(),
        address: "100.64.0.1:47821".into(),
        token: "t".into(),
    };
    keep(&machine, &peer, &notes, asks, &stop);
    let sent = std::mem::take(&mut machine.0.lock().unwrap().sent);
    (notes.lines.into_inner().unwrap(), sent)
}

#[test]
fn a_dropped_line_is_opened_again() {
    let agents = Step::Say(Event::Agents {
        agents: vec![agent("a", "ready")],
    });
    let (heard, sent) = run(
        vec![
            vec![welcome(), Step::HangUp],
            vec![welcome(), agents, Step::HangUp],
        ],
        2,
    );
    assert_eq!(heard.iter().filter(|l| *l == "connected box").count(), 2);
    assert!(heard.contains(&"agents 1".to_string()));
    let hellos = sent
        .iter()
        .filter(|r| matches!(r, Request::Hello { .. }))
        .count();
    assert_eq!(hellos, 2);
}

#[test]
fn a_machine_sends_its_agents_and_only_the_alerts_not_seen() {
    let (heard, sent) = run(
        vec![vec![
            welcome(),
            Step::Say(Event::Agents {
                agents: vec![agent("a", "attention"), agent("b", "stopped")],
            }),
            Step::Say(Event::Alert(Alert {
                seq: 42,
                at: 1,
                workspace_id: "a".into(),
                title: "Fix it".into(),
                needs_you: true,
                kind: None,
                text: String::new(),
            })),
            Step::HangUp,
        ]],
        1,
    );
    assert_eq!(
        heard,
        [
            "connected box",
            "settled b",
            "agents 2",
            "alert 42 Fix it",
            "down The server hung up."
        ]
    );
    assert!(sent.contains(&Request::Alerts { since: 41 }));
    assert!(sent.contains(&Request::Agents));
}

#[test]
fn rows_reach_the_screen_and_a_refusal_ends_the_line() {
    let (heard, _) = run(
        vec![vec![
            welcome(),
            Step::Say(Event::Chat {
                id: Some(9),
                workspace_id: "a".into(),
                rows: vec![serde_json::json!({}), serde_json::json!({})],
                reset: true,
                more: Some(false),
            }),
            Step::Say(Event::Refused {
                reason: "It isn't paired any more.".into(),
            }),
        ]],
        1,
    );
    assert_eq!(
        heard,
        ["connected box", "rows 2", "down It isn't paired any more."]
    );
}

#[test]
fn a_terminals_screen_and_transcript_reach_the_screen_in_order() {
    let workspace_id = || "a".to_string();
    let (heard, _) = run(
        vec![vec![
            welcome(),
            Step::Say(Event::Attached {
                id: Some(1),
                workspace_id: workspace_id(),
                reset: false,
                cols: 120,
                rows: 40,
            }),
            Step::Say(Event::Output {
                workspace_id: workspace_id(),
                seq: 3,
                data: "eA==".into(),
            }),
            Step::Say(Event::Screen {
                workspace_id: workspace_id(),
                cols: 90,
                rows: 30,
                fresh: false,
            }),
            Step::Say(Event::Transcript {
                id: None,
                workspace_id: workspace_id(),
                items: vec![serde_json::json!({})],
                reset: false,
                older: false,
                more: None,
            }),
            Step::Say(Event::Turn {
                workspace_id: workspace_id(),
                event: "stop".into(),
                background_tasks: 0,
                notification_type: None,
                message: None,
                last_message: None,
            }),
            Step::HangUp,
        ]],
        1,
    );
    assert_eq!(
        heard[1..5],
        ["attached 120x40", "output 3", "screen 90x30", "items 1"]
    );
    assert_eq!(heard.len(), 6, "a turn isn't a screen's: {heard:?}");
}

#[test]
fn what_was_asked_is_told_when_the_line_drops() {
    let asks = Asks::default();
    asks.open();
    let told = asks
        .ask(Request::Stop {
            workspace_id: "a".into(),
        })
        .unwrap();
    let (_, sent) = run_with(vec![vec![welcome(), Step::HangUp]], 1, &asks);
    assert!(sent.iter().any(|r| matches!(r, Request::Stop { .. })));
    assert!(told.recv().unwrap().is_err());
}

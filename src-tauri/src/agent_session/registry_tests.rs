use super::*;
use crate::agent_session::journal::Answer;
use crate::agent_session::SessionInfo;
use crate::agent_session::UserMessage;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

struct Fake(Arc<AtomicBool>);

impl AgentAdapter for Fake {
    fn send(&mut self, _: UserMessage) -> Result<(), String> {
        Ok(())
    }
    fn answer(&mut self, _: &str, _: Answer) -> Result<(), String> {
        Ok(())
    }
    fn interrupt(&mut self) -> Result<(), String> {
        Ok(())
    }
    fn stop(&mut self) {
        self.0.store(true, Ordering::SeqCst);
    }
}

fn start(agents: &ChatAgents) -> u64 {
    match agents.begin("ws").unwrap() {
        Begin::Start(i) => i,
        Begin::Already => panic!("already"),
    }
}

#[test]
fn stopping_holds_the_workspace_until_the_process_ends() {
    let agents = ChatAgents::default();
    let stopped = Arc::new(AtomicBool::new(false));
    let i = start(&agents);
    assert!(matches!(agents.begin("ws"), Ok(Begin::Already)));
    agents.register("ws", i, Box::new(Fake(stopped.clone())));
    agents.stop("ws");
    assert!(stopped.load(Ordering::SeqCst));
    assert!(agents.is_running("ws"));
    assert!(agents.begin("ws").is_err());
    agents.ended("ws", i);
    assert!(!agents.is_running("ws"));
    start(&agents);
}

#[test]
fn a_stop_during_the_start_stops_the_agent_once_its_up() {
    let agents = ChatAgents::default();
    let stopped = Arc::new(AtomicBool::new(false));
    let i = start(&agents);
    agents.stop("ws");
    agents.register("ws", i, Box::new(Fake(stopped.clone())));
    assert!(stopped.load(Ordering::SeqCst));
    assert!(agents.with("ws", |_| Ok(())).is_err());
    agents.ended("ws", i);
    assert!(!agents.is_running("ws"));
}

#[test]
fn an_early_exit_or_a_failed_start_frees_the_workspace() {
    let agents = ChatAgents::default();
    let i = start(&agents);
    agents.ended("ws", i);
    agents.register("ws", i, Box::new(Fake(Arc::default())));
    assert!(!agents.is_running("ws"));
    let j = start(&agents);
    agents.abandon("ws", j);
    assert!(!agents.is_running("ws"));
}

fn wake_spec() -> AgentLaunch {
    AgentLaunch {
        workspace_id: "ws".into(),
        cwd: "/tmp".into(),
        cli: "claude".into(),
        model: None,
        provider: None,
        extra_args: Vec::new(),
        started_at: 0,
        pid: None,
        born: None,
        owner: None,
        busy: false,
        transport: Default::default(),
    }
}

#[test]
fn an_idle_agent_sleeps_and_stays_the_workspaces_until_woken() {
    let agents = ChatAgents::default();
    let stopped = Arc::new(AtomicBool::new(false));
    let i = start(&agents);
    agents.register("ws", i, Box::new(Fake(stopped.clone())));
    assert!(agents.hibernate("ws", wake_spec()));
    assert!(stopped.load(Ordering::SeqCst));
    // Falling asleep: a message waits, a new start is refused.
    assert!(matches!(agents.waking("ws"), Waking::Wait));
    assert!(agents.begin("ws").is_err());
    assert_eq!(agents.ended("ws", i), Ended::Asleep);
    // Dormant: still listed, but no process to keep the machine up for.
    assert!(agents.is_running("ws"));
    assert_eq!(agents.awake_count(), 0);
    assert!(matches!(agents.waking("ws"), Waking::Wake(_)));
    // Waking it is a start on the same workspace.
    let j = start(&agents);
    assert_ne!(i, j);
    agents.register("ws", j, Box::new(Fake(Arc::default())));
    assert!(matches!(agents.waking("ws"), Waking::Ready));
    assert!(agents.with("ws", |_| Ok(())).is_ok());
}

#[test]
fn an_agent_at_work_isnt_put_to_sleep() {
    let agents = ChatAgents::default();
    let stopped = Arc::new(AtomicBool::new(false));
    let i = start(&agents);
    agents.register("ws", i, Box::new(Fake(stopped.clone())));
    agents.note_info(
        "ws",
        SessionInfo {
            running_subagents: 1,
            ..SessionInfo::default()
        },
    );
    assert!(!agents.hibernate("ws", wake_spec()));
    // Nor one with a shell left running: it would die with the process.
    let shell = crate::agent_session::BackgroundTask {
        task_id: "b1".into(),
        kind: crate::agent_session::TaskKind::Shell,
        description: "npm run dev".into(),
        started_at: 0,
        call_id: None,
    };
    agents.note_info(
        "ws",
        SessionInfo {
            background: vec![shell],
            ..SessionInfo::default()
        },
    );
    assert!(!agents.hibernate("ws", wake_spec()));
    assert!(!stopped.load(Ordering::SeqCst));
    assert!(agents.with("ws", |_| Ok(())).is_ok());
}

#[test]
fn stopping_a_sleeping_agent_frees_the_workspace() {
    let agents = ChatAgents::default();
    let i = start(&agents);
    agents.register("ws", i, Box::new(Fake(Arc::default())));
    agents.hibernate("ws", wake_spec());
    // Stopped while falling asleep: its process ending frees the workspace.
    assert!(!agents.stop("ws"));
    assert_eq!(agents.ended("ws", i), Ended::Gone);
    assert!(!agents.is_running("ws"));
    // Stopped while dormant: gone at once, reported by the caller.
    let j = start(&agents);
    agents.register("ws", j, Box::new(Fake(Arc::default())));
    agents.hibernate("ws", wake_spec());
    agents.ended("ws", j);
    assert!(agents.stop("ws"));
    assert!(!agents.is_running("ws"));
}

#[test]
fn only_an_agent_thats_asleep_is_ended_for_a_finished_ticket() {
    let agents = ChatAgents::default();
    let stopped = Arc::new(AtomicBool::new(false));
    let i = start(&agents);
    agents.register("ws", i, Box::new(Fake(stopped.clone())));
    // Awake: it may be at work, whatever its ticket says.
    assert!(agents.dormant().is_empty());
    assert!(!agents.end_dormant("ws"));
    assert!(!stopped.load(Ordering::SeqCst));
    // Falling asleep: its process is still going.
    agents.hibernate("ws", wake_spec());
    assert!(!agents.end_dormant("ws"));
    agents.ended("ws", i);
    assert_eq!(agents.dormant(), ["ws"]);
    assert!(agents.end_dormant("ws"));
    assert!(!agents.is_running("ws"));
    assert!(!agents.end_dormant("ws"));
}

use super::super::tests::launch;
use super::*;

const US: ProcessRef = ProcessRef {
    pid: 1,
    born: Some(100),
};
const OTHER_TRACE: ProcessRef = ProcessRef {
    pid: 2,
    born: Some(50),
};
const AGENT: ProcessRef = ProcessRef {
    pid: 3,
    born: Some(60),
};

fn agent(owner: Option<ProcessRef>) -> AgentLaunch {
    let mut a = launch("claude", true);
    a.pid = Some(AGENT.pid);
    a.born = AGENT.born;
    a.owner = owner;
    a
}

fn held(a: &AgentLaunch, running: &[ProcessRef]) -> Holder {
    holder(a, US, |p| running.contains(p))
}

#[test]
fn an_agent_whose_trace_is_gone_is_an_orphan() {
    assert_eq!(
        held(&agent(Some(OTHER_TRACE)), &[US, AGENT]),
        Holder::Orphan
    );
}

#[test]
fn an_agent_whose_trace_is_running_is_left_alone() {
    let running = [US, OTHER_TRACE, AGENT];
    assert_eq!(held(&agent(Some(OTHER_TRACE)), &running), Holder::Another);
    assert_eq!(held(&agent(Some(US)), &running), Holder::Us);
}

#[test]
fn an_ended_agent_is_nobodys() {
    assert_eq!(held(&agent(Some(OTHER_TRACE)), &[US]), Holder::Nobody);
}

/// Its pid now belongs to a process that started at another time.
#[test]
fn a_reused_pid_is_not_the_agent() {
    let stranger = ProcessRef {
        born: Some(999),
        ..AGENT
    };
    assert_eq!(
        held(&agent(Some(OTHER_TRACE)), &[US, stranger]),
        Holder::Nobody
    );
}

/// Entries from before owners and start times were recorded: never ended, since
/// it can't be shown whose they are.
#[test]
fn an_agent_that_cant_be_placed_is_never_an_orphan() {
    assert_eq!(held(&agent(None), &[US, AGENT]), Holder::Another);
    let mut a = agent(Some(OTHER_TRACE));
    a.born = None;
    let process = ProcessRef {
        born: None,
        ..AGENT
    };
    assert_eq!(held(&a, &[US, process]), Holder::Another);
}

/// A real leftover: a live process whose recorded trace doesn't exist.
#[test]
fn a_leftover_process_is_ended_so_its_workspace_can_start() {
    let mut child = crate::platform::test_process::slow()
        .stdout(std::process::Stdio::null())
        .spawn()
        .unwrap();
    let process = ProcessRef::of(child.id());
    assert!(process.born.is_some() && process.is_running());
    let mut a = agent(Some(ProcessRef {
        pid: std::process::id(),
        born: Some(1),
    }));
    a.pid = Some(process.pid);
    a.born = process.born;
    // Reap it as it ends: a zombie of ours would still count as alive.
    let reaper = std::thread::spawn(move || child.wait().unwrap());
    let started = std::time::Instant::now();
    check_free(&a).unwrap();
    assert!(!reaper.join().unwrap().success());
    assert!(started.elapsed() < std::time::Duration::from_secs(4));
}

#[test]
fn a_live_agent_of_another_trace_refuses_a_second_start() {
    // This process stands in for an agent nobody can place.
    let mut a = agent(None);
    a.pid = Some(std::process::id());
    a.born = None;
    assert!(check_free(&a).unwrap_err().contains("already running"));
}

use std::sync::mpsc::{channel, Receiver};
use std::sync::Arc;

use serde_json::json;

use super::super::testing::FakeBackend;
use super::*;
use crate::execution::peer::backend::Requester;
use crate::execution::peer::protocol::{Alert, Envelope};

fn phone() -> (Handler, Arc<FakeBackend>, Receiver<Event>) {
    let backend = Arc::new(FakeBackend::default());
    let (tx, rx) = channel();
    let handler = Handler::new(backend.clone(), Requester::default(), tx).for_phone();
    (handler, backend, rx)
}

fn ask(h: &mut Handler, request: Request) -> Vec<Event> {
    h.handle(Envelope {
        id: Some(7),
        request,
    })
}

fn open(h: &mut Handler) -> Vec<Event> {
    ask(
        h,
        Request::OpenChat {
            workspace_id: "ws1".into(),
            limit: 2,
        },
    )
}

fn row(id: &str, revision: u64, streaming: bool) -> Event {
    Event::Chat {
        id: None,
        workspace_id: "ws1".into(),
        rows: vec![json!({ "id": id, "revision": revision, "body": { "streaming": streaming } })],
        reset: false,
        more: None,
    }
}

fn alert() -> Event {
    Event::Alert(Alert {
        seq: 1,
        at: 1,
        workspace_id: "ws1".into(),
        title: "T".into(),
        needs_you: true,
        kind: None,
        text: String::new(),
    })
}

#[test]
fn a_chat_opens_on_its_last_rows_and_scrolls_back() {
    let (mut h, _, _) = phone();
    assert!(h.live(row("x", 1, false)).is_none(), "not open yet");
    let out = open(&mut h);
    let [Event::Chat {
        id: Some(7),
        rows,
        reset: true,
        more: Some(true),
        ..
    }, Event::ChatInfo { info, .. }] = &out[..]
    else {
        panic!("{out:?}");
    };
    assert_eq!((rows.len(), &rows[0]["seq"]), (2, &json!(4)));
    assert_eq!(info["busy"], true);
    let before = ask(
        &mut h,
        Request::ChatBefore {
            workspace_id: "ws1".into(),
            before_seq: 4,
            limit: 10,
        },
    );
    assert!(
        matches!(&before[..], [Event::Chat { rows, reset: false, more: Some(false), .. }] if rows.len() == 3)
    );
    assert!(h.live(row("x", 1, false)).is_some());
    ask(
        &mut h,
        Request::CloseChat {
            workspace_id: "ws1".into(),
        },
    );
    assert!(h.live(row("x", 2, false)).is_none());
}

#[test]
fn a_reply_being_written_is_sent_in_steps_and_finished_at_once() {
    let (mut h, _, _) = phone();
    open(&mut h);
    let revision = |out: &[Event]| match out {
        [Event::Chat { rows, .. }] => rows[0]["revision"].as_u64(),
        _ => None,
    };
    assert!(h.live(row("a", 1, true)).is_none());
    assert!(h.live(row("a", 2, true)).is_none());
    assert_eq!(revision(&h.due()), Some(2), "only the newest text");
    assert!(h.live(row("a", 3, true)).is_none());
    assert!(h.due().is_empty(), "too soon for another");
    let done = h.live(row("a", 4, false)).expect("the finished row");
    assert_eq!(revision(&[done]), Some(4));
    std::thread::sleep(STREAM_EVERY);
    assert!(h.due().is_empty(), "the older text never follows it");
}

#[test]
fn agents_and_alerts_come_only_once_asked_for() {
    let (mut h, backend, _) = phone();
    let gone = Event::AgentGone {
        workspace_id: "ws1".into(),
    };
    assert!(h.live(gone.clone()).is_none() && h.live(alert()).is_none());
    assert!(matches!(
        &ask(&mut h, Request::Agents)[..],
        [Event::Agents { .. }]
    ));
    assert!(ask(&mut h, Request::Alerts { since: 5 }).is_empty());
    assert_eq!(backend.calls(), ["missed 5"]);
    assert!(h.live(gone).is_some() && h.live(alert()).is_some());
}

#[test]
fn an_action_answers_when_its_done_or_says_why_not() {
    let (mut h, backend, late) = phone();
    let wait = Duration::from_secs(5);
    let send = |text: &str| Request::Send {
        workspace_id: "ws1".into(),
        text: text.into(),
    };
    assert!(ask(&mut h, send("go on")).is_empty());
    assert_eq!(late.recv_timeout(wait), Ok(Event::Done { id: 7 }));
    ask(
        &mut h,
        Request::Stop {
            workspace_id: "ws1".into(),
        },
    );
    assert!(matches!(
        late.recv_timeout(wait),
        Ok(Event::Error { id: Some(7), .. })
    ));
    assert!(matches!(
        &ask(&mut h, send("  "))[..],
        [Event::Error { .. }]
    ));
    assert_eq!(backend.calls().len(), 2);
}

#[test]
fn the_terminal_tabs_shell_is_never_a_phones_to_drive() {
    let (mut h, backend, _) = phone();
    let out = ask(
        &mut h,
        Request::Send {
            workspace_id: "term:ws1".into(),
            text: "rm".into(),
        },
    );
    assert!(matches!(&out[..], [Event::Error { .. }]));
    assert!(backend.calls().is_empty());
}

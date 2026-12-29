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
    let handler = Handler::new(backend.clone(), Requester::default(), tx).for_phone("phone-1");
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

fn transcript(limit: u32) -> Request {
    Request::OpenTranscript {
        workspace_id: "ws1".into(),
        limit,
    }
}

/// The ids in a transcript event, and whether it replaces, precedes and has more before it.
fn read(events: &[Event]) -> (Vec<&str>, bool, bool, Option<bool>) {
    let [Event::Transcript {
        items,
        reset,
        older,
        more,
        ..
    }] = events
    else {
        panic!("{events:?}");
    };
    let ids = items.iter().filter_map(|i| i["id"].as_str()).collect();
    (ids, *reset, *older, *more)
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
        photos: Vec::new(),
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
            photos: Vec::new(),
        },
    );
    assert!(matches!(&out[..], [Event::Error { .. }]));
    assert!(backend.calls().is_empty());
}

#[test]
fn a_transcript_opens_on_its_end_scrolls_back_and_follows() {
    let (mut h, backend, _) = phone();
    for id in ["a", "b", "c"] {
        backend.say(id);
    }
    let out = ask(&mut h, transcript(2));
    assert!(matches!(&out[..], [Event::Transcript { id: Some(7), .. }]));
    assert_eq!(read(&out), (vec!["b", "c"], true, false, Some(true)));
    let back = ask(
        &mut h,
        Request::TranscriptBefore {
            workspace_id: "ws1".into(),
            before_id: "b".into(),
            limit: 9,
        },
    );
    assert_eq!(read(&back), (vec!["a"], false, true, Some(false)));

    assert!(h.due().is_empty(), "nothing new");
    backend.say("d");
    assert!(h.due().is_empty(), "looked a moment ago");
    std::thread::sleep(Duration::from_millis(1050));
    assert_eq!(read(&h.due()), (vec!["d"], false, false, None));

    ask(
        &mut h,
        Request::CloseTranscript {
            workspace_id: "ws1".into(),
        },
    );
    backend.say("e");
    std::thread::sleep(Duration::from_millis(1050));
    assert!(h.due().is_empty(), "closed");
}

#[test]
fn a_transcript_fills_in_when_it_starts_and_starts_over_when_cleared() {
    let (mut h, backend, _) = phone();
    let out = ask(&mut h, transcript(5));
    assert_eq!(read(&out), (vec![], true, false, Some(false)));
    backend.say("a");
    assert_eq!(read(&h.due()).0, ["a"]);
    *backend.said.lock() = ("another".into(), Vec::new());
    backend.say("z");
    std::thread::sleep(Duration::from_millis(1050));
    assert_eq!(read(&h.due()), (vec!["z"], true, false, Some(false)));
}

#[test]
fn a_phone_follows_a_screen_at_its_own_size_and_never_resizes_it() {
    let (mut h, backend, _) = phone();
    let screen = |fresh| Event::Screen {
        workspace_id: "ws1".into(),
        cols: 90,
        rows: 20,
        fresh,
    };
    let output = |seq| Event::Output {
        workspace_id: "ws1".into(),
        seq,
        data: "eA==".into(),
    };
    assert!(h.live(screen(false)).is_none(), "not open yet");
    let out = ask(
        &mut h,
        Request::Attach {
            workspace_id: "ws1".into(),
            from_seq: 0,
        },
    );
    // The two writes in its history, as one.
    assert!(matches!(
        &out[..],
        [Event::Attached { id: Some(7), cols: 100, rows: 30, .. }, Event::Output { seq: 2, data, .. }]
            if data == "YWI="
    ));
    assert!(h.live(output(2)).is_none());
    assert!(h.live(screen(false)).is_some());
    assert!(h.live(output(1)).is_none(), "the same run");
    assert!(h.live(screen(true)).is_some());
    assert!(h.live(output(1)).is_some(), "a new one");
    let refused = ask(
        &mut h,
        Request::Resize {
            workspace_id: "ws1".into(),
            cols: 40,
            rows: 60,
        },
    );
    assert!(matches!(&refused[..], [Event::Error { .. }]));
    assert_eq!(backend.calls(), ["replay ws1 0"]);
}

#[test]
fn photos_go_with_the_message_that_names_them() {
    let (mut h, backend, late) = phone();
    let photo = |id: &str, data: &str| Request::Photo {
        workspace_id: "ws1".into(),
        photo_id: id.into(),
        data: data.into(),
    };
    let send = |photos: &[&str]| Request::Send {
        workspace_id: "ws1".into(),
        text: String::new(),
        photos: photos.iter().map(|p| p.to_string()).collect(),
    };
    // The first bytes of a JPEG.
    assert_eq!(ask(&mut h, photo("a", "/9j/4A==")), [Event::Done { id: 7 }]);
    // Words, whatever the phone calls them.
    assert!(matches!(
        &ask(&mut h, photo("b", "aGVsbG8="))[..],
        [Event::Error { .. }]
    ));
    assert!(matches!(
        &ask(&mut h, send(&["a", "b"]))[..],
        [Event::Error { .. }]
    ));
    assert!(backend.calls().is_empty(), "nothing is sent without one");

    assert!(ask(&mut h, send(&["a"])).is_empty());
    assert_eq!(
        late.recv_timeout(Duration::from_secs(5)),
        Ok(Event::Done { id: 7 })
    );
    assert_eq!(
        backend.calls(),
        [
            "save 1 jpg",
            "act phone-1 ws1 Send { text: \"\", attachments: [\"/photo-1\"] }"
        ]
    );
}

#[test]
fn typing_in_a_terminal_is_noted_once_not_for_every_key() {
    let (mut h, backend, _) = phone();
    for ws in ["ws1", "ws1", "ws2"] {
        ask(
            &mut h,
            Request::Input {
                workspace_id: ws.into(),
                data: "Gw==".into(),
            },
        );
    }
    let calls = backend.calls();
    let typed: Vec<_> = calls.iter().filter(|c| c.starts_with("typed")).collect();
    assert_eq!(typed, ["typed phone-1 ws1", "typed phone-1 ws2"]);
}

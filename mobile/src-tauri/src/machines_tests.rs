use std::time::Duration;

use trace_peer::link::{Link, LinkError};
use trace_peer::protocol::{Event, Request};

use super::*;

/// A trace showing the code `aaa…`, whose key for this phone is `bbb…`.
struct Computer;

struct Line(Option<Event>);

impl Connector for Computer {
    fn connect(&self, _: &str) -> Result<Box<dyn Link>, LinkError> {
        Ok(Box::new(Line(None)))
    }
}

impl Link for Line {
    fn send(&mut self, request: &Request, _: Option<u64>) -> Result<(), LinkError> {
        self.0 = Some(match request {
            Request::Pair {
                code, client_name, ..
            } if *code == "a".repeat(64) && client_name == "Pixel" => Event::Paired {
                key: "b".repeat(64),
            },
            _ => Event::Refused {
                reason: "That code has been used.".into(),
            },
        });
        Ok(())
    }
    fn recv(&mut self, _: Duration) -> Result<Option<Event>, LinkError> {
        Ok(self.0.take())
    }
    fn close(&mut self) {}
}

fn pair(host: &str, digit: &str) -> Result<Machine, String> {
    let me = Me {
        name: "Pixel".into(),
        id: "device".into(),
    };
    let code = format!("trace-phone:{host}:47821/{}", digit.repeat(64));
    redeem(&Computer, &code, &me)
}

#[test]
fn a_scanned_code_becomes_a_machine_with_a_key_of_its_own() {
    let machine = pair("100.64.0.1", "a").expect("pairs");
    assert_eq!(machine.address, "100.64.0.1:47821");
    assert_eq!(machine.peer().token, "b".repeat(64));
}

#[test]
fn a_used_code_says_so_and_one_outside_the_tailnet_is_never_sent() {
    let why = pair("100.64.0.1", "c").err().expect("refused");
    assert_eq!(why, "That code has been used.");
    assert!(pair("192.168.1.5", "a").is_err());
}

#[test]
fn pairing_again_replaces_the_machine() {
    let mut list = Vec::new();
    add(&mut list, machine("100.64.0.1:47821".into(), "old".into()));
    add(&mut list, machine("100.64.0.2:47821".into(), "x".into()));
    add(&mut list, machine("100.64.0.1:47821".into(), "new".into()));
    assert_eq!(list.len(), 2);
    assert_eq!(list[1].peer().token, "new");
}

#[test]
fn a_saved_list_reads_back_and_a_missing_one_is_empty() {
    let dir = std::env::temp_dir().join(format!("trace-mobile-{}", std::process::id()));
    let file = dir.join("machines.json");
    assert!(load(&file).is_empty());
    save(&file, &[machine("100.64.0.1:47821".into(), "t".into())]).unwrap();
    assert_eq!(load(&file)[0].address, "100.64.0.1:47821");
    let id = device_id(&dir.join("device")).unwrap();
    assert_eq!(device_id(&dir.join("device")).unwrap(), id);
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn a_list_saved_before_alerts_were_numbered_still_reads() {
    let old = r#"[{"address":"100.64.0.1:47821","name":"box","token":"t"}]"#;
    let list: Vec<Machine> = serde_json::from_str(old).unwrap();
    assert_eq!(list[0].last_alert, 0);
    assert_eq!(list[0].last_seen, None);
}

#[test]
fn when_a_machine_was_seen_is_saved_now_and_then_and_when_it_goes() {
    let mut machine = machine("100.64.0.1:47821".into(), "t".into());
    assert!(machine.seen(1_000, false));
    assert!(!machine.seen(31_000, false));
    assert!(machine.seen(31_000, true));
    assert!(!machine.seen(31_000, true));
    assert!(machine.seen(31_000 + SEEN_EVERY, false));
    assert_eq!(machine.last_seen, Some(31_000 + SEEN_EVERY));
}

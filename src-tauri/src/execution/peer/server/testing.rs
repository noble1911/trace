//! A `Backend` that does nothing real, for testing the server and its handler.

use parking_lot::Mutex;

use crate::claude::transcript::{TranscriptItem, TranscriptPage};
use crate::execution::peer::backend::{
    Access, Backend, NewPhone, PhoneBackend, Replay, SpawnRequest,
};
use crate::execution::peer::capabilities::{RepoSummary, ServerCapabilities};
use crate::execution::peer::pairing;
use crate::execution::peer::phones::chat::{page, Page};
use crate::execution::peer::phones::photos::Photo;
use crate::execution::peer::phones::relay::Action;
use crate::execution::peer::protocol::{Alert, RemoteSession};
use trace_peer::agents::AgentEntry;

/// 64 hex digits, the shape `pairing` makes.
pub const TOKEN: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
/// The right shape, the wrong value.
pub const WRONG_TOKEN: &str = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

/// The one-use code on show, and the key it's traded for.
pub const PHONE_CODE: &str = "1111111111111111111111111111111111111111111111111111111111111111";
pub const PHONE_KEY: &str = "2222222222222222222222222222222222222222222222222222222222222222";

#[derive(Default)]
pub struct FakeBackend {
    /// What happened, as `verb workspace detail`.
    pub calls: Mutex<Vec<String>>,
    /// Set by [`FakeBackend::rotate`]; the server's token is TOKEN until then.
    pub rotated: Mutex<Option<String>>,
    /// Whether the phone was removed.
    pub phone_removed: Mutex<bool>,
    /// ws1's conversation: which one it is, and what's been said.
    pub said: Mutex<(String, Vec<TranscriptItem>)>,
}

impl FakeBackend {
    /// As `peer_rotate_token` does: from now on the token is another one.
    pub fn rotate(&self) {
        *self.rotated.lock() = Some(WRONG_TOKEN.to_string());
    }

    /// Say something in ws1's conversation.
    pub fn say(&self, id: &str) {
        self.said.lock().1.push(TranscriptItem::Notice {
            id: id.into(),
            text: String::new(),
        });
    }

    fn note(&self, line: String) {
        self.calls.lock().push(line);
    }

    pub fn calls(&self) -> Vec<String> {
        self.calls.lock().clone()
    }
}

impl Backend for FakeBackend {
    fn access(&self, token: &str) -> Result<Access, String> {
        let current = self.rotated.lock().clone();
        if pairing::accepts(current.as_deref().unwrap_or(TOKEN), token) {
            Ok(Access::Computer)
        } else if token == PHONE_KEY && !*self.phone_removed.lock() {
            Ok(Access::Phone("phone-1".into()))
        } else {
            Err("wrong pairing token".into())
        }
    }

    fn capabilities(&self) -> ServerCapabilities {
        ServerCapabilities::new(
            "test-box",
            vec!["claude".into()],
            vec![RepoSummary {
                name: "acme/widgets".into(),
                remote: Some("github.com/acme/widgets".into()),
            }],
        )
    }

    fn sessions(&self) -> Vec<RemoteSession> {
        self.note("list".into());
        vec![RemoteSession {
            workspace_id: "ws1".into(),
            title: Some("Fix it".into()),
            busy: false,
        }]
    }

    fn spawn(&self, r: SpawnRequest) -> Result<String, String> {
        self.note(format!("spawn {} {} {:?}", r.repo, r.cli, r.prompt));
        self.note(format!("from {} {}", r.from.address, r.from.name));
        if r.repo == "acme/widgets" {
            Ok("ws-new".into())
        } else {
            Err("That repo isn't on this trace.".into())
        }
    }

    fn replay(&self, workspace_id: &str, from_seq: u64) -> Option<Replay> {
        self.note(format!("replay {workspace_id} {from_seq}"));
        (workspace_id == "ws1").then(|| Replay {
            reset: false,
            cols: 100,
            rows: 30,
            chunks: vec![(1, "YQ==".into()), (2, "Yg==".into())],
            last_seq: 2,
        })
    }

    fn input(&self, workspace_id: &str, data: &[u8]) -> Result<(), String> {
        self.note(format!(
            "input {workspace_id} {}",
            String::from_utf8_lossy(data)
        ));
        Ok(())
    }

    fn resize(&self, workspace_id: &str, cols: u16, rows: u16) -> Result<(), String> {
        self.note(format!("resize {workspace_id} {cols}x{rows}"));
        Ok(())
    }

    fn stop(&self, workspace_id: &str) -> Result<(), String> {
        self.note(format!("stop {workspace_id}"));
        Ok(())
    }
}

impl PhoneBackend for FakeBackend {
    fn pair_phone(&self, phone: NewPhone) -> Result<String, String> {
        self.note(format!("pair {} {}", phone.device_id, phone.name));
        if phone.code == PHONE_CODE {
            Ok(PHONE_KEY.into())
        } else {
            Err("That code has been used.".into())
        }
    }

    fn phone_here(&self, id: &str, open: bool) {
        self.note(format!("here {id} {open}"));
    }

    fn agents(&self) -> Option<Vec<AgentEntry>> {
        Some(vec![AgentEntry {
            workspace_id: "ws1".into(),
            ..AgentEntry::default()
        }])
    }

    fn missed_alerts(&self, since: u64) -> Vec<Alert> {
        self.note(format!("missed {since}"));
        Vec::new()
    }

    fn chat(&self, workspace_id: &str, before: Option<u64>, limit: usize) -> Result<Page, String> {
        if workspace_id != "ws1" {
            return Err("No such agent.".into());
        }
        let rows: Vec<_> = (1..=5u64)
            .map(|seq| serde_json::json!({ "id": format!("r{seq}"), "seq": seq }))
            .collect();
        Ok(page(
            &rows,
            |r| r["seq"].as_u64().unwrap_or(0),
            before,
            limit,
        ))
    }

    fn chat_info(&self, _workspace_id: &str) -> Option<serde_json::Value> {
        Some(serde_json::json!({ "busy": true }))
    }

    fn transcript(
        &self,
        _workspace_id: &str,
        session: Option<&str>,
        offset: u64,
    ) -> Result<Option<TranscriptPage>, String> {
        let (name, items) = self.said.lock().clone();
        if items.is_empty() {
            return Ok(None);
        }
        let reset = session != Some(&name);
        let from = if reset { 0 } else { offset as usize };
        Ok(Some(TranscriptPage {
            session_id: name,
            offset: items.len() as u64,
            reset,
            items: items[from..].to_vec(),
        }))
    }

    fn save_photo(&self, photo: &Photo, n: usize) -> Result<String, String> {
        self.note(format!("save {n} {}", photo.extension));
        Ok(format!("/photo-{n}"))
    }

    fn typed(&self, phone: &str, workspace_id: &str) {
        self.note(format!("typed {phone} {workspace_id}"));
    }

    fn act(
        &self,
        phone: &str,
        workspace_id: &str,
        action: Action,
    ) -> Result<serde_json::Value, String> {
        self.note(format!("act {phone} {workspace_id} {action:?}"));
        if action == Action::Stop {
            return Err("It didn't stop.".into());
        }
        Ok(serde_json::Value::Null)
    }
}

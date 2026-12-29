//! This trace as a phone's backend: pairing it, and showing and driving every agent.

use tauri::Emitter;

use super::app_backend::AppBackend;
use super::backend::{NewPhone, PhoneBackend};
use super::phones::chat::{page, Page};
use super::phones::photos::Photo;
use super::phones::relay::Action;
use super::phones::{keys, now_ms};
use super::protocol::Alert;
use super::settings;
use crate::activity::{record, ActivityInput, ActivityKind, Actor};
use crate::agent_session::{attachments, runtime};
use crate::claude::transcript::TranscriptPage;
use crate::commands::transcript::{conversation_file, read_file};
use trace_peer::agents::AgentEntry;

/// A phone paired, connected, left or was removed: Settings reads them again.
pub const PHONES_CHANGED: &str = "phones-changed";
/// A phone asked for something the window does (`phones::relay::Asked`).
const PHONE_ACTION: &str = "phone-action";

impl PhoneBackend for AppBackend {
    fn pair_phone(&self, phone: NewPhone) -> Result<String, String> {
        let code_works = settings::phones_enabled()
            && self
                .state()
                .phones
                .code
                .redeem(&phone.code, std::time::Instant::now());
        if !code_works {
            return Err(
                "That code has been used or is out of date. Show a new one on the computer."
                    .to_string(),
            );
        }
        let key = keys::add(&phone.device_id, &phone.name, now_ms())?;
        let _ = self.app.emit(PHONES_CHANGED, ());
        Ok(key)
    }

    fn phone_here(&self, id: &str, open: bool) {
        self.state().phones.here(id, open);
        if let Err(e) = keys::seen(id, now_ms()) {
            eprintln!("trace: {e}");
        }
        let _ = self.app.emit(PHONES_CHANGED, ());
    }

    fn agents(&self) -> Option<Vec<AgentEntry>> {
        self.state().phones.roster.agents()
    }

    fn missed_alerts(&self, since: u64) -> Vec<Alert> {
        self.state().phones.roster.missed(since)
    }

    fn chat(&self, workspace_id: &str, before: Option<u64>, limit: usize) -> Result<Page, String> {
        let running = runtime::is_running(&self.state(), workspace_id);
        let rows = runtime::load(workspace_id, running)?;
        Ok(page(&rows, |r| r.seq, before, limit))
    }

    fn chat_info(&self, workspace_id: &str) -> Option<serde_json::Value> {
        let info = self.state().chat_agents.info(workspace_id)?;
        serde_json::to_value(info).ok()
    }

    fn transcript(
        &self,
        workspace_id: &str,
        session: Option<&str>,
        offset: u64,
    ) -> Result<Option<TranscriptPage>, String> {
        match conversation_file(&self.state(), workspace_id) {
            Some(path) => read_file(&path, session, offset),
            None => Ok(None),
        }
    }

    fn save_photo(&self, photo: &Photo, n: usize) -> Result<String, String> {
        attachments::save(&format!("photo-{n}.{}", photo.extension), &photo.bytes)
    }

    fn typed(&self, phone: &str, workspace_id: &str) {
        let input = ActivityInput {
            workspace_id: Some(workspace_id.to_string()),
            data: serde_json::json!({ "phone": keys::name_of(phone) }),
            ..ActivityInput::new(
                ActivityKind::AgentMessaged,
                Actor::User,
                "typed in its terminal",
            )
        };
        record(&self.app, input);
    }

    fn act(
        &self,
        phone: &str,
        workspace_id: &str,
        action: Action,
    ) -> Result<serde_json::Value, String> {
        self.state()
            .phones
            .relay
            .ask(&keys::name_of(phone), workspace_id, action, |asked| {
                self.app
                    .emit(PHONE_ACTION, asked)
                    .map_err(|e| format!("Couldn't reach trace's window: {e}"))
            })
    }
}

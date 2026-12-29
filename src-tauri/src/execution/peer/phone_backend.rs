//! This trace as a phone's backend: pairing it, and showing and driving every agent.

use tauri::Emitter;

use super::app_backend::AppBackend;
use super::backend::{NewPhone, PhoneBackend};
use super::phones::chat::{page, Page};
use super::phones::relay::Action;
use super::phones::{keys, now_ms};
use super::protocol::Alert;
use super::settings;
use crate::agent_session::runtime;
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

    fn act(&self, workspace_id: &str, action: Action) -> Result<serde_json::Value, String> {
        self.state()
            .phones
            .relay
            .ask(workspace_id, action, |asked| {
                self.app
                    .emit(PHONE_ACTION, asked)
                    .map_err(|e| format!("Couldn't reach trace's window: {e}"))
            })
    }
}

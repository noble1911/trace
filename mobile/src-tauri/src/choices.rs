//! Which alerts this phone wants: by sort, and by agent. Kept here rather than with the screens: an alert
//! arrives with no screen to ask.

use std::path::Path;

use serde::{Deserialize, Serialize};
use trace_peer::protocol::{Alert, AlertKind};

use crate::machines;
use crate::shown::AgentRef;

/// On until it's turned off, so a sort added later starts on.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct Choices {
    pub permission: bool,
    /// Questions, and anything else an agent waits for.
    pub question: bool,
    pub plan: bool,
    pub finished: bool,
    pub still_running: bool,
    /// Agents whose alerts are all off.
    pub muted: Vec<AgentRef>,
}

impl Default for Choices {
    fn default() -> Self {
        Self {
            permission: true,
            question: true,
            plan: true,
            finished: true,
            still_running: true,
            muted: Vec::new(),
        }
    }
}

impl Choices {
    pub fn load(file: &Path) -> Self {
        std::fs::read(file)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default()
    }

    pub fn save(&self, file: &Path) -> Result<(), String> {
        machines::write(file, self)
    }

    pub fn is_muted(&self, agent: &AgentRef) -> bool {
        self.muted.contains(agent)
    }

    pub fn mute(&mut self, agent: AgentRef, on: bool) {
        self.muted.retain(|m| *m != agent);
        if on {
            self.muted.push(agent);
        }
    }

    /// A forgotten computer's agents: paired again, they start afresh.
    pub fn forget(&mut self, address: &str) {
        self.muted.retain(|m| m.address != address);
    }

    /// Whether to raise an alert of this sort. One whose sort isn't known goes by whether the agent is
    /// stuck, and is only held back when everything like it is off.
    pub fn wants(&self, alert: &Alert) -> bool {
        match alert.kind {
            Some(AlertKind::Permission) => self.permission,
            Some(AlertKind::Question | AlertKind::Input) => self.question,
            Some(AlertKind::Plan) => self.plan,
            Some(AlertKind::Finished) => self.finished,
            Some(AlertKind::StillRunning) => self.still_running,
            Some(AlertKind::Other) | None if alert.needs_you => {
                self.permission || self.question || self.plan
            }
            Some(AlertKind::Other) | None => self.finished || self.still_running,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn alert(kind: Option<AlertKind>, needs_you: bool) -> Alert {
        Alert {
            seq: 1,
            at: 1,
            workspace_id: "w".into(),
            title: "T".into(),
            needs_you,
            kind,
            text: String::new(),
        }
    }

    #[test]
    fn each_sort_can_be_turned_off_alone() {
        let choices = Choices {
            finished: false,
            ..Choices::default()
        };
        assert!(!choices.wants(&alert(Some(AlertKind::Finished), false)));
        assert!(choices.wants(&alert(Some(AlertKind::StillRunning), false)));
        assert!(choices.wants(&alert(Some(AlertKind::Permission), true)));
        assert!(choices.wants(&alert(Some(AlertKind::Input), true)));
    }

    #[test]
    fn an_agent_thats_stuck_for_an_unknown_reason_is_told_unless_all_such_are_off() {
        let mut choices = Choices {
            question: false,
            permission: false,
            ..Choices::default()
        };
        assert!(choices.wants(&alert(None, true)));
        assert!(choices.wants(&alert(Some(AlertKind::Other), true)));
        choices.plan = false;
        assert!(!choices.wants(&alert(None, true)));
        assert!(choices.wants(&alert(None, false)));
    }

    #[test]
    fn a_muted_agent_is_forgotten_with_its_computer() {
        let agent = |address: &str, id: &str| AgentRef {
            address: address.into(),
            workspace_id: id.into(),
        };
        let mut choices = Choices::default();
        choices.mute(agent("a:1", "w"), true);
        choices.mute(agent("a:1", "w"), true);
        choices.mute(agent("b:1", "w"), true);
        assert_eq!(choices.muted.len(), 2);
        assert!(choices.is_muted(&agent("a:1", "w")));
        assert!(!choices.is_muted(&agent("a:1", "x")));
        choices.forget("a:1");
        assert_eq!(choices.muted, vec![agent("b:1", "w")]);
        choices.mute(agent("b:1", "w"), false);
        assert!(choices.muted.is_empty());
    }

    #[test]
    fn choices_are_kept_and_one_that_wasnt_saved_is_on() {
        let dir = std::env::temp_dir().join(format!("trace-choices-{}", uuid::Uuid::new_v4()));
        let file = dir.join("alerts.json");
        assert_eq!(Choices::load(&file), Choices::default());
        let choices = Choices {
            plan: false,
            muted: vec![AgentRef {
                address: "a:1".into(),
                workspace_id: "w".into(),
            }],
            ..Choices::default()
        };
        choices.save(&file).expect("saves");
        assert_eq!(Choices::load(&file), choices);
        std::fs::write(&file, r#"{"finished":false}"#).expect("writes");
        let read = Choices::load(&file);
        assert!(!read.finished && read.plan && read.still_running && read.muted.is_empty());
        let _ = std::fs::remove_dir_all(dir);
    }
}

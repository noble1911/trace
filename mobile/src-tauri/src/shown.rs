//! What the screens show: every machine and its agents, and a short log.

use std::collections::VecDeque;

use serde::{Deserialize, Serialize};
use trace_peer::agents::AgentEntry;

const LOG_LINES: usize = 200;

#[derive(Serialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    Connecting,
    Connected,
    Down,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct MachineView {
    pub address: String,
    pub name: String,
    pub status: Status,
    /// Why it's down.
    pub detail: Option<String>,
    /// As it last said, so they're still listed while it's away.
    pub agents: Vec<AgentEntry>,
    /// Whether it has said since it was paired or this process started.
    pub is_listed: bool,
    pub heard_at: Option<u64>,
    /// The same, kept from before this process started.
    pub last_seen: Option<u64>,
    pub longest_silence: u64,
    pub drops: u32,
}

impl MachineView {
    pub fn new(address: String, name: String) -> Self {
        MachineView {
            address,
            name,
            status: Status::Connecting,
            detail: None,
            agents: Vec::new(),
            is_listed: false,
            heard_at: None,
            last_seen: None,
            longest_silence: 0,
            drops: 0,
        }
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LogLine {
    pub at: u64,
    pub text: String,
}

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub machines: Vec<MachineView>,
    /// Newest first.
    pub log: VecDeque<LogLine>,
}

impl Snapshot {
    pub fn machine(&mut self, address: &str) -> Option<&mut MachineView> {
        self.machines.iter_mut().find(|m| m.address == address)
    }

    pub fn note(&mut self, at: u64, text: String) {
        self.log.push_front(LogLine { at, text });
        self.log.truncate(LOG_LINES);
    }

    /// What Android's notification says, or None with nothing paired.
    pub fn summary(&self) -> Option<String> {
        let up = self
            .machines
            .iter()
            .filter(|m| m.status == Status::Connected)
            .count();
        match (self.machines.len(), up) {
            (0, _) => None,
            (_, 0) => Some("Trying to reach your computers".to_string()),
            (_, 1) => Some("Connected to 1 computer".to_string()),
            (_, n) => Some(format!("Connected to {n} computers")),
        }
    }
}

/// One agent of one machine, as the screens name it.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AgentRef {
    pub address: String,
    pub workspace_id: String,
}

impl AgentRef {
    /// Names its alert. An address has no slash, so this can be read back.
    pub fn key(&self) -> String {
        format!("{}/{}", self.address, self.workspace_id)
    }

    #[cfg_attr(not(target_os = "android"), allow(dead_code))]
    pub fn from_key(key: &str) -> Option<Self> {
        let (address, workspace_id) = key.split_once('/')?;
        Some(AgentRef {
            address: address.to_string(),
            workspace_id: workspace_id.to_string(),
        })
    }
}

/// The agent whose alert was tapped, until the screens have got to it. The app comes back
/// showing whatever it was left on, which nobody has read on the way past.
#[derive(Default)]
pub struct Tapped {
    agent: Option<AgentRef>,
    /// The screens have been told.
    is_told: bool,
}

impl Tapped {
    #[cfg_attr(not(target_os = "android"), allow(dead_code))]
    pub fn new(agent: Option<AgentRef>) -> Self {
        Tapped {
            agent,
            is_told: false,
        }
    }

    /// The agent, the first time it's asked for.
    pub fn tell(&mut self) -> Option<AgentRef> {
        if std::mem::replace(&mut self.is_told, true) {
            return None;
        }
        self.agent.clone()
    }

    /// The screens show `agent`, or are out of sight (None). Whether it's there to be read.
    pub fn look(&mut self, agent: Option<&AgentRef>) -> bool {
        let is_passing = agent.is_some() && self.agent.is_some() && self.agent.as_ref() != agent;
        if self.is_told && !is_passing {
            self.agent = None;
        }
        agent.is_some() && !is_passing
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_agent_passed_on_the_way_to_a_tapped_one_is_not_read() {
        let agent = |id: &str| AgentRef {
            address: "100.64.0.1:47821".into(),
            workspace_id: id.into(),
        };
        let (left, tapped) = (agent("left"), agent("tapped"));
        let mut t = Tapped::new(Some(tapped.clone()));
        // Before the screens are told, and after, until they get there.
        assert!(!t.look(Some(&left)));
        assert_eq!(t.tell(), Some(tapped.clone()));
        assert_eq!(t.tell(), None);
        assert!(!t.look(Some(&left)));
        assert!(t.look(Some(&tapped)));
        // From then on, going back to the other one reads it.
        assert!(t.look(Some(&left)));
    }

    #[test]
    fn going_out_of_sight_forgets_a_tap_the_screens_were_told_of() {
        let agent = |id: &str| AgentRef {
            address: "a".into(),
            workspace_id: id.into(),
        };
        let mut t = Tapped::new(Some(agent("gone")));
        assert!(!t.look(None));
        assert_eq!(t.tell(), Some(agent("gone")), "behind the lock it's kept");
        t.look(None);
        assert!(t.look(Some(&agent("left"))));
    }

    #[test]
    fn an_alert_names_its_agent_both_ways() {
        let agent = AgentRef {
            address: "100.64.0.1:47821".into(),
            workspace_id: "codex:a/b".into(),
        };
        assert_eq!(AgentRef::from_key(&agent.key()), Some(agent));
        assert_eq!(AgentRef::from_key("nonsense"), None);
    }

    #[test]
    fn the_notification_counts_the_computers_it_reaches() {
        let mut shown = Snapshot::default();
        assert_eq!(shown.summary(), None);
        shown
            .machines
            .push(MachineView::new("a".into(), "a".into()));
        assert!(shown.summary().unwrap().starts_with("Trying"));
        shown.machines[0].status = Status::Connected;
        assert_eq!(shown.summary().unwrap(), "Connected to 1 computer");
    }
}

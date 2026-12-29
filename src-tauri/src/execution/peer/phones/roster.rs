//! The agents as this trace's window last described them, and the alerts it raised.
//! The window works out every agent's state (`domains/live`), so it sends the whole
//! list whenever something changes and this finds what did, for the phones watching.

use std::collections::{BTreeMap, HashMap};

use parking_lot::Mutex;

use trace_peer::agents::{AgentEntry, ATTENTION};
use trace_peer::protocol::{Alert, AlertKind, Event};

/// An alert's text is a line or two on a phone.
const MAX_TEXT: usize = 300;

#[derive(Default)]
struct Inner {
    /// None until the window has said.
    agents: Option<Vec<AgentEntry>>,
    /// The last alert of each agent.
    alerts: BTreeMap<String, Alert>,
    last_seq: u64,
}

#[derive(Default)]
pub struct Roster(Mutex<Inner>);

impl Roster {
    /// Take the window's new list. Returns what to tell the phones.
    pub fn replace(&self, next: Vec<AgentEntry>) -> Vec<Event> {
        let mut inner = self.0.lock();
        let Some(prev) = inner.agents.replace(next.clone()) else {
            return vec![Event::Agents { agents: next }];
        };
        let was: HashMap<&str, &AgentEntry> =
            prev.iter().map(|a| (a.workspace_id.as_str(), a)).collect();
        let gone = prev
            .iter()
            .filter(|a| !next.iter().any(|n| n.workspace_id == a.workspace_id))
            .map(|a| Event::AgentGone {
                workspace_id: a.workspace_id.clone(),
            });
        let changed = next
            .iter()
            .filter(|a| was.get(a.workspace_id.as_str()) != Some(a))
            .map(|a| Event::Agent {
                agent: Box::new(a.clone()),
            });
        gone.chain(changed).collect()
    }

    /// Every agent, or None while the window hasn't said yet.
    pub fn agents(&self) -> Option<Vec<AgentEntry>> {
        self.0.lock().agents.clone()
    }

    /// Number an alert and keep it for a phone that isn't connected.
    pub fn raise(
        &self,
        workspace_id: &str,
        title: &str,
        kind: AlertKind,
        text: &str,
        now: u64,
    ) -> Alert {
        let mut inner = self.0.lock();
        // The clock, unless it went back: numbers then still go up after a restart
        // without being saved.
        let seq = now.max(inner.last_seq + 1);
        inner.last_seq = seq;
        let alert = Alert {
            seq,
            at: now,
            workspace_id: workspace_id.to_string(),
            title: title.chars().take(MAX_TEXT).collect(),
            needs_you: kind.needs_you(),
            kind: Some(kind),
            text: text.chars().take(MAX_TEXT).collect(),
        };
        inner.alerts.insert(workspace_id.to_string(), alert.clone());
        alert
    }

    /// What a phone that last showed alert `since` missed, oldest first: only what is
    /// still so. An agent answered since, or back at work, isn't news.
    pub fn missed(&self, since: u64) -> Vec<Alert> {
        let inner = self.0.lock();
        let agents = inner.agents.as_deref().unwrap_or_default();
        let stands = |alert: &&Alert| {
            let light = if alert.needs_you { ATTENTION } else { "ready" };
            agents
                .iter()
                .any(|a| a.workspace_id == alert.workspace_id && a.light == light)
        };
        let mut missed: Vec<Alert> = inner
            .alerts
            .values()
            .filter(|a| a.seq > since)
            .filter(stands)
            .cloned()
            .collect();
        missed.sort_by_key(|a| a.seq);
        missed
    }

    /// Forget it all. Numbers keep going up.
    pub fn clear(&self) {
        let mut inner = self.0.lock();
        inner.agents = None;
        inner.alerts.clear();
    }
}

#[cfg(test)]
#[path = "roster_tests.rs"]
mod tests;

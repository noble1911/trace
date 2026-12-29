//! Following a trace's agents: every one it has, as it changes.

use trace_peer::agents::{AgentEntry, STOPPED};
use trace_peer::protocol::Event;

/// The machine's agents as they are now.
#[derive(Default)]
pub struct Agents(Vec<AgentEntry>);

/// What an event did to them.
#[derive(Debug, PartialEq, Eq)]
pub enum Change {
    /// The list isn't what it was. These agents aren't waiting on anyone any more, so
    /// what was said about them can go.
    List { settled: Vec<String> },
    /// Not about the list.
    None,
}

/// Whether an alert about an agent in this state would be old news.
fn is_settled(agent: &AgentEntry) -> bool {
    agent.light == "working" || agent.light == STOPPED
}

impl Agents {
    pub fn apply(&mut self, event: &Event) -> Change {
        let settled = match event {
            Event::Agents { agents } => {
                self.0 = agents.clone();
                agents
                    .iter()
                    .filter(|a| is_settled(a))
                    .map(|a| a.workspace_id.clone())
                    .collect()
            }
            Event::Agent { agent } => {
                match self
                    .0
                    .iter_mut()
                    .find(|a| a.workspace_id == agent.workspace_id)
                {
                    Some(known) => known.clone_from(agent),
                    None => self.0.push(AgentEntry::clone(agent)),
                }
                Vec::from_iter(is_settled(agent).then(|| agent.workspace_id.clone()))
            }
            Event::AgentGone { workspace_id } => {
                self.0.retain(|a| a.workspace_id != *workspace_id);
                vec![workspace_id.clone()]
            }
            _ => return Change::None,
        };
        Change::List { settled }
    }

    pub fn all(&self) -> &[AgentEntry] {
        &self.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn agent(id: &str, light: &str) -> AgentEntry {
        AgentEntry {
            workspace_id: id.into(),
            light: light.into(),
            ..AgentEntry::default()
        }
    }

    fn settled(ids: &[&str]) -> Change {
        Change::List {
            settled: ids.iter().map(|s| (*s).into()).collect(),
        }
    }

    #[test]
    fn it_keeps_the_list_and_says_whose_alerts_are_old_news() {
        let mut agents = Agents::default();
        let first = Event::Agents {
            agents: vec![agent("a", "attention"), agent("b", STOPPED)],
        };
        assert_eq!(agents.apply(&first), settled(&["b"]));
        assert_eq!(agents.all().len(), 2);
        let answered = Event::Agent {
            agent: agent("a", "working").into(),
        };
        assert_eq!(agents.apply(&answered), settled(&["a"]));
        assert_eq!(agents.all()[0].light, "working");
        let new = Event::Agent {
            agent: agent("c", "attention").into(),
        };
        assert_eq!(agents.apply(&new), settled(&[]));
        let gone = Event::AgentGone {
            workspace_id: "c".into(),
        };
        assert_eq!(agents.apply(&gone), settled(&["c"]));
        assert_eq!(agents.all().len(), 2);
        assert_eq!(agents.apply(&Event::Done { id: 1 }), Change::None);
    }
}

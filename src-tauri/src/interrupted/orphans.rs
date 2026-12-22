//! Telling an agent another running trace owns from one left behind by a trace
//! that's gone, and ending the latter.
//!
//! A chat agent whose trace died without stopping it carries on with its turn.
//! Starting the workspace again then puts two agents on one conversation and one
//! worktree, each overwriting the other. So the ledger names the trace that
//! started each agent, and an agent whose trace is gone is ended: at launch, and
//! again before anything starts on its workspace.
//!
//! Process ids get reused, so nothing is ended on a pid alone: the process must
//! also have started when the ledger says it did.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use super::AgentLaunch;
use crate::platform::{ports::ProcessHost, Os};

/// One particular process: its id, and when it started (`ProcessHost::started_at`).
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct ProcessRef {
    pub pid: u32,
    pub born: Option<u64>,
}

impl ProcessRef {
    pub fn of(pid: u32) -> ProcessRef {
        ProcessRef {
            pid,
            born: Os::started_at(pid),
        }
    }

    /// Whether it's still running. Without a start time (an entry written before
    /// they were recorded) a live pid is taken at its word.
    pub fn is_running(&self) -> bool {
        Os::is_alive(self.pid) && (self.born.is_none() || Os::started_at(self.pid) == self.born)
    }
}

/// Who holds a ledger entry's agent.
#[derive(Debug, PartialEq, Eq)]
pub enum Holder {
    /// Its process has ended.
    Nobody,
    /// This trace.
    Us,
    /// Another running trace, or one that can't be told: the entry doesn't say
    /// who started it, or lacks what's needed to be sure it's the same process.
    Another,
    /// It's running, and the trace that started it is gone.
    Orphan,
}

pub fn holder(
    agent: &AgentLaunch,
    us: ProcessRef,
    running: impl Fn(&ProcessRef) -> bool,
) -> Holder {
    let Some(process) = agent.process().filter(&running) else {
        return Holder::Nobody;
    };
    match agent.owner {
        Some(owner) if owner == us => Holder::Us,
        Some(owner) if process.born.is_some() && !running(&owner) => Holder::Orphan,
        _ => Holder::Another,
    }
}

fn holder_now(agent: &AgentLaunch) -> Holder {
    holder(
        agent,
        ProcessRef::of(std::process::id()),
        ProcessRef::is_running,
    )
}

/// End every agent left behind by a trace that's gone. One that won't end stays
/// in the ledger as running, where [`check_free`] still finds it.
pub fn end_all(ledger: &BTreeMap<String, AgentLaunch>) {
    for agent in ledger.values() {
        if let (Holder::Orphan, Some(pid)) = (holder_now(agent), agent.pid) {
            eprintln!("trace: ending an agent left running by a trace that's gone (pid {pid})");
            Os::end_orphan(pid);
        }
    }
}

/// Before starting an agent on `agent`'s workspace: make sure the one the ledger
/// lists isn't still working there, ending it if its trace is gone.
pub fn check_free(agent: &AgentLaunch) -> Result<(), String> {
    let pid = agent.pid.unwrap_or_default();
    match holder_now(agent) {
        Holder::Nobody | Holder::Us => return Ok(()),
        Holder::Another => {}
        Holder::Orphan => {
            Os::end_orphan(pid);
            if holder_now(agent) == Holder::Nobody {
                return Ok(());
            }
        }
    }
    Err(format!(
        "This agent is already running outside this trace (process {pid}), and two at once would \
         overwrite each other's work. Stop it in the other trace, or end that process, then start \
         it here."
    ))
}

#[cfg(test)]
#[path = "orphans_tests.rs"]
mod tests;

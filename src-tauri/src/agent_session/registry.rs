//! Which chat agents exist, per workspace, through their whole life: starting
//! (a worktree is being made, the process launched), running, and stopping
//! (asked to end, its process not gone yet). A workspace in any of these has a
//! process or will soon, so it can't get a second one, chat or terminal: two
//! processes on one conversation id would fork it.
//!
//! One mutex, and nothing is called while it's held except an adapter method,
//! which only queues a message for the adapter's own thread. That thread
//! reaches the registry (its process ending) holding nothing.
//!
//! An idle agent can also be put to sleep (`sleep`): its process ends, but the
//! workspace stays its, dormant, until the next message starts it again on the
//! same conversation. Asleep it still counts as running everywhere but the
//! process list.

use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};

use parking_lot::Mutex;

use super::{AgentAdapter, SessionInfo};
use crate::interrupted::AgentLaunch;

/// Chat agents by workspace id. Lives in `AppState`.
#[derive(Default)]
pub struct ChatAgents {
    slots: Mutex<HashMap<String, Slot>>,
    next_instance: AtomicU64,
    /// The last `SessionInfo` each workspace's agent reported, kept after it
    /// exits (not busy then), so a view mounted later knows what it was.
    infos: Mutex<HashMap<String, SessionInfo>>,
}

enum Slot {
    Starting {
        instance: u64,
        /// Stop was asked for before the process was up.
        cancelled: bool,
        /// The process already ended, before it was registered.
        ended: bool,
    },
    Running {
        instance: u64,
        adapter: Box<dyn AgentAdapter>,
    },
    Stopping {
        instance: u64,
    },
    /// Put to sleep while idle: its process is ending, to be started again
    /// with `wake`.
    Sleeping {
        instance: u64,
        wake: AgentLaunch,
    },
    /// Asleep: no process. The next message starts it again with `wake`.
    Dormant {
        wake: AgentLaunch,
    },
}

/// What [`ChatAgents::ended`] found.
#[derive(Debug, PartialEq)]
pub enum Ended {
    /// It was the workspace's agent, and the workspace is free now.
    Gone,
    /// It was put to sleep: the workspace stays its, dormant.
    Asleep,
    /// A newer agent had taken its place.
    Stale,
}

/// What a message for the workspace finds (`ChatAgents::waking`).
pub enum Waking {
    /// Running, or nothing there: send (or fail) as usual.
    Ready,
    /// Starting, or falling asleep: ask again shortly.
    Wait,
    /// Dormant: start it with this, then send.
    Wake(AgentLaunch),
}

/// What [`ChatAgents::begin`] found.
pub enum Begin {
    /// Go ahead, as this instance.
    Start(u64),
    /// One is already starting or running.
    Already,
}

impl ChatAgents {
    /// Whether the workspace has a chat agent in any state, so another process
    /// for it (a terminal agent, a second chat) must not start.
    pub fn is_running(&self, workspace_id: &str) -> bool {
        self.slots.lock().contains_key(workspace_id)
    }

    /// Claim the workspace for a new agent.
    pub fn begin(&self, workspace_id: &str) -> Result<Begin, String> {
        let mut slots = self.slots.lock();
        match slots.get(workspace_id) {
            Some(Slot::Stopping { .. } | Slot::Sleeping { .. }) => {
                Err("This agent is still stopping. Try again in a moment.".to_string())
            }
            Some(Slot::Starting { .. } | Slot::Running { .. }) => Ok(Begin::Already),
            // A dormant agent is started again on its conversation.
            Some(Slot::Dormant { .. }) | None => {
                let instance = self.next_instance.fetch_add(1, Ordering::Relaxed);
                let slot = Slot::Starting {
                    instance,
                    cancelled: false,
                    ended: false,
                };
                slots.insert(workspace_id.to_string(), slot);
                Ok(Begin::Start(instance))
            }
        }
    }

    /// The start failed before a process ran: release the workspace.
    pub fn abandon(&self, workspace_id: &str, instance: u64) {
        let mut slots = self.slots.lock();
        if matches!(slots.get(workspace_id), Some(Slot::Starting { instance: i, .. }) if *i == instance)
        {
            slots.remove(workspace_id);
        }
    }

    /// The process is up. It runs, or, when stop came first, is stopped now.
    /// False when its process had already ended.
    pub fn register(
        &self,
        workspace_id: &str,
        instance: u64,
        mut adapter: Box<dyn AgentAdapter>,
    ) -> bool {
        let mut slots = self.slots.lock();
        let (cancelled, ended) = match slots.get(workspace_id) {
            Some(Slot::Starting {
                instance: i,
                cancelled,
                ended,
            }) if *i == instance => (*cancelled, *ended),
            _ => {
                adapter.stop();
                return false;
            }
        };
        let next = match (ended, cancelled) {
            (true, _) => None,
            (false, true) => {
                adapter.stop();
                Some(Slot::Stopping { instance })
            }
            (false, false) => Some(Slot::Running { instance, adapter }),
        };
        match next {
            Some(slot) => slots.insert(workspace_id.to_string(), slot),
            None => slots.remove(workspace_id),
        };
        !ended
    }

    /// Run `f` on a running workspace's adapter.
    pub fn with<R>(
        &self,
        workspace_id: &str,
        f: impl FnOnce(&mut dyn AgentAdapter) -> Result<R, String>,
    ) -> Result<R, String> {
        let mut slots = self.slots.lock();
        match slots.get_mut(workspace_id) {
            Some(Slot::Running { adapter, .. }) => f(adapter.as_mut()),
            _ => Err("This agent isn't running.".to_string()),
        }
    }

    /// Ask the workspace's agent to end. It stays listed (stopping) until its
    /// process is gone; one still starting is stopped as soon as it's up. True
    /// when it was dormant: it's gone now, with no process to report its exit.
    pub fn stop(&self, workspace_id: &str) -> bool {
        let mut slots = self.slots.lock();
        let Some(slot) = slots.get_mut(workspace_id) else {
            return false;
        };
        match slot {
            Slot::Starting { cancelled, .. } => *cancelled = true,
            Slot::Running { instance, adapter } => {
                adapter.stop();
                *slot = Slot::Stopping {
                    instance: *instance,
                };
            }
            Slot::Sleeping { instance, .. } => {
                *slot = Slot::Stopping {
                    instance: *instance,
                }
            }
            Slot::Stopping { .. } => {}
            Slot::Dormant { .. } => {
                slots.remove(workspace_id);
                drop(slots);
                crate::permissions::forget(workspace_id);
                return true;
            }
        }
        false
    }

    /// Put the workspace's running agent to sleep: end its process, keeping the
    /// workspace for it until a message wakes it with `wake`. False, changing
    /// nothing, unless it's running, not at work (`SessionInfo::at_work`) and
    /// has nothing in the background: a shell or monitor would die with it.
    pub fn hibernate(&self, workspace_id: &str, wake: AgentLaunch) -> bool {
        let info = self.info(workspace_id);
        if info.is_some_and(|i| i.at_work() || !i.background.is_empty()) {
            return false;
        }
        let mut slots = self.slots.lock();
        let Some(slot) = slots.get_mut(workspace_id) else {
            return false;
        };
        let Slot::Running { instance, adapter } = slot else {
            return false;
        };
        adapter.stop();
        *slot = Slot::Sleeping {
            instance: *instance,
            wake,
        };
        true
    }

    /// Whether a message for the workspace can go now, must wait, or must
    /// first wake its agent.
    pub fn waking(&self, workspace_id: &str) -> Waking {
        match self.slots.lock().get(workspace_id) {
            Some(Slot::Starting { .. } | Slot::Sleeping { .. }) => Waking::Wait,
            Some(Slot::Dormant { wake }) => Waking::Wake(wake.clone()),
            Some(Slot::Running { .. } | Slot::Stopping { .. }) | None => Waking::Ready,
        }
    }

    /// Whether the workspace's agent is asleep (dormant or falling asleep).
    pub fn is_asleep(&self, workspace_id: &str) -> bool {
        matches!(
            self.slots.lock().get(workspace_id),
            Some(Slot::Sleeping { .. } | Slot::Dormant { .. })
        )
    }

    /// The workspaces whose agent is asleep, its process gone.
    pub fn dormant(&self) -> Vec<String> {
        let slots = self.slots.lock();
        slots
            .iter()
            .filter(|(_, slot)| matches!(slot, Slot::Dormant { .. }))
            .map(|(id, _)| id.clone())
            .collect()
    }

    /// End the workspace's agent if it's asleep. False, changing nothing, when
    /// it isn't (any more). The caller reports its exit.
    pub fn end_dormant(&self, workspace_id: &str) -> bool {
        // One lock for the look and the removal, or a message could wake it between.
        let mut slots = self.slots.lock();
        if !matches!(slots.get(workspace_id), Some(Slot::Dormant { .. })) {
            return false;
        }
        slots.remove(workspace_id);
        drop(slots);
        crate::permissions::forget(workspace_id);
        true
    }

    /// Leave the workspace's agent running where it is (a remote one) and let
    /// go of it. False when it can't outlive trace; then nothing changes.
    pub fn detach(&self, workspace_id: &str) -> bool {
        let mut slots = self.slots.lock();
        let Some(slot) = slots.get_mut(workspace_id) else {
            return false;
        };
        let Slot::Running { instance, adapter } = slot else {
            return false;
        };
        if !adapter.detach() {
            return false;
        }
        *slot = Slot::Stopping {
            instance: *instance,
        };
        true
    }

    /// An instance's process ended: forget it, unless a newer one took its place
    /// or it was put to sleep (then it's dormant).
    pub fn ended(&self, workspace_id: &str, instance: u64) -> Ended {
        let mut slots = self.slots.lock();
        let ended = match slots.get_mut(workspace_id) {
            Some(Slot::Starting {
                instance: i, ended, ..
            }) if *i == instance => {
                *ended = true;
                Ended::Gone
            }
            Some(Slot::Running { instance: i, .. } | Slot::Stopping { instance: i })
                if *i == instance =>
            {
                slots.remove(workspace_id);
                Ended::Gone
            }
            Some(slot @ Slot::Sleeping { .. }) => match slot {
                Slot::Sleeping { instance: i, wake } if *i == instance => {
                    *slot = Slot::Dormant { wake: wake.clone() };
                    Ended::Asleep
                }
                _ => Ended::Stale,
            },
            _ => Ended::Stale,
        };
        drop(slots);
        if ended != Ended::Stale {
            if let Some(info) = self.infos.lock().get_mut(workspace_id) {
                info.busy = false;
            }
        }
        // Its "always allow" answers were for this run, and it's over. One
        // asleep carries on the same run when it wakes.
        if ended == Ended::Gone {
            crate::permissions::forget(workspace_id);
        }
        ended
    }

    /// The agent reported its session info. What it doesn't say yet (the model
    /// before Claude's `init`) is kept from before. Returns what's stored now.
    pub fn note_info(&self, workspace_id: &str, mut info: SessionInfo) -> SessionInfo {
        let mut infos = self.infos.lock();
        if let Some(prev) = infos.get(workspace_id) {
            // A restart resuming the same conversation still holds its context;
            // asked before the id below is carried over.
            let same_conversation =
                info.conversation_id.is_some() && info.conversation_id == prev.conversation_id;
            if info.model.is_none() {
                info.model = prev.model.clone();
            }
            if info.conversation_id.is_none() {
                info.conversation_id = prev.conversation_id.clone();
            }
            if info.slash_commands.is_empty() {
                info.slash_commands = prev.slash_commands.clone();
            }
            if info.limits.is_empty() {
                info.limits = prev.limits.clone();
            }
            if info.context.is_none() && same_conversation {
                info.context = prev.context;
            }
        }
        infos.insert(workspace_id.to_string(), info.clone());
        info
    }

    /// The workspace's last reported session info, if a chat agent ran this launch.
    pub fn info(&self, workspace_id: &str) -> Option<SessionInfo> {
        self.infos.lock().get(workspace_id).cloned()
    }

    /// Every workspace with a chat agent in any state, asleep too, for the
    /// renderer to adopt.
    pub fn workspaces(&self) -> Vec<String> {
        self.slots.lock().keys().cloned().collect()
    }

    /// How many agents have a process, or will soon: not the dormant ones.
    pub fn awake_count(&self) -> usize {
        let slots = self.slots.lock();
        slots
            .values()
            .filter(|s| !matches!(s, Slot::Dormant { .. }))
            .count()
    }

    /// The process ids of the running and stopping agents.
    pub fn pids(&self) -> Vec<u32> {
        self.slots
            .lock()
            .values()
            .filter_map(|slot| match slot {
                Slot::Running { adapter, .. } => adapter.pid(),
                _ => None,
            })
            .collect()
    }
}

#[cfg(test)]
#[path = "registry_tests.rs"]
mod tests;

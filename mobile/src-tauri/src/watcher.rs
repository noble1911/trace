//! What one machine's line reports, written into the engine's snapshot, and an alert
//! when an agent finishes or needs someone.

use std::sync::Arc;

use trace_peer::agents::AgentEntry;
use trace_peer::protocol::{Alert, Event};

use crate::engine::Engine;
use crate::line::{now_ms, Sink};
use crate::phone;
use crate::pulse::BEAT;
use crate::shown::{AgentRef, MachineView, Status};
use crate::wake::Wake;

pub struct Watcher {
    pub engine: Arc<Engine>,
    pub address: String,
    /// Stopped once its machine is forgotten: nothing more is reported.
    pub wake: Arc<Wake>,
}

impl Watcher {
    /// Change this machine's entry; false if the user has forgotten it since.
    fn update(&self, change: impl FnOnce(&mut MachineView)) -> bool {
        if self.wake.stopped() {
            return false;
        }
        let mut shown = self.engine.shown.lock();
        let Some(view) = shown.machine(&self.address) else {
            return false;
        };
        change(view);
        true
    }

    fn seen(&self, at: u64) {
        if self.update(|m| m.last_seen = Some(at)) {
            self.engine.saw_machine(&self.address, at, false);
        }
    }

    fn agent(&self, workspace_id: &str) -> AgentRef {
        AgentRef {
            address: self.address.clone(),
            workspace_id: workspace_id.to_string(),
        }
    }
}

impl Sink for Watcher {
    fn connecting(&self) {
        // A retry keeps saying why the last one failed.
        self.update(|m| {
            if m.status != Status::Down {
                m.status = Status::Connecting;
            }
        });
        self.engine.tell();
    }

    fn connected(&self, machine: &str) {
        if self.update(|m| {
            m.status = Status::Connected;
            m.detail = None;
            m.name = machine.to_string();
        }) {
            self.seen(now_ms());
            self.engine.log(format!("Connected to {machine}"));
            self.engine.show_service();
            self.engine.tell();
        }
    }

    fn down(&self, why: &str) {
        let mut was_up = false;
        let mut last_seen = None;
        if self.update(|m| {
            was_up = m.status == Status::Connected;
            last_seen = m.last_seen;
            m.status = Status::Down;
            m.detail = Some(why.to_string());
            m.drops += u32::from(was_up);
        }) {
            if was_up {
                if let Some(at) = last_seen {
                    self.engine.saw_machine(&self.address, at, true);
                }
                self.engine.log(format!("Dropped: {why}"));
                self.engine.show_service();
            }
            self.engine.tell();
        }
    }

    fn agents(&self, agents: &[AgentEntry]) {
        self.update(|m| {
            m.agents = agents.to_vec();
            m.is_listed = true;
        });
        self.engine.tell();
    }

    fn heard(&self, silence: u64, longest: u64) {
        self.update(|m| {
            m.heard_at = Some(now_ms());
            m.longest_silence = m.longest_silence.max(longest);
        });
        self.seen(now_ms());
        // Twice the beat means the phone slept through at least one.
        if silence > 2 * BEAT.as_millis() as u64 {
            self.engine
                .log(format!("Heard nothing for {} s", silence / 1000));
        }
    }

    fn last_alert(&self) -> u64 {
        self.engine.last_alert(&self.address)
    }

    fn alert(&self, alert: Alert) {
        if self.wake.stopped() {
            return;
        }
        self.engine.saw_alert(&self.address, alert.seq);
        let agent = self.agent(&alert.workspace_id);
        // It's on the screen already, or it, or alerts like it, are turned off.
        if self.engine.is_looking_at(&agent) || !self.engine.wants(&agent, &alert) {
            return;
        }
        let what = if alert.needs_you {
            "needs you"
        } else {
            "is ready"
        };
        let title = format!("{} {what}", alert.title);
        self.engine.log(format!("Alert: {title}"));
        phone::raise(&agent.key(), &title, &alert.text, alert.needs_you);
        self.engine.tell();
    }

    fn settled(&self, workspace_ids: &[String]) {
        for id in workspace_ids {
            phone::lower(&self.agent(id).key());
        }
    }

    fn chat(&self, event: &Event) {
        if !self.wake.stopped() {
            self.engine.show_chat(&self.address, event);
        }
    }
}

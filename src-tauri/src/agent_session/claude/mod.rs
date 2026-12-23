//! The Claude adapter: one long-lived headless `claude` per agent, speaking
//! stream-json on stdin/stdout (see docs/AGENT_CHAT.md).
//!
//! Three threads per agent. Two only read (stdout lines, stderr lines) and pass
//! what they read on; the third owns everything else (the child, its stdin, the
//! `Translator`) and handles one message at a time, so no state is shared and
//! no lock is taken. The adapter's methods just queue a message for it.

mod agent_loop;
pub(crate) mod book;
mod content;
mod control;
pub(crate) mod deliver;
mod handback;
pub(crate) mod history;
mod prompts;
mod spawn;
pub(crate) mod tools;
pub mod translate;

#[cfg(test)]
mod control_smoke;
#[cfg(test)]
mod run_tests;
#[cfg(test)]
mod sdk_mcp_smoke;
#[cfg(test)]
mod smoke;
#[cfg(test)]
mod tests;

use std::cell::RefCell;
use std::sync::mpsc::{channel, Sender};
use std::sync::Arc;

use super::control::{ChatControl, ControlAnswer};
use super::journal::{Answer, Tone};
use super::options::AgentOptions;
use super::process::{LocalProcess, RemoteLaunch, RemoteOpener};
use super::{AgentAdapter, JournalSink, LaunchSpec, UserMessage};
#[cfg(test)]
use agent_loop::DETACHED;
use agent_loop::{pump, run};
use spawn::{extra_args, spawn, stream_args};
use translate::{Out, Translator};

enum Cmd {
    Line(String),
    Stderr(String),
    Eof,
    Send(UserMessage),
    Answer(String, Answer),
    Interrupt,
    /// `stop_task` for the subagent started by this call.
    StopSubagent(String),
    /// Changed options, sent as control requests.
    SetOptions(AgentOptions),
    Stop,
    /// Let go and leave it running (a remote agent).
    Detach,
    /// A tool of trace's ran: its `control_response`, to write to Claude.
    McpReply(serde_json::Value),
    /// A request a caller waits on (`/mcp`, `/login`), and where its answer goes.
    Control(ChatControl, Sender<Result<serde_json::Value, String>>),
}

/// Declares trace's tools as an SDK MCP server, which Claude then reaches
/// through `mcp_message` control requests: written first to a Claude this run
/// started, as the Agent SDK does.
fn initialize() -> serde_json::Value {
    serde_json::json!({
        "type": "control_request",
        "request_id": "trace-initialize",
        "request": { "subtype": "initialize", "sdkMcpServers": [translate::TOOLS_SERVER] },
    })
}

/// A running Claude chat agent. Dropping it stops the process.
pub struct ClaudeAdapter {
    tx: Sender<Cmd>,
    pid: u32,
    /// It runs on another host, so it can be left running.
    remote: bool,
}

impl ClaudeAdapter {
    /// Start `claude` for `spec` and stream its rows into `sink`. Resumes the
    /// workspace's saved conversation, or pins a fresh id, exactly as a terminal
    /// agent does (`claude::conversations`), unless `spec.resume` names one.
    pub fn launch(spec: LaunchSpec, sink: Arc<dyn JournalSink>) -> Result<Self, String> {
        let spawned = LocalProcess::spawned(spawn(&spec)?)?;
        let pid = spawned.process.pid().unwrap_or_default();
        let (tx, rx) = channel();
        pump(spawned.stdout, spawned.stderr, &tx);
        let mut translator = Translator::new(spec.next_seq, book::now_ms);
        translator.seed_options(&spec.options);
        translator.decides_for(&spec.workspace_id);
        translator.knows_subagents(&spec.subagents);
        let process = spawned.process;
        let (tools, back) = (spec.tools.clone(), tx.clone());
        std::thread::spawn(move || run(rx, process, translator, sink, 0, tools, back));
        Ok(Self {
            tx,
            pid,
            remote: false,
        })
    }

    /// Start `claude` on another host through `open`, on the agent's own thread:
    /// getting a sandbox ready takes seconds, and each step shows in the chat.
    /// Messages sent meanwhile wait their turn.
    pub fn launch_remote(spec: LaunchSpec, sink: Arc<dyn JournalSink>, open: RemoteOpener) -> Self {
        let (tx, rx) = channel();
        let out_tx = tx.clone();
        std::thread::spawn(move || {
            let mut translator = Translator::new(spec.next_seq, book::now_ms);
            translator.seed_options(&spec.options);
            translator.decides_for(&spec.workspace_id);
            translator.knows_subagents(&spec.subagents);
            let tr = RefCell::new(translator);
            let say = |text: &str| {
                for out in tr.borrow_mut().notice(text, Tone::Info) {
                    if let Out::Row(row) = out {
                        sink.row(row);
                    }
                }
            };
            let launch = RemoteLaunch {
                workspace_id: spec.workspace_id.clone(),
                args: stream_args(&spec),
                extra_args: extra_args(&spec),
                initial_prompt: None,
                resume_prompt: None,
                env: spec.env.clone(),
            };
            match open(launch, &say) {
                Ok(mut spawned) => {
                    if spec.tools.is_some() && spawned.started {
                        spawned.process.write_line(&initialize().to_string());
                    }
                    if let Some(text) = spawned.first_prompt {
                        let first = UserMessage {
                            text,
                            attachments: Vec::new(),
                        };
                        let _ = out_tx.send(Cmd::Send(first));
                    }
                    pump(spawned.stdout, spawned.stderr, &out_tx);
                    let base = spawned.already_read;
                    let tools = spec.tools.clone();
                    run(
                        rx,
                        spawned.process,
                        tr.into_inner(),
                        sink,
                        base,
                        tools,
                        out_tx,
                    );
                }
                Err(why) => {
                    let mut tr = tr.into_inner();
                    for out in tr.exited(Some(&why)) {
                        if let Out::Row(row) = out {
                            sink.row(row);
                        }
                    }
                    sink.exited(Some(why));
                }
            }
        });
        // Not a process on this machine.
        Self {
            tx,
            pid: 0,
            remote: true,
        }
    }

    fn queue(&self, cmd: Cmd) -> Result<(), String> {
        self.tx
            .send(cmd)
            .map_err(|_| "This agent isn't running.".to_string())
    }
}

impl AgentAdapter for ClaudeAdapter {
    fn send(&mut self, message: UserMessage) -> Result<(), String> {
        self.queue(Cmd::Send(message))
    }

    fn answer(&mut self, request_id: &str, answer: Answer) -> Result<(), String> {
        self.queue(Cmd::Answer(request_id.to_string(), answer))
    }

    fn interrupt(&mut self) -> Result<(), String> {
        self.queue(Cmd::Interrupt)
    }

    fn stop_subagent(&mut self, call_id: &str) -> Result<(), String> {
        self.queue(Cmd::StopSubagent(call_id.to_string()))
    }

    fn set_options(&mut self, changes: &AgentOptions) -> Result<bool, String> {
        self.queue(Cmd::SetOptions(changes.clone()))?;
        Ok(true)
    }

    fn control(&mut self, request: ChatControl) -> Result<ControlAnswer, String> {
        let (tx, rx) = channel();
        self.queue(Cmd::Control(request, tx))?;
        Ok(rx)
    }

    fn stop(&mut self) {
        let _ = self.tx.send(Cmd::Stop);
    }

    fn detach(&mut self) -> bool {
        self.remote && self.tx.send(Cmd::Detach).is_ok()
    }

    fn pid(&self) -> Option<u32> {
        (self.pid != 0).then_some(self.pid)
    }
}

impl Drop for ClaudeAdapter {
    /// A local agent can't outlive its adapter; a remote one is left running.
    fn drop(&mut self) {
        let _ = self
            .tx
            .send(if self.remote { Cmd::Detach } else { Cmd::Stop });
    }
}

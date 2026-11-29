//! A chat agent's own thread (`run`) and the two that feed it (`pump`): the
//! only code that touches the child process or the `Translator`, one message
//! at a time, so no state is shared and no lock is taken.

use std::collections::{HashMap, VecDeque};
use std::io::{BufRead, BufReader, Read};
use std::sync::mpsc::{Receiver, Sender};
use std::sync::Arc;

use super::deliver::{deliver, exit_reason, Pacer};
use super::translate::{self, Out, Translator};
use super::{content, control, Cmd};
use crate::agent_session::journal::Tone;
use crate::agent_session::process::ChatProcess;
use crate::agent_session::JournalSink;

/// A caller's request and where its answer goes.
type Waiting = (
    crate::agent_session::control::ChatControl,
    Sender<Result<serde_json::Value, String>>,
);

/// How many stderr lines to keep for saying why Claude exited.
const STDERR_TAIL: usize = 5;

/// Said in the chat when it's left running.
pub(super) const DETACHED: &str =
    "Disconnected. Claude keeps working in its sandbox until the plan's time limit; Start rejoins it.";

/// How often to note how far the journal has got (`ChatProcess::checkpoint`).
const CHECKPOINT_EVERY: std::time::Duration = std::time::Duration::from_secs(3);

/// Read the agent's output on two threads, stdout lines (then its end) and
/// stderr lines, into the agent's own thread.
pub(super) fn pump(
    stdout: Box<dyn Read + Send>,
    stderr: Option<Box<dyn Read + Send>>,
    tx: &Sender<Cmd>,
) {
    let out_tx = tx.clone();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines() {
            let Ok(line) = line else { break };
            if out_tx.send(Cmd::Line(line)).is_err() {
                return;
            }
        }
        let _ = out_tx.send(Cmd::Eof);
    });
    if let Some(stderr) = stderr {
        let err_tx = tx.clone();
        std::thread::spawn(move || pump_stderr(stderr, err_tx));
    }
}

fn pump_stderr(stderr: impl Read, tx: Sender<Cmd>) {
    for line in BufReader::new(stderr).lines() {
        let Ok(line) = line else { break };
        if tx.send(Cmd::Stderr(line)).is_err() {
            return;
        }
    }
}

/// The agent's own thread: everything that touches the child or the translator.
pub(super) fn run(
    rx: Receiver<Cmd>,
    mut process: Box<dyn ChatProcess>,
    mut tr: Translator,
    sink: Arc<dyn JournalSink>,
    // Stdout already read before this run (a rejoin), so offsets stay absolute.
    already_read: u64,
    tools: Option<crate::agent_session::ToolsHost>,
    // Back into this loop, for a tool's reply.
    back: Sender<Cmd>,
) {
    let mut stopping = false;
    // Bytes of stdout turned into rows, for a rejoin to skip.
    let mut consumed: u64 = already_read;
    let mut noted = std::time::Instant::now();
    let mut stderr_tail: VecDeque<String> = VecDeque::new();
    let mut paced = Pacer::default();
    // Callers waiting on a control request, by its id. Dropped with the loop,
    // which tells each one the agent ended.
    let mut waiting: HashMap<String, Waiting> = HashMap::new();
    while let Ok(cmd) = rx.recv() {
        let outs = match cmd {
            Cmd::Line(line) => {
                consumed += line.len() as u64 + 1;
                if noted.elapsed() >= CHECKPOINT_EVERY {
                    process.checkpoint(consumed);
                    noted = std::time::Instant::now();
                }
                tr.line(&line)
            }
            Cmd::Detach => {
                // A Stop came first (the registry drops the adapter after
                // stopping it): it's ending, not being left running.
                if stopping {
                    continue;
                }
                if process.detach(consumed) {
                    for out in tr.notice(DETACHED, Tone::Info) {
                        deliver(out, sink.as_ref(), process.as_mut(), &mut paced);
                    }
                    sink.exited(None);
                    return;
                }
                // Here it can't run on without trace: stop it like a Stop.
                if !stopping {
                    stopping = true;
                    process.close_stdin();
                    process.kill();
                }
                continue;
            }
            Cmd::McpReply(reply) => {
                process.write_line(&reply.to_string());
                continue;
            }
            Cmd::Control(request, reply) => {
                let (id, line) = tr.control(control::request_body(&request));
                waiting.insert(id, (request, reply));
                vec![line]
            }
            Cmd::Stderr(line) => {
                if !line.trim().is_empty() {
                    stderr_tail.push_back(line);
                    if stderr_tail.len() > STDERR_TAIL {
                        stderr_tail.pop_front();
                    }
                }
                continue;
            }
            Cmd::Send(message) => tr.send(
                &message.text,
                &message.attachments,
                content::user_content(&message),
            ),
            Cmd::Answer(request_id, answer) => tr
                .answer(&request_id, answer)
                .unwrap_or_else(|e| tr.notice(&e, Tone::Warning)),
            Cmd::Interrupt => tr.interrupt().map(Out::Reply).into_iter().collect(),
            Cmd::SetOptions(changes) => tr.set_options(&changes),
            Cmd::StopSubagent(call_id) => match tr.stop_subagent(&call_id) {
                Ok(reply) => vec![Out::Reply(reply)],
                Err(e) => tr.notice(&e, Tone::Warning),
            },
            Cmd::Stop => {
                if !stopping {
                    stopping = true;
                    if let Some(note) = process.stopping_note() {
                        for out in tr.notice(note, Tone::Info) {
                            deliver(out, sink.as_ref(), process.as_mut(), &mut paced);
                        }
                    }
                    // Closing stdin ends a headless Claude; the kill makes sure.
                    process.close_stdin();
                    process.kill();
                }
                continue;
            }
            Cmd::Eof => {
                let status = process.wait();
                let reason = (!stopping).then(|| exit_reason(status, &stderr_tail));
                for out in tr.exited(reason.as_deref()) {
                    deliver(out, sink.as_ref(), process.as_mut(), &mut paced);
                }
                sink.exited(reason);
                return;
            }
        };
        for out in outs {
            match (out, &tools) {
                // A tool can wait on the user: run it off this thread.
                (
                    Out::Mcp {
                        request_id,
                        message,
                    },
                    Some(tools),
                ) => {
                    let (tools, back) = (tools.clone(), back.clone());
                    std::thread::spawn(move || {
                        let reply = translate::mcp_reply(&request_id, (tools.0)(&message));
                        let _ = back.send(Cmd::McpReply(reply));
                    });
                }
                (Out::Control { request_id, result }, _) => {
                    if let Some((request, reply)) = waiting.remove(&request_id) {
                        let _ = reply.send(result.map(|body| control::shape(&request, &body)));
                    }
                }
                (out, _) => deliver(out, sink.as_ref(), process.as_mut(), &mut paced),
            }
        }
    }
}

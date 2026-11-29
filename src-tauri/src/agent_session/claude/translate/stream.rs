//! Claude's partial output (`stream_event`): text and thinking stream into
//! message rows, keyed by the API message id and block index, which the final
//! `assistant` line then doesn't repeat.

use serde_json::Value;

use super::{message, Block, Out, Translator};
use crate::agent_session::claude::prompts::str_at;
use crate::agent_session::journal::Role;

impl Translator {
    /// The row id for one block of one assistant message.
    ///
    /// Some builds send stream events with no message id anywhere on them. Left
    /// to `msg::{index}`, every message of the session shares one row id, and a
    /// row the book has retired starts its revisions at 0 again — which the
    /// renderer reads as a stale copy of the first message and drops, so the
    /// agent answers and the conversation shows nothing. A row's own place in
    /// the journal is unique, so name it by that when the message isn't named.
    pub(super) fn block_id(&self, message_id: &str, index: u64) -> String {
        if message_id.is_empty() {
            format!("msg:s{}:{index}", self.book.next_seq())
        } else {
            format!("msg:{message_id}:{index}")
        }
    }

    pub(super) fn stream_event(&mut self, m: &Value, out: &mut Vec<Out>) {
        // A subagent's text is its own business; its tool calls still show.
        if !m["parent_tool_use_id"].is_null() {
            return;
        }
        let e = &m["event"];
        let mid = str_at(m, "api_message_id")
            .or_else(|| str_at(&e["message"], "id"))
            .unwrap_or_default()
            .to_string();
        let index = e["index"].as_u64().unwrap_or(0);
        match str_at(e, "type") {
            Some("message_start") => {
                self.streamed.insert(mid);
            }
            Some("content_block_start") => {
                let role = match str_at(&e["content_block"], "type") {
                    Some("text") => Role::Assistant,
                    Some("thinking") => Role::Reasoning,
                    _ => return,
                };
                let row_id = self.block_id(&mid, index);
                let text = String::new();
                self.blocks
                    .insert((mid, index), Block { row_id, role, text });
            }
            Some("content_block_delta") => {
                let d = &e["delta"];
                let piece = str_at(d, "text").or_else(|| str_at(d, "thinking"));
                let Some(piece) = piece.filter(|p| !p.is_empty()) else {
                    return;
                };
                let turn = self.turn_id(out);
                if let Some(block) = self.blocks.get_mut(&(mid, index)) {
                    block.text.push_str(piece);
                    let body = message(block.role, &block.text, true);
                    out.push(Out::Row(self.book.put(&block.row_id, Some(&turn), body)));
                }
            }
            Some("content_block_stop") => {
                let Some(block) = self.blocks.remove(&(mid, index)) else {
                    return;
                };
                if self.book.get(&block.row_id).is_some() {
                    let body = message(block.role, &block.text, false);
                    out.push(Out::Row(self.book.put(&block.row_id, None, body)));
                    self.book.retire(&block.row_id);
                }
            }
            _ => {}
        }
    }
}

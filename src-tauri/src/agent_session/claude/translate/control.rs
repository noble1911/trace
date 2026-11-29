//! Control requests a caller waits on (`/mcp`, `/login`; `claude::control`):
//! the translator names each one and hands its answer back as `Out::Control`,
//! success or refusal alike. Unlike an option change, a refusal here is the
//! caller's to show, so it never becomes a warning row in the conversation.

use std::collections::HashSet;

use serde_json::{json, Value};

use super::{Out, Translator};
use crate::agent_session::claude::prompts::str_at;

/// Requests sent for a caller, until Claude answers.
#[derive(Default)]
pub(super) struct ControlRequests {
    sent: u64,
    pending: HashSet<String>,
}

impl Translator {
    /// The line that sends `body` (a control request's `request`), and its id.
    pub fn control(&mut self, body: Value) -> (String, Out) {
        self.controls.sent += 1;
        let id = format!("control-{}", self.controls.sent);
        self.controls.pending.insert(id.clone());
        let line = json!({"type": "control_request", "request_id": id, "request": body});
        (id, Out::Reply(line))
    }

    /// The answer to one of ours, if `r` (a `control_response`'s `response`) is.
    pub(super) fn control_answer(&mut self, r: &Value) -> Option<Out> {
        let id = str_at(r, "request_id")?;
        if !self.controls.pending.remove(id) {
            return None;
        }
        let result = if str_at(r, "subtype") == Some("error") {
            Err(str_at(r, "error")
                .unwrap_or("Claude refused the request.")
                .to_string())
        } else {
            // A reply with no body (`mcp_toggle`) is a plain yes.
            Ok(r.get("response").cloned().unwrap_or_else(|| json!({})))
        };
        Some(Out::Control {
            request_id: id.to_string(),
            result,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_answer_goes_back_to_its_caller_not_into_the_conversation() {
        let mut t = Translator::new(0, || 0);
        let (id, out) = t.control(json!({"subtype": "mcp_reconnect", "serverName": "x"}));
        assert_eq!(id, "control-1");
        assert!(matches!(out, Out::Reply(_)));
        let out = t.line(r#"{"type":"control_response","response":{"subtype":"error","request_id":"control-1","error":"Connection closed"}}"#);
        assert_eq!(
            out,
            [Out::Control {
                request_id: "control-1".into(),
                result: Err("Connection closed".into())
            }]
        );
        // Answered once: a repeat is nobody's.
        let again = t.line(r#"{"type":"control_response","response":{"subtype":"success","request_id":"control-1"}}"#);
        assert!(again.is_empty());
    }
}

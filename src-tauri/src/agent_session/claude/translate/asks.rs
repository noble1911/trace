//! What Claude asks of trace (`control_request`): a tool call to allow, a
//! question for the user, or a message for trace's own tools. Trace's rules
//! answer what they can; the rest is a card in the conversation.

use serde_json::{json, Value};

use super::{Out, Translator, TOOLS_SERVER};
use crate::agent_session::claude::prompts::{self, str_at, Asker};
use crate::agent_session::journal::JournalBody;

impl Translator {
    /// Whose rules answer this agent's permission prompts (`crate::permissions`).
    pub fn decides_for(&mut self, workspace_id: &str) {
        self.workspace_id = workspace_id.to_string();
    }

    pub(super) fn control_request(&mut self, m: &Value, out: &mut Vec<Out>) {
        let request_id = str_at(m, "request_id").unwrap_or_default().to_string();
        let req = &m["request"];
        if str_at(req, "subtype") == Some("mcp_message")
            && str_at(req, "server_name") == Some(TOOLS_SERVER)
        {
            out.push(Out::Mcp {
                request_id,
                message: req["message"].clone(),
            });
            return;
        }
        if str_at(req, "subtype") != Some("can_use_tool") {
            // Hooks would come this way; trace registers none.
            out.push(Out::Reply(json!({
                "type": "control_response",
                "response": {"subtype": "error", "request_id": request_id,
                             "error": "Not supported by trace."},
            })));
            return;
        }
        // In trace's own mode every call arrives here, bypassing Claude's checks:
        // the rules answer most of them, and only what they leave open is a card.
        // A question is for the user whatever the rules say, so it goes straight on.
        let tool = str_at(req, "tool_name").unwrap_or_default();
        if tool != "AskUserQuestion" && crate::permissions::trace_decides(&self.workspace_id, true)
        {
            let input = req.get("input").cloned().unwrap_or(Value::Null);
            match crate::permissions::decide(&self.workspace_id, tool, &input) {
                crate::permissions::Decision::Allow => {
                    out.push(Out::Reply(prompts::allow(&request_id, &input)));
                    return;
                }
                crate::permissions::Decision::Deny(why) => {
                    out.push(Out::Reply(prompts::deny(&request_id, &why)));
                    return;
                }
                crate::permissions::Decision::Ask => {}
            }
        }
        let asker = self.asker(req, out);
        let parent = match &asker {
            Asker::Subagent(call) => call.clone(),
            Asker::Main => None,
        };
        // A subagent's prompt belongs to its turn, which may have ended. One from an
        // agent trace doesn't know joins the open turn but never opens one: nothing
        // would close it.
        let turn = match (&asker, &self.turn) {
            (Asker::Subagent(None), open) => open.as_ref().map(|t| t.id.clone()),
            _ => Some(self.row_turn(parent.as_deref(), out)),
        };
        let (body, mut pending) = if str_at(req, "tool_name") == Some("AskUserQuestion") {
            let (mut set, pending) = prompts::questions(&request_id, req);
            set.parent_call_id = parent;
            (JournalBody::Question(set), pending)
        } else {
            let (mut approval, pending) = prompts::approval(&request_id, req);
            approval.parent_call_id = parent;
            (JournalBody::Approval(approval), pending)
        };
        pending.asker = asker;
        out.push(Out::Row(self.book.put(
            &pending.row_id,
            turn.as_deref(),
            body,
        )));
        self.pending.insert(request_id, pending);
    }

    /// Who a prompt is from. Claude names the agent by its task id, which holds
    /// where the call doesn't: a nested subagent's calls aren't reported at all.
    /// Asking also shows it's at work, whatever trace last heard of it.
    fn asker(&mut self, req: &Value, out: &mut Vec<Out>) -> Asker {
        let by_call = str_at(req, "tool_use_id")
            .and_then(|c| self.tools.get(c))
            .and_then(|c| c.parent.clone());
        let agent = str_at(req, "agent_id");
        let call = agent
            .and_then(|a| self.tasks.get(a).cloned())
            .or(by_call.filter(|c| self.is_subagent(c)));
        match call {
            Some(call) => {
                self.wake_subagent(&call, out);
                Asker::Subagent(Some(call))
            }
            None if agent.is_some() => Asker::Subagent(None),
            None => Asker::Main,
        }
    }
}

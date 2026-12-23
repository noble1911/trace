//! `/mcp` and `/login`'s requests through the adapter to the real `claude`: no
//! turn, so no tokens. Needs an OAuth MCP server this computer isn't signed in
//! to under the name `smoke-oauth` (a fresh name has no stored sign-in):
//!
//! ```sh
//! TRACE_MCP_SMOKE_URL=https://example.com/mcp \
//!   cargo test --lib control_smoke -- --ignored --nocapture
//! ```
//!
//! With `TRACE_MCP_SMOKE_OPEN=1` it also opens the sign-in page in the browser,
//! waits for Claude to finish it and reconnect the server, then clears the
//! sign-in again. `/login` is only started, never finished: finishing it would
//! replace this computer's Claude login.

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::Value;

use super::ClaudeAdapter;
use crate::agent_session::control::ChatControl;
use crate::agent_session::journal::JournalRow;
use crate::agent_session::{AgentAdapter, JournalSink, LaunchSpec, SessionInfo};

const SERVER: &str = "smoke-oauth";

struct Quiet(Mutex<Vec<String>>);

impl JournalSink for Quiet {
    fn row(&self, _row: JournalRow) {}
    fn info(&self, _info: SessionInfo) {}
    fn exited(&self, reason: Option<String>) {
        self.0.lock().unwrap().push(reason.unwrap_or_default());
    }
}

fn ask(agent: &mut ClaudeAdapter, c: ChatControl) -> Result<Value, String> {
    let wait = c.timeout();
    let answer = agent.control(c)?;
    answer
        .recv_timeout(wait)
        .map_err(|e| format!("no answer: {e}"))?
}

/// The test server's state, once Claude has finished connecting it.
fn status(agent: &mut ClaudeAdapter) -> String {
    let deadline = Instant::now() + Duration::from_secs(30);
    loop {
        let all = ask(agent, ChatControl::McpStatus).expect("mcp_status");
        let row = all["servers"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["name"] == SERVER)
            .cloned()
            .expect("the test server is listed");
        assert!(row.get("config").is_none(), "no config crosses: {row}");
        let state = row["status"].as_str().unwrap().to_string();
        if state != "pending" || Instant::now() > deadline {
            return state;
        }
        std::thread::sleep(Duration::from_millis(500));
    }
}

fn named(server_name: &str) -> String {
    server_name.to_string()
}

#[test]
#[ignore]
fn control_smoke_mcp_and_login_against_a_real_claude() {
    let url = std::env::var("TRACE_MCP_SMOKE_URL").expect("TRACE_MCP_SMOKE_URL");
    let dir = std::env::temp_dir().join(format!("trace-control-{}", crate::helpers::new_id()));
    std::fs::create_dir_all(&dir).unwrap();
    let config = dir.join("mcp.json");
    let servers = serde_json::json!({"mcpServers": {SERVER: {"type": "http", "url": url}}});
    std::fs::write(&config, servers.to_string()).unwrap();
    let workspace_id = format!("control-smoke-{}", crate::helpers::new_id());
    let spec = LaunchSpec {
        workspace_id: workspace_id.clone(),
        cwd: dir.clone(),
        model: Some("haiku".into()),
        resume: None,
        extra_args: vec!["--mcp-config".into(), config.to_string_lossy().into()],
        env: vec![],
        next_seq: 0,
        subagents: Vec::new(),
        options: Default::default(),
        tools: None,
    };
    let sink = Arc::new(Quiet(Mutex::new(Vec::new())));
    let mut agent = ClaudeAdapter::launch(spec, sink.clone()).unwrap();

    assert_eq!(status(&mut agent), "needs-auth");
    let auth = ask(
        &mut agent,
        ChatControl::McpAuthenticate {
            server_name: named(SERVER),
        },
    )
    .expect("mcp_authenticate");
    let page = auth["authUrl"]
        .as_str()
        .expect("a page to open")
        .to_string();
    assert!(
        page.contains("redirect_uri=http%3A%2F%2Flocalhost"),
        "{page}"
    );
    assert_eq!(auth["callbackExpected"], Value::Bool(true));
    println!("mcp_authenticate: {}", auth["callbackExpected"]);

    if std::env::var("TRACE_MCP_SMOKE_OPEN").is_ok() {
        crate::platform::process::command("open")
            .arg(&page)
            .status()
            .unwrap();
        let deadline = Instant::now() + Duration::from_secs(180);
        while status(&mut agent) != "connected" {
            assert!(Instant::now() < deadline, "the sign-in didn't finish");
            std::thread::sleep(Duration::from_secs(2));
        }
        println!("signed in and connected");
        ask(
            &mut agent,
            ChatControl::McpClearAuth {
                server_name: named(SERVER),
            },
        )
        .expect("mcp_clear_auth");
        let after = status(&mut agent);
        assert_ne!(after, "connected");
        println!("sign-in cleared: {after}");
    }

    let off = ChatControl::McpToggle {
        server_name: named(SERVER),
        enabled: false,
    };
    ask(&mut agent, off).expect("disable");
    assert_eq!(status(&mut agent), "disabled");
    let on = ChatControl::McpToggle {
        server_name: named(SERVER),
        enabled: true,
    };
    // Enabled, it connects, and says it needs a sign-in.
    let _ = ask(&mut agent, on);
    assert_ne!(status(&mut agent), "disabled");
    let refused = ask(
        &mut agent,
        ChatControl::McpReconnect {
            server_name: named("no-such-server"),
        },
    );
    assert_eq!(refused, Err("Server not found: no-such-server".to_string()));

    let login = ask(
        &mut agent,
        ChatControl::ClaudeAuthenticate { claude_ai: true },
    )
    .expect("claude_authenticate");
    assert!(login["automaticUrl"]
        .as_str()
        .unwrap()
        .contains("localhost"));
    assert!(login["manualUrl"].as_str().unwrap().starts_with("https://"));
    println!("claude_authenticate: both pages");

    // A caller still waiting when the agent stops hears so.
    let waiting = agent.control(ChatControl::ClaudeOauthWait).unwrap();
    std::thread::sleep(Duration::from_millis(500));
    agent.stop();
    let ended = waiting.recv_timeout(Duration::from_secs(30));
    assert!(ended.is_err(), "{ended:?}");
    println!("the wait ended with the agent");

    let _ = crate::claude::conversations::forget_session_id(&workspace_id);
    let _ = std::fs::remove_dir_all(dir);
}

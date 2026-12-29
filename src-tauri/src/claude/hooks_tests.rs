use super::decode;
use base64::Engine;

#[test]
fn decodes_hook_input_and_tolerates_junk() {
    let json = r#"{"hook_event_name":"Stop","background_tasks":[{"id":"a","type":"subagent","status":"running"}],"transcript_path":"/t.jsonl"}"#;
    let input = decode(&base64::engine::general_purpose::STANDARD.encode(json));
    assert_eq!(input.pending_tasks(), 1);
    assert_eq!(input.transcript_path.as_deref(), Some("/t.jsonl"));
    // Older CLIs / empty stdin: nothing to go on, but no panic.
    assert_eq!(decode("").pending_tasks(), 0);
    assert!(decode("not base64!").transcript_path.is_none());
}

#[test]
fn an_artifact_watch_is_not_pending_work() {
    let json = r#"{"background_tasks":[
        {"id":"s1","type":"monitor","status":"running","description":"live updates for artifact abc (comments)"},
        {"id":"m1","type":"monitor","status":"running","description":"live updates for artifact x","server":"srv","tool":"watch"},
        {"id":"b1","type":"shell","status":"running","description":"npm test"}
    ]}"#;
    let input = decode(&base64::engine::general_purpose::STANDARD.encode(json));
    // The artifact watch is skipped; an MCP monitor and a shell still count.
    assert_eq!(input.pending_tasks(), 2);
}

#[test]
fn only_shells_and_monitors_can_be_left_running() {
    let left = |tasks: &str| {
        let json = format!(r#"{{"background_tasks":[{tasks}]}}"#);
        decode(&base64::engine::general_purpose::STANDARD.encode(json)).left_running()
    };
    let shell = r#"{"type":"shell","description":"npm run dev"}"#;
    assert_eq!(left(shell), Some(vec!["npm run dev".to_string()]));
    assert_eq!(left(r#"{"type":"monitor"}"#), Some(vec![String::new()]));
    assert_eq!(left(&format!(r#"{shell},{{"type":"subagent"}}"#)), None);
    assert_eq!(left(&format!(r#"{shell},{{"id":"no type"}}"#)), None);
    assert_eq!(decode("").left_running(), None, "an older CLI doesn't say");
}

#[test]
fn notification_carries_its_message() {
    let json = r#"{"notification_type":"permission_prompt","message":"Claude needs your permission to use Bash"}"#;
    let input = decode(&base64::engine::general_purpose::STANDARD.encode(json));
    assert_eq!(
        input.message.as_deref(),
        Some("Claude needs your permission to use Bash")
    );
}

#[test]
fn only_blocking_notifications_ask_for_a_human() {
    let typed = |t: &str| {
        let json = format!(r#"{{"notification_type":"{t}"}}"#);
        decode(&base64::engine::general_purpose::STANDARD.encode(json))
    };
    assert!(typed("permission_prompt").asks_for_human());
    assert!(typed("worker_permission_prompt").asks_for_human());
    assert!(!typed("idle_prompt").asks_for_human());
    assert!(!typed("agent_completed").asks_for_human());
    // Untyped (older CLI): assume it does, as before.
    assert!(decode("").asks_for_human());
}

#[test]
fn answered_dialogs_are_reported_for_questions_and_plans_only() {
    let settings: serde_json::Value = serde_json::from_str(
        &super::settings_arg(&crate::permissions::SettingsPerms::default(), true)
            .expect("settings"),
    )
    .expect("json");
    let post = &settings["hooks"]["PostToolUse"][0];
    assert_eq!(post["matcher"], "AskUserQuestion|ExitPlanMode");
    let command = post["hooks"][0]["command"].as_str().unwrap_or_default();
    assert!(command.ends_with(" answered"));
}

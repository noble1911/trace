//! What a server someone adds by hand turns out to be, asked before it's added:
//! one that wants a login, one open to anyone, or not an MCP server at all (a
//! typo, a wrong path, a key it refuses). Without this, a URL that answered
//! nothing was added as an open server and said to be connected.

use reqwest::header::{CONTENT_TYPE, LOCATION, WWW_AUTHENTICATE};
use serde_json::json;

/// How a server answered an MCP `initialize`.
#[derive(Debug, PartialEq, Eq)]
pub enum Answer {
    /// It speaks MCP to this caller: open to anyone, or the key is good.
    Ready,
    /// It wants a login.
    Login,
}

/// The parts of an answer that say what the server is.
struct Reply<'a> {
    status: u16,
    content_type: &'a str,
    /// It named a way to log in (`WWW-Authenticate`).
    challenge: bool,
    location: Option<&'a str>,
    body: &'a str,
}

/// Ask the server at `url`, with `key` (a header and its value) if one was given.
pub fn ask(url: &str, key: Option<&(String, String)>) -> Result<Answer, String> {
    let host = super::host_of(url);
    let body = json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize",
        "params": { "protocolVersion": "2025-06-18", "capabilities": {},
                    "clientInfo": { "name": "trace", "version": env!("CARGO_PKG_VERSION") } } });
    let mut req = reqwest::blocking::Client::builder()
        .user_agent("trace")
        .timeout(std::time::Duration::from_secs(20))
        // The key would follow a redirect, and the proxy doesn't follow one either.
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| e.to_string())?
        .post(url)
        .header("Accept", "application/json, text/event-stream")
        .json(&body);
    if let Some((name, value)) = key {
        req = req.header(name, value);
    }
    let res = req.send().map_err(|e| {
        let why = if e.is_timeout() {
            "it didn't answer in time"
        } else if e.is_builder() {
            "that key or header can't be sent"
        } else {
            "check the address"
        };
        format!("Couldn't reach {host}: {why}.")
    })?;
    let status = res.status().as_u16();
    let header = |name| {
        res.headers()
            .get(name)
            .and_then(|v: &reqwest::header::HeaderValue| v.to_str().ok())
            .map(str::to_string)
    };
    let (content_type, location) = (header(CONTENT_TYPE).unwrap_or_default(), header(LOCATION));
    let challenge = res.headers().contains_key(WWW_AUTHENTICATE);
    // Only a refusal's body is read: a good answer can be a stream left open.
    let body = if status == 400 {
        res.text().unwrap_or_default()
    } else {
        String::new()
    };
    let reply = Reply {
        status,
        content_type: &content_type,
        challenge,
        location: location.as_deref(),
        body: &body,
    };
    judge(&host, key.is_some(), &reply)
}

fn judge(host: &str, keyed: bool, r: &Reply) -> Result<Answer, String> {
    let mcp = ["application/json", "text/event-stream"]
        .iter()
        .any(|t| r.content_type.to_ascii_lowercase().starts_with(t));
    match r.status {
        200..=299 if mcp => Ok(Answer::Ready),
        200..=299 => Err(format!(
            "{host} answered, but not as an MCP server. Check the URL's path (often /mcp)."
        )),
        401 | 403 if keyed => Err(format!("{host} refused that key.")),
        401 => Ok(Answer::Login),
        403 if r.challenge => Ok(Answer::Login),
        403 => Err(format!(
            "{host} refused the call. If it takes a key, paste it."
        )),
        // It speaks MCP, and only minds something about this first call.
        400 if r.body.contains("\"jsonrpc\"") => Ok(Answer::Ready),
        // GitHub's answer to a token that isn't one.
        400 if keyed => Err(format!("{host} didn't accept that key.")),
        300..=399 => Err(match r.location {
            Some(to) => format!("{host} has moved: add {to} instead."),
            None => format!("{host} has moved. Look up its new URL."),
        }),
        500..=599 => Err(format!(
            "{host} is having trouble ({}). Try again later.",
            r.status
        )),
        code => Err(format!(
            "There's no MCP server at that URL ({host} answered {code}). Check its path (often /mcp)."
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reply(status: u16, content_type: &str) -> Reply<'_> {
        Reply {
            status,
            content_type,
            challenge: false,
            location: None,
            body: "",
        }
    }

    #[test]
    fn a_server_is_open_or_wants_a_login() {
        let ask = |r: &Reply| judge("h", false, r);
        assert_eq!(ask(&reply(200, "text/event-stream")), Ok(Answer::Ready));
        assert_eq!(
            ask(&reply(200, "application/json; charset=utf-8")),
            Ok(Answer::Ready)
        );
        assert_eq!(ask(&reply(401, "")), Ok(Answer::Login));
        let mut picky = reply(400, "application/json");
        picky.body = r#"{"jsonrpc":"2.0","error":{}}"#;
        assert_eq!(ask(&picky), Ok(Answer::Ready));
    }

    #[test]
    fn what_isnt_an_mcp_server_is_refused_with_why() {
        let why = |r: &Reply| judge("h", false, r).expect_err("refused");
        assert!(why(&reply(200, "text/html")).contains("not as an MCP server"));
        assert!(why(&reply(404, "text/html")).contains("404"));
        assert!(why(&reply(503, "")).contains("trouble"));
        let mut moved = reply(308, "");
        moved.location = Some("https://new.example/mcp");
        assert!(why(&moved).contains("https://new.example/mcp"));
    }

    #[test]
    fn a_key_the_server_refuses_isnt_a_login() {
        for status in [401, 403] {
            let why = judge("h", true, &reply(status, "")).expect_err("refused");
            assert_eq!(why, "h refused that key.");
        }
        let why = judge("h", true, &reply(400, "text/plain")).expect_err("refused");
        assert_eq!(why, "h didn't accept that key.");
    }

    #[test]
    fn a_server_that_cant_be_reached_says_so() {
        // Bound then dropped, so nothing listens there.
        let port = std::net::TcpListener::bind("127.0.0.1:0")
            .and_then(|l| l.local_addr())
            .expect("port")
            .port();
        let why = ask(&format!("http://127.0.0.1:{port}/mcp"), None).expect_err("refused");
        assert!(why.starts_with("Couldn't reach 127.0.0.1"), "{why}");
    }
}

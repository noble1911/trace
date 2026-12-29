//! The pairing code: where a server is and the token that gets in, as one line to
//! paste or scan. Neither side may send a token outside the tailnet, so the check
//! for that lives here with it.

/// What a pairing code starts with, so a pasted line is recognisably one.
const CODE_PREFIX: &str = "trace-pair:";
/// What a phone's starts with: one use, a few minutes, traded for a key.
const PHONE_PREFIX: &str = "trace-phone:";

/// Whether `token` has the shape a server makes: 64 hex digits. The length isn't secret,
/// so checking it before the constant-time compare leaks nothing.
pub fn well_formed(token: &str) -> bool {
    token.len() == 64 && token.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Where a server is and how to get in: `trace-pair:<host>:<port>/<token>`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PairingCode {
    /// `host:port` on the tailnet.
    pub address: String,
    pub token: String,
}

impl PairingCode {
    pub fn encode(&self) -> String {
        format!("{CODE_PREFIX}{}/{}", self.address, self.token)
    }

    /// Read a pasted code, forgiving the whitespace a copy picks up.
    pub fn parse(code: &str) -> Result<PairingCode, String> {
        if code.trim().starts_with(PHONE_PREFIX) {
            return Err("That code is for trace on a phone.".to_string());
        }
        let (address, token) = split(code, CODE_PREFIX)?;
        Ok(PairingCode { address, token })
    }
}

/// What a phone scans: `trace-phone:<host>:<port>/<one-use code>`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PhoneCode {
    /// `host:port` on the tailnet.
    pub address: String,
    /// Traded for the phone's own key (`Request::Pair`), once.
    pub code: String,
}

impl PhoneCode {
    pub fn encode(&self) -> String {
        format!("{PHONE_PREFIX}{}/{}", self.address, self.code)
    }

    pub fn parse(code: &str) -> Result<PhoneCode, String> {
        if code.trim().starts_with(CODE_PREFIX) {
            return Err(
                "That code is for another computer. Use Pair a phone, under Mobile control."
                    .to_string(),
            );
        }
        let (address, code) = split(code, PHONE_PREFIX)?;
        Ok(PhoneCode { address, code })
    }
}

/// A code's address and secret, once both are what they should be.
fn split(code: &str, prefix: &str) -> Result<(String, String), String> {
    let bad = || "That isn't a trace pairing code.".to_string();
    let rest = code.trim().strip_prefix(prefix).ok_or_else(bad)?;
    let (address, secret) = rest.rsplit_once('/').ok_or_else(bad)?;
    let (host, port) = address.rsplit_once(':').ok_or_else(bad)?;
    if host.is_empty() || port.parse::<u16>().is_err() || !well_formed(secret) {
        return Err(bad());
    }
    if !is_tailnet_host(host) {
        return Err(OUTSIDE_TAILNET.to_string());
    }
    Ok((address.to_string(), secret.to_string()))
}

/// A host a peer's token may be sent to: a Tailscale address, so neither a pasted
/// code nor a saved peer can send it to a server somewhere else. Any `*.ts.net` name passes, another
/// tailnet's included: the check is "points at Tailscale", not "is my tailnet".
pub fn is_tailnet_host(host: &str) -> bool {
    let host = host
        .trim_matches(|c| c == '[' || c == ']')
        .to_ascii_lowercase();
    if host.ends_with(".ts.net") && host.len() > ".ts.net".len() {
        return host
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-');
    }
    if host.starts_with("fd7a:115c:a1e0:") {
        return host.bytes().all(|b| b.is_ascii_hexdigit() || b == b':');
    }
    // 100.64.0.0/10
    let mut parts = host.split('.').map(str::parse::<u8>);
    matches!(
        (
            parts.next(),
            parts.next(),
            parts.next(),
            parts.next(),
            parts.next()
        ),
        (
            Some(Ok(100)),
            Some(Ok(64..=127)),
            Some(Ok(_)),
            Some(Ok(_)),
            None
        )
    )
}

/// What to tell the user when a host fails [`is_tailnet_host`].
pub const OUTSIDE_TAILNET: &str =
    "That address is outside your tailnet, so trace won't send it a pairing token.";

#[cfg(test)]
#[path = "code_tests.rs"]
mod tests;

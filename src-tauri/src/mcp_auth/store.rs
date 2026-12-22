//! trace's own MCP logins, in a user-only file like every credential: per
//! server, the tokens it holds; per authorization server, the client trace is
//! registered as. Never Claude Code's tokens (refreshing those could rotate
//! them out from under the local CLI), never sent to the renderer, never logged.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

use super::catalog::Auth;
use super::oauth::{self, Client, TokenError, Tokens};
use crate::helpers::persist::{self, Style};

/// A server trace is logged in to.
#[derive(Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Grant {
    pub name: String,
    pub url: String,
    pub issuer: String,
    pub resource: String,
    pub token_endpoint: String,
    pub access_token: String,
    #[serde(default)]
    pub refresh_token: Option<String>,
    /// Epoch ms; None when the server didn't say.
    #[serde(default)]
    pub expires_at: Option<u64>,
    /// The client these tokens were issued to: only it can renew them. None on
    /// a login saved before this was kept (`File::clients` has it).
    #[serde(default)]
    pub client: Option<Client>,
    /// The server's reason for refusing to renew it. It isn't asked again: the
    /// login lasts until it expires, then takes a new one.
    #[serde(default)]
    pub refused: Option<String>,
}

impl Grant {
    /// Expired at `now`, with no way to renew it but logging in again.
    pub fn is_over(&self, now: u64) -> bool {
        self.expires_at.is_some_and(|at| at <= now)
            && (self.refresh_token.is_none() || self.refused.is_some())
    }
}

impl std::fmt::Debug for Grant {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "Grant({} {}, until {:?})",
            self.name, self.url, self.expires_at
        )
    }
}

/// A server added in trace, and where its agents get it.
#[derive(Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Added {
    pub name: String,
    pub url: String,
    pub auth: Auth,
    /// For `Key`: the header and the pasted value.
    #[serde(default)]
    pub key: Option<(String, String)>,
    /// Agents on this computer get it, through trace's proxy (`proxy`).
    pub local: bool,
    /// Agents in a cloud sandbox get it, the token added by its network.
    pub remote: bool,
    /// The service it is, for its logo: one of your own added from a
    /// self-hosted service's card (Metabase). None for any other.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub logo: Option<String>,
}

impl std::fmt::Debug for Added {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "Added({} {} {:?}, local {}, remote {}, key {})",
            self.name,
            self.url,
            self.auth,
            self.local,
            self.remote,
            self.key.is_some()
        )
    }
}

impl Added {
    /// Its address on trace's proxy: `/mcp-proxy/<slug>`.
    pub fn slug(&self) -> String {
        crate::helpers::slugify(&self.name)
    }
}

#[derive(Default, Serialize, Deserialize)]
struct File {
    /// By server URL: what's been added, and how it's used.
    #[serde(default)]
    servers: BTreeMap<String, Added>,
    /// By server URL.
    #[serde(default)]
    grants: BTreeMap<String, Grant>,
    /// By issuer: what trace is registered as there.
    #[serde(default)]
    clients: BTreeMap<String, Client>,
}

fn path() -> PathBuf {
    crate::helpers::trace_dir().join("mcp-logins.json")
}

fn read() -> File {
    persist::read_or_log::<File>(&path())
}

fn update<R>(f: impl FnOnce(&mut File) -> R) -> Result<R, String> {
    persist::update(&path(), Style::Pretty, f)
}

pub fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
}

/// Every server added in trace.
pub fn added() -> Vec<Added> {
    read().servers.into_values().collect()
}

/// Whether a server called `name` can be added: its tools' prefix is one no
/// other server has. `itself` are the URLs it's at, or was at.
fn name_free<'a>(
    servers: impl IntoIterator<Item = &'a Added>,
    name: &str,
    itself: &[&str],
) -> Result<(), String> {
    let slug = crate::helpers::slugify(name);
    let clash = servers
        .into_iter()
        .any(|s| !itself.iter().any(|u| super::same_url(u, &s.url)) && s.slug() == slug);
    if clash || slug == "trace" {
        return Err(format!("There's already a server called {name}."));
    }
    Ok(())
}

/// [`name_free`] among the servers added now: asked before a browser login, so
/// a taken name doesn't cost one.
pub fn check_name(name: &str, itself: &[&str]) -> Result<(), String> {
    name_free(read().servers.values(), name, itself)
}

/// Add (or replace) one. Its name must be one no other added server has.
pub fn add(server: Added) -> Result<(), String> {
    update(|f| {
        name_free(f.servers.values(), &server.name, &[&server.url])?;
        f.servers.insert(server.url.clone(), server);
        Ok(())
    })?
}

/// Where its agents get it.
pub fn set_use(url: &str, local: bool, remote: bool) -> Result<(), String> {
    update(|f| match f.servers.get_mut(url) {
        Some(s) => {
            s.local = local;
            s.remote = remote;
            Ok(())
        }
        None => Err("That server isn't added.".to_string()),
    })?
}

/// Remove it and trace's login to it.
pub fn remove(url: &str) -> Result<(), String> {
    update(|f| {
        f.servers.remove(url);
        f.grants.remove(url);
    })
}

/// Every server trace is logged in to.
pub fn grants() -> Vec<Grant> {
    read().grants.into_values().collect()
}

/// The client trace has logged in as at `issuer`. Only one a login came from
/// counts: a client ID typed wrong, saved by an older trace, isn't one.
pub fn client_for(issuer: &str) -> Option<Client> {
    proven_client(&read(), issuer)
}

fn proven_client(f: &File, issuer: &str) -> Option<Client> {
    let mut from_there = f.grants.values().filter(|g| g.issuer == issuer).peekable();
    from_there.peek()?;
    from_there
        .find_map(|g| g.client.clone())
        .or_else(|| f.clients.get(issuer).cloned())
}

/// A grant from tokens just received by `client`.
pub fn grant_from(
    name: &str,
    url: &str,
    d: &oauth::Discovered,
    client: &Client,
    t: Tokens,
) -> Grant {
    Grant {
        name: name.to_string(),
        url: url.to_string(),
        issuer: d.issuer.clone(),
        resource: d.resource.clone(),
        token_endpoint: d.token_endpoint.clone(),
        access_token: t.access_token,
        refresh_token: t.refresh_token,
        expires_at: t.expires_in.map(|s| now_ms() + s * 1000),
        client: Some(client.clone()),
        refused: None,
    }
}

/// Save a new login, and the client it was made as.
pub fn save_login(grant: &Grant) -> Result<(), String> {
    update(|f| insert_login(f, grant))
}

fn insert_login(f: &mut File, grant: &Grant) {
    if let Some(client) = &grant.client {
        let before = f.clients.insert(grant.issuer.clone(), client.clone());
        // Another server's login there may still need the client it was made as.
        for g in f.grants.values_mut().filter(|g| g.issuer == grant.issuer) {
            if g.client.is_none() {
                g.client = before.clone();
            }
        }
    }
    f.grants.insert(grant.url.clone(), grant.clone());
}

/// Note that the server won't renew `grant`, unless a newer login (another
/// trace's renewal, a login since) has replaced it.
fn save_refusal(grant: &Grant, why: &str) -> Result<(), String> {
    update(|f| {
        if let Some(g) = f.grants.get_mut(&grant.url) {
            if g.refresh_token == grant.refresh_token {
                g.refused = Some(why.to_string());
            }
        }
    })
}

pub fn save(grant: &Grant) -> Result<(), String> {
    update(|f| {
        f.grants.insert(grant.url.clone(), grant.clone());
    })
}

/// Refreshed when it has less than this left.
const REFRESH_WITHIN_MS: u64 = 10 * 60 * 1000;

/// Whether `grant` should be refreshed at `now`.
pub fn due(grant: &Grant, now: u64) -> bool {
    grant
        .expires_at
        .is_some_and(|at| at.saturating_sub(REFRESH_WITHIN_MS) <= now)
}

/// One refresh at a time, process-wide: held across read, refresh and save so
/// concurrent calls near expiry make one refresh (a rotating refresh token
/// can only be used once). No other lock is taken while it is held beyond the
/// logins file's own, which `read`/`save` take and release themselves.
static REFRESH: Mutex<()> = Mutex::new(());

/// `grant` with a token good for a while yet: refreshed (and saved) when it's
/// close to expiring and can be. Err when it has expired and can't be:
/// for good if the saved grant is now [`Grant::is_over`], else for now.
pub fn fresh(grant: Grant) -> Result<Grant, String> {
    if !due(&grant, now_ms()) {
        return Ok(grant);
    }
    fresh_with(
        grant,
        |url| read().grants.get(url).cloned(),
        |g, refresh| {
            let client = g
                .client
                .clone()
                .or_else(|| client_for(&g.issuer))
                .ok_or_else(|| TokenError::Refused("trace isn't registered there".to_string()))?;
            oauth::refresh(&g.token_endpoint, &client, &g.resource, refresh)
        },
        save,
        save_refusal,
    )
}

/// [`fresh`] over how to reload a grant, renew it and save it.
fn fresh_with(
    grant: Grant,
    current: impl Fn(&str) -> Option<Grant>,
    renew: impl Fn(&Grant, &str) -> Result<Tokens, TokenError>,
    store: impl Fn(&Grant) -> Result<(), String>,
    refuse: impl Fn(&Grant, &str) -> Result<(), String>,
) -> Result<Grant, String> {
    let _one_at_a_time = REFRESH.lock().unwrap_or_else(|e| e.into_inner());
    // Another call may have refreshed while this one waited.
    let Some(grant) = current(&grant.url) else {
        return Err(format!("Your {} login was removed.", grant.name));
    };
    if !due(&grant, now_ms()) {
        return Ok(grant);
    }
    let refresh = match grant.refresh_token.clone() {
        Some(refresh) if grant.refused.is_none() => refresh,
        _ => return over_or(grant),
    };
    match renew(&grant, &refresh) {
        Ok(t) => {
            let renewed = Grant {
                access_token: t.access_token,
                // A server may rotate it; else the old one stays good.
                refresh_token: t.refresh_token.or(Some(refresh)),
                expires_at: t.expires_in.map(|s| now_ms() + s * 1000),
                ..grant
            };
            store(&renewed)?;
            Ok(renewed)
        }
        Err(TokenError::Refused(why)) => {
            // Another trace may have used this refresh token first: its
            // renewal is as good.
            match current(&grant.url) {
                Some(theirs) if !due(&theirs, now_ms()) => return Ok(theirs),
                _ => refuse(&grant, &why)?,
            }
            over_or(Grant {
                refused: Some(why),
                ..grant
            })
        }
        Err(TokenError::Unavailable(why)) => match grant.expires_at {
            Some(at) if at <= now_ms() => {
                Err(format!("Couldn't renew your {} login. {why}", grant.name))
            }
            _ => Ok(grant),
        },
    }
}

/// Not renewable: still usable until it expires.
fn over_or(grant: Grant) -> Result<Grant, String> {
    if !grant.is_over(now_ms()) {
        return Ok(grant);
    }
    let why = match &grant.refused {
        Some(why) => format!(" and the server won't renew it ({why})"),
        None => String::new(),
    };
    Err(format!("Your {} login has expired{why}.", grant.name))
}

#[cfg(test)]
#[path = "store_tests.rs"]
mod tests;

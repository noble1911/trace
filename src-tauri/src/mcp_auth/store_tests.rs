use super::*;

fn grant(expires_at: Option<u64>) -> Grant {
    Grant {
        name: "sentry".into(),
        url: "https://mcp.sentry.dev/mcp".into(),
        issuer: "https://mcp.sentry.dev".into(),
        resource: "https://mcp.sentry.dev/mcp".into(),
        token_endpoint: "https://mcp.sentry.dev/oauth/token".into(),
        access_token: "secret-access".into(),
        refresh_token: Some("secret-refresh".into()),
        expires_at,
        client: None,
        refused: None,
    }
}

#[test]
fn refreshed_ten_minutes_before_it_expires() {
    let now = 1_000_000_000;
    assert!(!due(&grant(Some(now + 11 * 60 * 1000)), now));
    assert!(due(&grant(Some(now + 9 * 60 * 1000)), now));
    assert!(!due(&grant(None), now), "no expiry said: used as is");
}

#[test]
fn a_grant_never_shows_its_tokens() {
    let shown = format!("{:?}", grant(None));
    assert!(!shown.contains("secret"));
}

#[test]
fn concurrent_calls_near_expiry_refresh_once() {
    use std::sync::atomic::{AtomicUsize, Ordering};
    let stale = grant(Some(now_ms() + 1000));
    let saved = Mutex::new(stale.clone());
    let renewals = AtomicUsize::new(0);
    std::thread::scope(|s| {
        for _ in 0..2 {
            s.spawn(|| {
                let got = fresh_with(
                    stale.clone(),
                    |_| Some(saved.lock().unwrap().clone()),
                    |_, _| {
                        renewals.fetch_add(1, Ordering::SeqCst);
                        std::thread::sleep(std::time::Duration::from_millis(100));
                        Ok(Tokens {
                            access_token: "new".into(),
                            refresh_token: None,
                            expires_in: Some(3600),
                        })
                    },
                    |g| {
                        *saved.lock().unwrap() = g.clone();
                        Ok(())
                    },
                    |_, _| Ok(()),
                )
                .expect("fresh");
                assert_eq!(got.access_token, "new");
            });
        }
    });
    assert_eq!(renewals.load(Ordering::SeqCst), 1);
}

fn client(id: &str) -> Client {
    Client {
        client_id: id.into(),
        client_secret: None,
    }
}

const ISSUER: &str = "https://mcp.sentry.dev";

#[test]
fn a_client_id_that_never_logged_in_isnt_used_again() {
    let mut f = File::default();
    f.clients.insert(ISSUER.into(), client("typo"));
    assert_eq!(proven_client(&f, ISSUER), None);
    // A login saved before grants kept their client: the issuer's is its own.
    f.grants.insert("u".into(), grant(None));
    assert_eq!(proven_client(&f, ISSUER), Some(client("typo")));
}

#[test]
fn a_new_client_leaves_the_other_logins_there_their_own() {
    let mut f = File::default();
    f.clients.insert(ISSUER.into(), client("old"));
    f.grants.insert("other".into(), grant(None));
    let new = Grant {
        client: Some(client("new")),
        ..grant(None)
    };
    insert_login(&mut f, &new);
    assert_eq!(f.grants["other"].client, Some(client("old")));
    assert_eq!(f.grants[&new.url].client, Some(client("new")));
    assert_eq!(f.clients[ISSUER], client("new"));
}

/// One renewal of `stale` that fails with `err`, the file then holding `after`.
fn failed_renewal(stale: Grant, after: Grant, err: TokenError) -> (Result<Grant, String>, bool) {
    let reads = std::cell::Cell::new(0);
    let refused = std::cell::Cell::new(false);
    let got = fresh_with(
        stale.clone(),
        |_| {
            reads.set(reads.get() + 1);
            Some(if reads.get() == 1 {
                stale.clone()
            } else {
                after.clone()
            })
        },
        |_, _| Err(err.clone()),
        |_| Ok(()),
        |_, _| {
            refused.set(true);
            Ok(())
        },
    );
    (got, refused.get())
}

#[test]
fn a_refusal_ends_the_login_but_an_outage_doesnt() {
    let expired = grant(Some(1));
    let refusal = TokenError::Refused("invalid_grant".into());
    let (got, noted) = failed_renewal(expired.clone(), expired.clone(), refusal);
    assert!(got.expect_err("over").contains("invalid_grant"));
    assert!(noted);
    let outage = TokenError::Unavailable("Couldn't reach the server.".into());
    let (got, noted) = failed_renewal(expired.clone(), expired, outage);
    assert!(got
        .expect_err("not now")
        .starts_with("Couldn't renew your sentry login."));
    assert!(!noted, "asked again next time");
}

#[test]
fn another_traces_renewal_is_used_when_it_got_there_first() {
    let theirs = Grant {
        access_token: "theirs".into(),
        ..grant(Some(now_ms() + 3_600_000))
    };
    let refusal = TokenError::Refused("invalid_grant".into());
    let (got, noted) = failed_renewal(grant(Some(1)), theirs, refusal);
    assert_eq!(got.expect("theirs").access_token, "theirs");
    assert!(!noted);
}

#[test]
fn a_login_is_over_once_expired_with_no_renewal() {
    let expired = grant(Some(1));
    assert!(!expired.is_over(2), "it can still be renewed");
    let refused = Grant {
        refused: Some("no".into()),
        ..expired.clone()
    };
    assert!(refused.is_over(2) && !refused.is_over(0));
    let never = Grant {
        refresh_token: None,
        ..expired
    };
    assert!(never.is_over(2));
}

#[test]
fn a_name_is_free_unless_another_server_has_it() {
    let sentry = Added {
        name: "Sentry".into(),
        url: "https://mcp.sentry.dev/mcp".into(),
        auth: Auth::Oauth,
        key: None,
        local: true,
        remote: true,
        logo: None,
    };
    let all = [sentry];
    assert!(name_free(&all, "sentry", &["https://other.dev/mcp"]).is_err());
    assert!(name_free(&all, "sentry", &["https://mcp.sentry.dev/mcp/"]).is_ok());
    assert!(name_free(&all, "trace", &[]).is_err());
}

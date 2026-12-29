use super::*;

fn code() -> PairingCode {
    PairingCode {
        address: "100.101.102.103:47821".into(),
        token: new_token(),
    }
}

#[test]
fn tokens_are_fresh_and_well_formed() {
    let (a, b) = (new_token(), new_token());
    assert!(well_formed(&a) && well_formed(&b));
    assert_ne!(a, b);
}

#[test]
fn only_the_exact_token_is_accepted() {
    let token = new_token();
    assert!(accepts(&token, &token));
    assert!(!accepts(&token, &new_token()));
    assert!(!accepts(&token, ""));
    assert!(!accepts(&token, &token[..63]));
}

#[test]
fn re_pairing_an_address_keeps_its_id_and_takes_the_new_token() {
    let mut peers = Vec::new();
    let first = upsert(&mut peers, &code(), "mac-mini");
    let again = code();
    let second = upsert(&mut peers, &again, "mac-mini (renamed)");
    assert_eq!(peers.len(), 1);
    assert_eq!(first.id, second.id);
    assert_eq!(peers[0].token, again.token);
}

#[test]
fn the_renderer_summary_has_no_token() {
    let mut peers = Vec::new();
    let summary = upsert(&mut peers, &code(), "mac-mini");
    let json = serde_json::to_value(&summary).expect("serializes");
    assert!(json.get("token").is_none());
}

//! The phones paired with this computer. Each has a key of its own, so one can be
//! removed without the others pairing again. Only a hash is kept: the key itself goes
//! to the phone once, and is never logged or shown to the renderer.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::claude::render_bridge::constant_time_eq;
use crate::execution::peer::pairing::new_token;
use crate::helpers::persist::{self, Style};
use trace_peer::code::well_formed;

/// Names are a phone's own say-so.
const MAX_NAME: usize = 40;

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Phone {
    pub id: String,
    /// The app's own id for its install, so pairing again replaces this entry.
    pub device_id: String,
    pub name: String,
    key_hash: String,
    /// Unix ms.
    pub added_at: u64,
    #[serde(default)]
    pub last_seen: Option<u64>,
}

fn file() -> PathBuf {
    crate::helpers::trace_dir().join("phones.json")
}

fn hash(key: &str) -> String {
    format!("{:x}", Sha256::digest(key.as_bytes()))
}

pub fn list() -> Vec<Phone> {
    persist::read_or_log(&file())
}

/// Add a phone and return its key.
pub fn add(device_id: &str, name: &str, now: u64) -> Result<String, String> {
    persist::update(&file(), Style::Pretty, |phones: &mut Vec<Phone>| {
        insert(phones, device_id, name, now)
    })
}

/// The phone `key` belongs to.
pub fn admit(key: &str) -> Option<Phone> {
    find(&list(), key).cloned()
}

pub fn remove(id: &str) -> Result<(), String> {
    persist::update(&file(), Style::Pretty, |phones: &mut Vec<Phone>| {
        phones.retain(|p| p.id != id);
    })
}

/// What to call the phone with this id, in the activity log.
pub fn name_of(id: &str) -> String {
    let phones = list();
    let known = phones.into_iter().find(|p| p.id == id);
    known.map_or_else(|| tidy(""), |p| p.name)
}

/// Note when a phone was last connected.
pub fn seen(id: &str, now: u64) -> Result<(), String> {
    persist::update(&file(), Style::Pretty, |phones: &mut Vec<Phone>| {
        if let Some(p) = phones.iter_mut().find(|p| p.id == id) {
            p.last_seen = Some(now);
        }
    })
}

fn insert(phones: &mut Vec<Phone>, device_id: &str, name: &str, now: u64) -> String {
    let key = new_token();
    phones.retain(|p| device_id.is_empty() || p.device_id != device_id);
    phones.push(Phone {
        id: Uuid::new_v4().to_string(),
        device_id: device_id.chars().take(MAX_NAME).collect(),
        name: tidy(name),
        key_hash: hash(&key),
        added_at: now,
        last_seen: None,
    });
    key
}

fn tidy(name: &str) -> String {
    let name: String = name.chars().filter(|c| !c.is_control()).collect();
    let name: String = name.trim().chars().take(MAX_NAME).collect();
    if name.is_empty() {
        "Phone".to_string()
    } else {
        name
    }
}

fn find<'a>(phones: &'a [Phone], key: &str) -> Option<&'a Phone> {
    if !well_formed(key) {
        return None;
    }
    let given = hash(key);
    phones
        .iter()
        .find(|p| constant_time_eq(p.key_hash.as_bytes(), given.as_bytes()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_key_lets_its_own_phone_in_until_that_phone_is_removed() {
        let mut phones = Vec::new();
        let a = insert(&mut phones, "device-a", "Pixel", 1);
        let b = insert(&mut phones, "device-b", "Tablet", 1);
        assert_eq!(find(&phones, &a).expect("a").name, "Pixel");
        phones.retain(|p| p.name != "Pixel");
        assert!(find(&phones, &a).is_none());
        assert_eq!(find(&phones, &b).expect("b").name, "Tablet");
        assert!(find(&phones, "").is_none());
    }

    #[test]
    fn pairing_a_phone_again_replaces_it_and_ends_its_old_key() {
        let mut phones = Vec::new();
        let old = insert(&mut phones, "device-a", "Pixel", 1);
        let new = insert(&mut phones, "device-a", "Pixel", 2);
        assert_eq!(phones.len(), 1);
        assert!(find(&phones, &old).is_none());
        assert!(find(&phones, &new).is_some());
    }

    #[test]
    fn the_file_never_holds_a_key() {
        let mut phones = Vec::new();
        let key = insert(&mut phones, "device-a", "Pi\nxel ", 1);
        let saved = serde_json::to_string(&phones).expect("writes");
        assert!(!saved.contains(&key));
        assert!(saved.contains("Pixel"));
        assert_eq!(tidy(" \n"), "Phone");
    }
}

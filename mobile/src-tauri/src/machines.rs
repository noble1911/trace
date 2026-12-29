//! The machines this phone is paired with. Tokens stay on this side: the screens get
//! a [`Machine`]'s name and address, never its token. The file is in the app's private
//! storage, which backups are told to leave out (`AndroidManifest.xml`).

use std::path::Path;

use serde::{Deserialize, Serialize};
use trace_peer::code::PhoneCode;
use trace_peer::connect::{pair_phone, Peer};
use trace_peer::link::Connector;

/// How much newer a time has to be to be worth saving while a machine is connected, in ms.
/// It's heard from twice a minute, and nobody minds a few minutes a day later.
const SEEN_EVERY: u64 = 600_000;

#[derive(Serialize, Deserialize, Clone)]
pub struct Machine {
    /// Its address: one trace serves at one address, so pairing again replaces it.
    pub address: String,
    pub name: String,
    token: String,
    /// The number of the last alert it sent that was shown.
    #[serde(default)]
    pub last_alert: u64,
    /// When it was last heard from, unix ms: up to `SEEN_EVERY` old while it's connected.
    #[serde(default)]
    pub last_seen: Option<u64>,
}

impl Machine {
    /// It was heard from at `at`. Whether that's worth saving: always once it has gone.
    pub fn seen(&mut self, at: u64, is_gone: bool) -> bool {
        let is_old = self.last_seen.is_none_or(|last| at >= last + SEEN_EVERY);
        let is_new = self.last_seen != Some(at);
        if is_old || (is_gone && is_new) {
            self.last_seen = Some(at);
            return true;
        }
        false
    }

    pub fn peer(&self) -> Peer {
        Peer {
            id: self.address.clone(),
            name: self.name.clone(),
            address: self.address.clone(),
            token: self.token.clone(),
        }
    }
}

pub fn load(file: &Path) -> Vec<Machine> {
    std::fs::read(file)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

pub fn save(file: &Path, machines: &[Machine]) -> Result<(), String> {
    write(file, machines)
}

/// Save `value` as JSON.
pub fn write(file: &Path, value: &(impl Serialize + ?Sized)) -> Result<(), String> {
    let json = serde_json::to_vec(value).map_err(|e| e.to_string())?;
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    // Written beside it and moved over it, so a crash leaves the old list or the new.
    let next = file.with_extension("next");
    std::fs::write(&next, json).map_err(|e| e.to_string())?;
    std::fs::rename(&next, file).map_err(|e| e.to_string())
}

/// This phone, as a machine it pairs with sees it.
pub struct Me {
    /// "Pixel 9a".
    pub name: String,
    /// Made once per install, so pairing again replaces the old key there.
    pub id: String,
}

/// Trade a scanned or pasted code for a machine to connect to. Asks the machine for this
/// phone's key, so it blocks.
pub fn redeem(connector: &dyn Connector, code: &str, me: &Me) -> Result<Machine, String> {
    let code = PhoneCode::parse(code)?;
    let key = pair_phone(connector, &code, &me.name, &me.id)?;
    Ok(machine(code.address, key))
}

fn machine(address: String, token: String) -> Machine {
    let host = address.rsplit_once(':').map_or(&*address, |(h, _)| h);
    Machine {
        name: host.to_string(),
        address,
        token,
        last_alert: 0,
        last_seen: None,
    }
}

/// Add a machine, replacing one paired at the same address.
pub fn add(machines: &mut Vec<Machine>, machine: Machine) {
    machines.retain(|m| m.address != machine.address);
    machines.push(machine);
}

/// This install's id, made the first time.
pub fn device_id(file: &Path) -> Result<String, String> {
    if let Ok(id) = std::fs::read_to_string(file) {
        if !id.trim().is_empty() {
            return Ok(id.trim().to_string());
        }
    }
    let id = uuid::Uuid::new_v4().to_string();
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(file, &id).map_err(|e| e.to_string())?;
    Ok(id)
}

#[cfg(test)]
#[path = "machines_tests.rs"]
mod tests;

//! Every machine's line, and what the screens show of them. One thread per machine
//! (`line::keep`); each change updates the snapshot, tells the screens, and, for a
//! turn, raises an alert (`watcher`). There's one engine per process, and it needs no screens: on
//! Android the service starts it, and the app's window joins it if it's opened.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use parking_lot::Mutex;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use trace_peer::protocol::{Alert, Event, Request};
use trace_peer::ws::WsConnector;

use crate::asks::{self, Asks};
use crate::choices::Choices;
use crate::line::{keep, now_ms};
use crate::machines::{self, Machine, Me};
use crate::phone;
use crate::shown::{AgentRef, MachineView, Snapshot};
use crate::wake::Wake;
use crate::watcher::Watcher;

/// Sent with a fresh [`Snapshot`] whenever one changes.
const CHANGED: &str = "mobile-changed";
/// Part of a conversation: `{ address, event }`.
const CHAT: &str = "mobile-chat";
/// An alert was tapped: ask for `opened`.
#[cfg(target_os = "android")]
const OPENED: &str = "mobile-opened";
/// Beside the paired machines.
const CHOICES: &str = "alerts.json";
/// The machine gives up on a request after two minutes; this only backs that up.
const ANSWER_WITHIN: Duration = Duration::from_secs(150);

/// What the person holding the phone is looking at.
#[derive(Default)]
struct Screen {
    is_visible: bool,
    agent: Option<AgentRef>,
}

struct Running {
    address: String,
    wake: Arc<Wake>,
    asks: Arc<Asks>,
}

static SHARED: OnceLock<Arc<Engine>> = OnceLock::new();

pub struct Engine {
    started: AtomicBool,
    /// The app's window, once there is one.
    screens: Mutex<Option<AppHandle>>,
    file: PathBuf,
    paired: Mutex<Vec<Machine>>,
    /// The sorts of alert this phone wants.
    choices: Mutex<Choices>,
    running: Mutex<Vec<Running>>,
    pub(crate) shown: Mutex<Snapshot>,
    screen: Mutex<Screen>,
    /// The agent whose alert was tapped, until a screen shows it.
    opened: Mutex<Option<AgentRef>>,
}

impl Engine {
    /// This process's engine. The first call's `file` is the one it keeps.
    pub fn shared(file: PathBuf) -> Arc<Self> {
        SHARED
            .get_or_init(|| {
                let paired = machines::load(&file);
                let choices = Choices::load(&file.with_file_name(CHOICES));
                Arc::new(Engine {
                    started: AtomicBool::new(false),
                    screens: Mutex::default(),
                    file,
                    paired: Mutex::new(paired),
                    choices: Mutex::new(choices),
                    running: Mutex::default(),
                    shown: Mutex::default(),
                    screen: Mutex::default(),
                    opened: Mutex::default(),
                })
            })
            .clone()
    }

    /// The engine, if this process has started it.
    #[cfg(target_os = "android")]
    pub fn running() -> Option<Arc<Self>> {
        SHARED.get().cloned()
    }

    /// Send every change to `app`'s window from now on.
    pub fn show_on(&self, app: AppHandle) {
        *self.screens.lock() = Some(app);
    }

    /// Connect to every paired machine, the first time it's called.
    pub fn start(self: &Arc<Self>) {
        if self.started.swap(true, Ordering::Relaxed) {
            return;
        }
        let paired = self.paired.lock().clone();
        for m in paired {
            self.follow(m);
        }
        self.show_service();
    }

    pub fn snapshot(&self) -> Snapshot {
        self.shown.lock().clone()
    }

    /// Pair with the machine a code names. Blocking: it's asked for this phone's key.
    pub fn pair(self: &Arc<Self>, code: &str) -> Result<(), String> {
        let me = Me {
            name: phone::name(),
            id: machines::device_id(&self.file.with_file_name("device"))?,
        };
        let machine = machines::redeem(&WsConnector, code, &me)?;
        {
            let mut list = self.paired.lock();
            machines::add(&mut list, machine.clone());
            machines::save(&self.file, &list)?;
        }
        self.drop_line(&machine.address);
        self.follow(machine);
        self.show_service();
        Ok(())
    }

    pub fn forget(&self, address: &str) -> Result<(), String> {
        {
            let mut list = self.paired.lock();
            list.retain(|m| m.address != address);
            machines::save(&self.file, &list)?;
        }
        self.drop_line(address);
        self.show_service();
        self.tell();
        Ok(())
    }

    /// The number of the last alert shown from a machine.
    pub(crate) fn last_alert(&self, address: &str) -> u64 {
        let list = self.paired.lock();
        list.iter()
            .find(|m| m.address == address)
            .map_or(0, |m| m.last_alert)
    }

    /// Remember it, so it isn't shown again after a restart.
    pub(crate) fn saw_alert(&self, address: &str, seq: u64) {
        let mut list = self.paired.lock();
        let Some(machine) = list.iter_mut().find(|m| m.address == address) else {
            return;
        };
        machine.last_alert = machine.last_alert.max(seq);
        if let Err(e) = machines::save(&self.file, &list) {
            phone::log(&format!("Couldn't save the last alert: {e}"));
        }
    }

    pub(crate) fn wants(&self, alert: &Alert) -> bool {
        self.choices.lock().wants(alert)
    }

    pub fn choices(&self) -> Choices {
        self.choices.lock().clone()
    }

    pub fn choose(&self, choices: Choices) -> Result<(), String> {
        choices.save(&self.file.with_file_name(CHOICES))?;
        *self.choices.lock() = choices;
        Ok(())
    }

    /// The network is back: try every machine that's down, now.
    #[cfg(target_os = "android")]
    pub fn nudge(&self) {
        for r in self.running.lock().iter() {
            r.wake.nudge();
        }
    }

    fn drop_line(&self, address: &str) {
        self.running.lock().retain(|r| {
            if r.address == address {
                r.wake.stop();
            }
            r.address != address
        });
        self.shown.lock().machines.retain(|m| m.address != address);
    }

    fn follow(self: &Arc<Self>, machine: Machine) {
        let wake = Arc::new(Wake::default());
        let asks = Arc::new(Asks::default());
        asks.watch(self.screen.lock().is_visible);
        self.running.lock().push(Running {
            address: machine.address.clone(),
            wake: wake.clone(),
            asks: asks.clone(),
        });
        self.shown.lock().machines.push(MachineView::new(
            machine.address.clone(),
            machine.name.clone(),
        ));
        let watcher = Watcher {
            engine: self.clone(),
            address: machine.address.clone(),
            wake: wake.clone(),
        };
        std::thread::spawn(move || keep(&WsConnector, &machine.peer(), &watcher, &asks, &wake));
    }

    /// Send the screens what's changed. With nobody looking it waits: they read it all
    /// again when they're back.
    pub(crate) fn tell(&self) {
        if self.screen.lock().is_visible {
            self.emit(CHANGED, self.snapshot());
        }
    }

    pub(crate) fn show_chat(&self, address: &str, event: &Event) {
        self.emit(CHAT, json!({ "address": address, "event": event }));
    }

    fn emit(&self, name: &str, payload: impl serde::Serialize + Clone) {
        let screens = self.screens.lock().clone();
        if let Some(app) = screens {
            let _ = app.emit(name, payload);
        }
    }

    /// Ask a machine for something, and wait for how it went. Blocking.
    pub fn ask(&self, address: &str, request: Request) -> Result<Value, String> {
        if !asks::is_allowed(&request) {
            return Err("Not something a screen can ask for.".to_string());
        }
        // An agent that stopped for no clear reason: this says whether the phone asked.
        match &request {
            Request::Interrupt { .. } => self.log("Asked an agent to stop its turn".to_string()),
            Request::Stop { .. } => self.log("Asked an agent to stop".to_string()),
            _ => {}
        }
        let line = {
            let running = self.running.lock();
            running
                .iter()
                .find(|r| r.address == address)
                .map(|r| r.asks.clone())
        };
        let told = line
            .ok_or("That computer isn't paired any more.")?
            .ask(request)?;
        told.recv_timeout(ANSWER_WITHIN)
            .map_err(|_| "That computer didn't say how it went.".to_string())?
    }

    /// What's on the screen now: whether the app is open, and which agent it shows.
    pub fn look(&self, is_visible: bool, agent: Option<AgentRef>) {
        for r in self.running.lock().iter() {
            r.asks.watch(is_visible);
        }
        if let (true, Some(agent)) = (is_visible, &agent) {
            phone::lower(&agent.key());
        }
        *self.screen.lock() = Screen { is_visible, agent };
    }

    pub(crate) fn is_looking_at(&self, agent: &AgentRef) -> bool {
        let screen = self.screen.lock();
        screen.is_visible && screen.agent.as_ref() == Some(agent)
    }

    /// An alert was tapped.
    #[cfg(target_os = "android")]
    pub fn open(&self, key: &str) {
        *self.opened.lock() = AgentRef::from_key(key);
        self.emit(OPENED, ());
    }

    /// The agent whose alert was tapped, once.
    pub fn take_opened(&self) -> Option<AgentRef> {
        self.opened.lock().take()
    }

    pub(crate) fn log(&self, text: String) {
        // Also to logcat, so a trial can be read over USB. Never a token or a message.
        phone::log(&text);
        self.shown.lock().note(now_ms(), text);
    }

    /// Keep Android's notification in step, and take it away with nothing paired.
    pub(crate) fn show_service(&self) {
        let text = self.shown.lock().summary();
        phone::stay(text.as_deref());
    }
}

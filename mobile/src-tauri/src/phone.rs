//! Between Android and the connections, with no screen needed: `LinkService.kt` starts
//! them through `Link.kt`, and they raise alerts and keep its notification up to date
//! the same way back. Tauri's plugins can't do this, since they need its window.

use std::path::PathBuf;
use std::sync::OnceLock;

use jni::objects::{GlobalRef, JClass, JObject, JString, JValue};
use jni::sys::{jboolean, jlong};
use jni::{JNIEnv, JavaVM};

use crate::engine::Engine;

struct Bridge {
    vm: JavaVM,
    /// `Link`, held here because a Rust thread can't look the app's classes up.
    link: GlobalRef,
}

static BRIDGE: OnceLock<Bridge> = OnceLock::new();

/// Not known until the app's window says (`Link.shown`).
pub const HAS_SCREEN_LOCK: Option<bool> = None;

/// `Link.open`: connect to every machine paired in `folder`.
#[no_mangle]
pub extern "system" fn Java_com_obsidianos_trace_mobile_Link_open(
    mut env: JNIEnv,
    link: JClass,
    folder: JString,
) {
    match prepare(&mut env, &link, &folder) {
        Ok(folder) => Engine::shared(folder.join("machines.json")).start(),
        Err(e) => eprintln!("trace-mobile: couldn't start the connections: {e}"),
    }
}

/// `Link.networkBack`: Android has a network again.
#[no_mangle]
pub extern "system" fn Java_com_obsidianos_trace_mobile_Link_networkBack(_: JNIEnv, _: JClass) {
    if let Some(engine) = Engine::running() {
        engine.nudge();
    }
}

/// `Link.opened`: the alert named `key` was tapped.
#[no_mangle]
pub extern "system" fn Java_com_obsidianos_trace_mobile_Link_opened(
    mut env: JNIEnv,
    _: JClass,
    key: JString,
) {
    let key = env.get_string(&key).map(String::from);
    if let (Some(engine), Ok(key)) = (Engine::running(), key) {
        engine.open(&key);
    }
}

/// `Link.windowOpened`: the app was opened afresh, not come back to.
#[no_mangle]
pub extern "system" fn Java_com_obsidianos_trace_mobile_Link_windowOpened(_: JNIEnv, _: JClass) {
    if let Some(engine) = Engine::running() {
        engine.window_opened();
    }
}

/// `Link.windowLeft`: the app went out of sight. `at` is ms since the phone started.
#[no_mangle]
pub extern "system" fn Java_com_obsidianos_trace_mobile_Link_windowLeft(
    _: JNIEnv,
    _: JClass,
    at: jlong,
) {
    if let Some(engine) = Engine::running() {
        engine.window_left(at.unsigned_abs());
    }
}

/// `Link.windowShown`: it's in sight. Whether to keep it out of recent apps.
#[no_mangle]
pub extern "system" fn Java_com_obsidianos_trace_mobile_Link_windowShown(
    _: JNIEnv,
    _: JClass,
    at: jlong,
    has_screen_lock: jboolean,
) -> jboolean {
    let state = Engine::running().map(|e| e.window_shown(at.unsigned_abs(), has_screen_lock != 0));
    jboolean::from(state.is_none_or(|s| s.hides()))
}

fn prepare(env: &mut JNIEnv, link: &JClass, folder: &JString) -> jni::errors::Result<PathBuf> {
    if BRIDGE.get().is_none() {
        let bridge = Bridge {
            vm: env.get_java_vm()?,
            link: env.new_global_ref(link)?,
        };
        // Lost only to another call that has just set the same thing.
        let _ = BRIDGE.set(bridge);
    }
    Ok(PathBuf::from(String::from(env.get_string(folder)?)))
}

/// Call one of `Link`'s methods that takes strings and returns nothing.
fn call(method: &str, args: &[Option<&str>]) {
    let Some(bridge) = BRIDGE.get() else { return };
    let Ok(mut env) = bridge.vm.attach_current_thread() else {
        return;
    };
    let signature = format!("({})V", "Ljava/lang/String;".repeat(args.len()));
    // In a frame of its own: these threads never return to Java, which would free these.
    let done = env.with_local_frame(args.len() as i32 + 4, |env| {
        let mut strings = Vec::with_capacity(args.len());
        for arg in args {
            strings.push(match arg {
                Some(text) => JObject::from(env.new_string(text)?),
                None => JObject::null(),
            });
        }
        let values: Vec<JValue> = strings.iter().map(JValue::Object).collect();
        let class: &JClass = bridge.link.as_obj().into();
        env.call_static_method(class, method, &signature, &values)
            .map(|_| ())
    });
    if done.is_err() {
        // Prints what Java threw to logcat; left pending, it would end the process.
        let _ = env.exception_describe();
        let _ = env.exception_clear();
    }
}

/// Stay running with `text` in the permanent notification, or stop needing to.
pub fn stay(text: Option<&str>) {
    call("stay", &[text]);
}

/// Show an alert, with the sound Android has for that sort. A later one with the same
/// `key` replaces it.
pub fn raise(key: &str, title: &str, text: &str, needs_you: bool) {
    let method = if needs_you { "raiseAsk" } else { "raiseDone" };
    call(method, &[Some(key), Some(title), Some(text)]);
}

/// Take down the alert shown with `key`, if it's still up.
pub fn lower(key: &str) {
    call("lower", &[Some(key)]);
}

/// What this phone calls itself: "Pixel 9a".
pub fn name() -> String {
    read_name().unwrap_or_else(|| "Phone".to_string())
}

fn read_name() -> Option<String> {
    let mut env = BRIDGE.get()?.vm.attach_current_thread().ok()?;
    let name = env.with_local_frame(4, |env| {
        let model = env
            .get_static_field("android/os/Build", "MODEL", "Ljava/lang/String;")?
            .l()?;
        Ok::<_, jni::errors::Error>(String::from(env.get_string(&JString::from(model))?))
    });
    if name.is_err() {
        let _ = env.exception_clear();
    }
    name.ok().filter(|n| !n.trim().is_empty())
}

/// Write to logcat, so a trial can be read over USB.
pub fn log(text: &str) {
    call("log", &[Some(text)]);
}

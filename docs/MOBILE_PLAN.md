# trace for Android

A remote control for the traces on your tailnet. You pick a machine, see every session and
ticket agent it has, and run them: read, answer, start, stop. **No agent ever runs on the
phone.** iPhone isn't planned yet.

## Shape

- **`mobile/`**: a Tauri 2 Android app. Its screens are `src/mobile/`, which reuse the
  desktop's tokens, chat and cards. Its Rust side holds the connections.
- **`crates/trace-peer`**: the protocol, pairing code and client, shared with the desktop.
- **Each computer** serves its agents over the peer server it already has
  ([remote execution](REMOTE_EXECUTION_PLAN.md)), on its Tailscale address.

### Staying connected

Alerts come over the app's own connection, with no push service in between, so it has to
stay up while the phone sleeps.

- A foreground service (`LinkService`, type `connectedDevice`) owns the connections. Android
  requires its small permanent notification.
- Closing the app's window ends the process, because Tauri exits with its last window. The
  service is sticky, so Android starts it again and it reconnects through `Link.kt` →
  `phone.rs`, with no window. `Restart` does the same after a reboot or an update. Back from
  the first screen only puts the app away (`mobile_leave`).
- Silence is measured on the wall clock: a sleeping phone's monotonic clock stops.

Checked on an Android 15 emulator, with no battery exemption:

| Case | Result |
|---|---|
| Alert with the app open | shown and answered in 11 ms |
| Forced deep Doze, app in the background | on time |
| Forced deep Doze, app swiped away | on time |
| Swiped away | reconnected in 2 s |
| App updated, not opened | reconnected by itself |
| Phone restarted, not opened | reconnected by itself |
| Process paused and resumed, as a sleep does | stays connected |
| Network lost for 25 s | reconnected 1 s after it returned |

The first real phone dropped its connection at every sleep: Linux ends a wait on a socket
that has a timeout with "interrupted", which read as a lost connection.
`trace_peer::steady` carries on instead.

An emulator's processor never really suspends, so **a real phone still has to show** that
alerts arrive on time through hours of screen-off. If they don't, "Keep the processor
awake" is the fallback, at a battery cost.

### The lock

On by default on a phone that has a screen lock; without one there's nothing to ask for, and
the setting says so. It asks when the app opens and after more than a minute out of sight,
with Android's own prompt (`Proof.kt`: fingerprint, face or the phone's PIN), so trace never
holds a PIN.

- **It's kept in Rust** (`lock.rs`). While it's locked the window gets no list, no chat and no
  answers, whatever the page asks. Only the prompt's own result opens it.
- "Out of sight" is the activity stopping, as Android says it, so permission prompts, the
  camera and the keyboard don't count.
- The connections and alerts carry on. A tapped alert's agent opens once it's unlocked.
- While it's on, `FLAG_SECURE` hides the app in recent apps. That stops screenshots too,
  `adb screencap` included.

### Getting about

- `nav.ts` keeps where you are in the page's own history. Android's back goes through
  `backButton.ts`: a menu, sheet or picture closes first, then it goes back a screen. The
  WebView's own back skips a screen nobody touched, which an alert opens.
- An agent passed on the way to a tapped alert's isn't read (`shown::Tapped`), so its own
  alert stays up. Each alert is in a notification group of its own: Android bundles ungrouped
  ones, and a tap on the bundle doesn't say which was meant.

### The computer's side

Integrations → Tailscale → Mobile control. Off by default, and apart from "Let other
computers run sessions here": either switch makes the peer server listen, and each lets in
only its own clients (`peer::backend::Access`).

- **Pairing.** The QR code (`trace-phone:<address>/<code>`) works once, for five minutes, while
  it's on screen. The phone trades it (`Request::Pair`) for a key of its own. The computer keeps
  only the key's hash (`phones.json`), so removing one phone leaves the others paired, and hangs
  up on that one within a second.
- **Agents.** trace's window works out every agent's state, so it sends the list
  (`domains/phones/roster.ts`): every session's agents and every ticket that has had one,
  running or not, and scheduled runs while they run. `phones::roster` keeps it and sends
  phones what changed. Names and state only, never a folder's path. A row also has its
  ticket's status (read from its board every five minutes, and when a phone moves it), its
  running subagents and its PR.
- **Boards and new sessions.** A phone reads any connected board without changing the one
  the window shows, and moves, starts and adds cards through the functions agents' tools use
  (`domains/phones/boards.ts`, `newSession.ts`). Repos go to it by name. A card that could go
  in several asks the phone which.
- **Terminal agents.** Transcript is the conversation from Claude Code's own record; Screen is
  the terminal at the size it has on the computer, scaled to fit, and never resized.
- **Photos.** The phone shrinks each to 1568 px and 450 KB, which drops where it was taken,
  and sends it with the message. The camera's original is deleted.
- **The activity log** names the phone behind each thing done, and never holds what was said.
- **Chat.** `OpenChat` answers with the last rows, then live ones; `ChatBefore` scrolls back.
  Pages stay under 512 KB, a row holding whole files is cut, and a reply being written is sent
  five times a second rather than at every word.
- **Doing things.** Start, stop, send, answer, choose and interrupt go to the window as
  `phone-action`, which runs the function the desktop's own button uses
  (`domains/phones/actions.ts`). An answer names the ask it's for, so it can't land on the
  next one. A message to a stopped agent goes in with its start, as the first prompt: a
  terminal agent can animate for a minute before it goes quiet, so there's no telling when
  it could be typed to.
- **Alerts** are raised where the desktop decides to notify, whatever its own switches say, but
  not while someone is at the computer with that agent open. They're numbered, and a phone
  says the last it showed when it connects, so it hears what it missed if that still stands.
  An agent back at work takes its alert down. Each says what sort it is (a permission, a
  question, a plan, finished, finished with something running), and a phone turns each sort
  off for itself, or mutes one agent: the choice is kept in its Rust side, since alerts arrive with no screen. A turn that ends with only shells or monitors
  still running (a dev server) alerts phones too, naming them; subagents and workflows don't,
  as they wake the agent.
- **Staying reachable:** an option holds off idle sleep while Mobile control is on. A closed lid
  still sleeps.

To run a debug build beside the installed trace, give it `TRACE_DEV_PEER_PORT`.

## Steps

Each is its own pull request.

1. [x] **Prove the risky parts:** pair, connect over Tailscale, stay connected. Two and a
   half hours on a real phone: every alert answered, the slowest in 6.6 s.
2. [x] **The computer's side:** a Mobile control switch (Integrations → Tailscale, off by
   default, apart from "Let other computers run sessions here"); QR pairing with a one-use,
   five-minute code; a key per phone that can be removed; the full list of agents with live
   state, stopped ones and tickets included; joining any existing agent; chat over the
   connection; what's waiting, on connect; an option to keep the computer awake.
3. [ ] **Between two computers:** the desktop lists a paired computer's sessions and tickets
   and opens any of them. Today it can only start new ones there.
4. [x] **The first useful app:** machines, agents, and an agent's chat with its answers,
   start and stop; photos; alerts by type. A permission prompt and a question in a chat have
   been answered from a real phone; a plan hasn't yet.
5. [x] **New sessions and boards.**
6. [x] **Terminal agents** (Transcript, and the screen without resizing the desktop's),
   alerts per agent, and a fingerprint or PIN lock, on by default.
7. [~] **Ship:** an APK on each GitHub release. Built (see Releases below). *Left:* the
   signing key in the repo's secrets, and a first release to prove it.

Not in the first version: scheduled prompts, the Files, Tests and Browser tabs, merging PRs.

## Building

```bash
export ANDROID_HOME=… NDK_HOME=…           # and the Rust target, e.g. aarch64-linux-android
mobile/scripts/build-android.sh debug aarch64     # a phone; x86_64 for an emulator on a PC
```

`.github/workflows/android.yml` builds it on pull requests that touch it, and checks that
a release build keeps the classes and methods that are only looked up by name
(`mobile/scripts/check-apk.sh`, which reads their names from the source).

## Releases

Each GitHub release gets `trace-<tag>-android.apk`, for arm64 phones, from the `android`
job in `release.yml`. The desktop's update never waits for it. Its version is the tag's;
Android's version number comes from it (`mobile/scripts/version-code.sh`) and always rises.

The signing key is made once, by whoever runs the repo:

```bash
mobile/scripts/make-signing-key.sh <folder>                 # the key and its password
mobile/scripts/make-signing-key.sh <folder> --set-secrets   # add them to the repo's secrets
```

Without the secrets a release simply has no APK. Android only installs an update signed
with the same key, so keep a copy: if it's lost, every phone has to uninstall trace and
pair again. The same goes for moving from a debug build to a released one.

The key is only there for the last step, `sign-apk.sh`, after everything has been built.

The app asks GitHub once a day whether there's a newer release with an APK, and says so
(`newer.rs`). Only a released build asks; it sends nothing about the phone.

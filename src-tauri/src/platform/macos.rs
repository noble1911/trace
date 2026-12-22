//! The macOS adapter: the behaviour trace has always had.

use std::collections::HashMap;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};

use super::ports::{
    AgentEnvironment, Editor, EditorLauncher, Launcher, ProcessGroup, ProcessHost, SleepHold,
    SleepInhibitor, SoundFolder, SoundPlayer, ToolLocator,
};
use super::{unix, Os};

impl ProcessHost for Os {
    fn prepare(_command: &mut Command) {}

    fn is_alive(pid: u32) -> bool {
        unix::is_alive(pid)
    }

    fn started_at(pid: u32) -> Option<u64> {
        let pid = libc::c_int::try_from(pid).ok()?;
        let size = std::mem::size_of::<libc::proc_bsdinfo>() as libc::c_int;
        // SAFETY: `info` is plain data the call fills, and is only read if it filled it all.
        let info = unsafe {
            let mut info: libc::proc_bsdinfo = std::mem::zeroed();
            let buffer = std::ptr::addr_of_mut!(info).cast();
            let read = libc::proc_pidinfo(pid, libc::PROC_PIDTBSDINFO, 0, buffer, size);
            (read == size).then_some(info)?
        };
        Some(info.pbi_start_tvsec * 1_000_000 + info.pbi_start_tvusec)
    }

    fn end_with_trace(_pid: u32) {}

    fn end_orphan(pid: u32) {
        unix::end_orphan(pid);
    }

    /// Closing the PTY hangs up the agent's whole session.
    fn stop_tree(_pid: u32) {}

    fn pty_reports_exit() -> bool {
        true
    }

    fn own_group(command: &mut Command) {
        unix::own_group(command);
    }

    fn track_group(child: &Child) -> ProcessGroup {
        unix::track_group(child)
    }
}

impl ToolLocator for Os {
    fn executable_names(name: &str) -> Vec<String> {
        vec![name.to_string()]
    }

    fn user_tool_paths(home: &Path, name: &str) -> Vec<PathBuf> {
        unix::user_tool_paths(home, name)
    }

    /// An app opened from Finder or the Dock has a minimal `PATH` with no Homebrew.
    /// Tailscale from the Mac App Store installs no CLI; its app binary is one.
    fn system_tool_paths(name: &str) -> Vec<PathBuf> {
        let mut paths: Vec<PathBuf> = ["/usr/local/bin", "/opt/homebrew/bin"]
            .iter()
            .map(|dir| Path::new(dir).join(name))
            .collect();
        if name == "tailscale" {
            paths.push(PathBuf::from(
                "/Applications/Tailscale.app/Contents/MacOS/Tailscale",
            ));
        }
        paths
    }

    fn project_wrapper(dir: &Path, name: &str) -> PathBuf {
        dir.join(name)
    }

    fn pty_invocation(tool: &str) -> Vec<String> {
        vec![tool.to_string()]
    }
}

impl AgentEnvironment for Os {
    fn capture_env() -> HashMap<String, String> {
        unix::login_shell_env("/bin/zsh")
    }

    fn extra_path_dirs(home: &Path) -> Vec<PathBuf> {
        let mut dirs = vec![home.join(".local/bin")];
        dirs.extend(
            ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"]
                .iter()
                .map(PathBuf::from),
        );
        dirs
    }

    fn default_shell() -> String {
        unix::default_shell("/bin/bash")
    }

    fn shell_line(line: &str) -> Command {
        unix::shell_line(line)
    }
}

impl SoundPlayer for Os {
    /// macOS ships well-made alert sounds, and keeps the user's own beside them.
    fn sound_folders(home: &Path) -> Vec<SoundFolder> {
        vec![
            SoundFolder {
                path: PathBuf::from("/System/Library/Sounds"),
                source: "system",
            },
            SoundFolder {
                path: home.join("Library/Sounds"),
                source: "you",
            },
        ]
    }

    fn audio_extensions() -> &'static [&'static str] {
        &["aiff", "aif", "wav", "mp3", "m4a", "caf", "aac"]
    }

    fn play(path: &Path) -> io::Result<Child> {
        unix::play_with(&["afplay"], path)
    }
}

impl SleepInhibitor for Os {
    /// `caffeinate -i` stops idle sleep but lets the display sleep, and `-w` ties it to
    /// trace's pid, so it exits by itself if trace is killed.
    fn hold() -> Option<SleepHold> {
        let mut command = super::process::command("caffeinate");
        command.args(["-i", "-w", &std::process::id().to_string()]);
        unix::hold_with(command)
    }
}

impl EditorLauncher for Os {
    /// Bundle ids first, so an editor with no CLI on `PATH` still opens.
    fn launchers(editor: Editor) -> Vec<Launcher> {
        match editor {
            Editor::VsCode => vec![
                ("open", &["-b", "com.microsoft.VSCode"]),
                ("open", &["-b", "com.microsoft.VSCodeInsiders"]),
                ("open", &["-a", "Visual Studio Code"]),
                ("code", &[]),
            ],
            Editor::IntelliJ => vec![
                ("open", &["-b", "com.jetbrains.intellij"]),
                ("open", &["-b", "com.jetbrains.intellij.ce"]),
                ("open", &["-a", "IntelliJ IDEA"]),
                ("open", &["-a", "IntelliJ IDEA CE"]),
                ("idea", &[]),
            ],
            Editor::Cursor => vec![("open", &["-a", "Cursor"]), ("cursor", &[])],
        }
    }
}

impl super::ports::AppViewLayout for Os {
    /// In Tauri's multi-webview mode trace's webview is a child of the window with no
    /// AppKit autoresizing: only the bounds Tauri sets size it.
    fn sized_by_bounds() -> bool {
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn macos_ships_sounds_to_offer() {
        // Every Mac has this one; the listing is what fills the Settings picker.
        let home = dirs::home_dir().unwrap_or_default();
        let system = Os::sound_folders(&home).remove(0);
        assert_eq!(system.source, "system");
        assert!(system.path.join("Glass.aiff").is_file());
        assert!(Os::audio_extensions().contains(&"aiff"));
    }

    /// The real adapter: a `caffeinate` child exists while held and is gone after.
    #[test]
    fn hold_runs_caffeinate_until_released() {
        fn caffeinate_children() -> String {
            let out = crate::platform::process::command("pgrep")
                .args(["-P", &std::process::id().to_string(), "-x", "caffeinate"])
                .output()
                .expect("pgrep runs");
            String::from_utf8_lossy(&out.stdout).trim().to_string()
        }
        let hold = <super::Os as crate::platform::ports::SleepInhibitor>::hold()
            .expect("caffeinate starts");
        assert!(
            !caffeinate_children().is_empty(),
            "no caffeinate child while held"
        );
        drop(hold);
        assert!(
            caffeinate_children().is_empty(),
            "caffeinate outlived its hold"
        );
    }
}

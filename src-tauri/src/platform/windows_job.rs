//! Windows job objects: a process and everything it starts, stoppable together
//! even after the process itself has exited (see `ProcessHost::track_group`), or
//! ended by Windows when trace goes (`ProcessHost::end_with_trace`).

use std::os::windows::io::AsRawHandle;
use std::process::Child;
use std::sync::OnceLock;

use windows_sys::Win32::Foundation::{CloseHandle, FILETIME, HANDLE};
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
    SetInformationJobObject, TerminateJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};
use windows_sys::Win32::System::Threading::{
    GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA,
    PROCESS_TERMINATE,
};

/// An anonymous job object, closed on drop. Closing doesn't end its processes,
/// only [`Job::terminate`] does, unless it was made by [`kill_on_close`].
pub struct Job(isize);

// SAFETY: a job handle is a kernel object handle, usable from any thread.
unsafe impl Send for Job {}
unsafe impl Sync for Job {}

impl Job {
    /// End every process in the job.
    pub fn terminate(&self) {
        unsafe {
            TerminateJobObject(self.0 as HANDLE, 1);
        }
    }
}

impl Drop for Job {
    fn drop(&mut self) {
        unsafe {
            CloseHandle(self.0 as HANDLE);
        }
    }
}

/// A new job holding `child` (and, from now on, whatever it starts). `None` if
/// the job couldn't be made or the child couldn't join it.
pub fn assign(child: &Child) -> Option<Job> {
    unsafe {
        let handle = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if handle.is_null() {
            return None;
        }
        let job = Job(handle as isize);
        let joined = AssignProcessToJobObject(handle, child.as_raw_handle() as HANDLE) != 0;
        joined.then_some(job)
    }
}

/// A job whose processes Windows ends when the last handle to it closes.
pub fn kill_on_close() -> Option<Job> {
    // SAFETY: the handle is checked before use, and `info` outlives the call reading it.
    unsafe {
        let handle = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if handle.is_null() {
            return None;
        }
        let job = Job(handle as isize);
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        let set = SetInformationJobObject(
            handle,
            JobObjectExtendedLimitInformation,
            std::ptr::addr_of!(info).cast(),
            std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        ) != 0;
        set.then_some(job)
    }
}

/// Put `pid` in `job`. False if it couldn't join.
pub fn join(job: &Job, pid: u32) -> bool {
    // SAFETY: the handle is checked before use and closed on every path.
    unsafe {
        let process = OpenProcess(PROCESS_SET_QUOTA | PROCESS_TERMINATE, 0, pid);
        if process.is_null() {
            return false;
        }
        let joined = AssignProcessToJobObject(job.0 as HANDLE, process) != 0;
        CloseHandle(process);
        joined
    }
}

/// Have Windows end `pid`, and what it starts from now on, when trace's process
/// goes: quit, crash, killed, or `exit`ed by the updater's installer step. The one
/// job is never closed by trace. Its handle isn't inheritable, so no child can
/// keep it open.
pub fn end_with_trace(pid: u32) {
    static JOB: OnceLock<Option<Job>> = OnceLock::new();
    let joined = JOB
        .get_or_init(kill_on_close)
        .as_ref()
        .is_some_and(|job| join(job, pid));
    if !joined {
        eprintln!(
            "trace: process {pid} couldn't be tied to trace, so a crash may leave it running"
        );
    }
}

/// When `pid` started, in 100ns units since 1601.
pub fn started_at(pid: u32) -> Option<u64> {
    // SAFETY: the handle is checked before use and closed; the times are plain data.
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return None;
        }
        let mut times: [FILETIME; 4] = std::mem::zeroed();
        let [created, exited, kernel, user] = &mut times;
        let read = GetProcessTimes(process, created, exited, kernel, user) != 0;
        CloseHandle(process);
        let created = times[0];
        read.then_some((u64::from(created.dwHighDateTime) << 32) | u64::from(created.dwLowDateTime))
    }
}

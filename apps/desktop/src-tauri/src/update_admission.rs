// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
//! Purpose: Admit a signed native update only after a fresh verified offline backup.
//! Scope: Serializing handoff, draining the backend and running the bundled backup helper.
//! Does NOT belong: Downloading installers or browsing recovery archives.

use std::fs::{File, OpenOptions};
use std::io::Read;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use crate::paths::Paths;

pub static INSTALL_ACTIVE: AtomicBool = AtomicBool::new(false);
pub static DRAFT_DIRTY: AtomicBool = AtomicBool::new(false);
pub const SAVE_DRAFT: &str = "Save your Writing Desk draft before updating or closing TTSNative.";

#[tauri::command]
pub fn set_draft_dirty(dirty: bool) {
    DRAFT_DIRTY.store(dirty, Ordering::Release);
}

#[cfg(windows)]
pub fn explain_dirty_draft() {
    use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONWARNING, MB_OK, MB_SETFOREGROUND};
    let title: Vec<u16> = "TTSNative".encode_utf16().chain([0]).collect();
    let message: Vec<u16> = SAVE_DRAFT.encode_utf16().chain([0]).collect();
    // Both strings remain valid and NUL-terminated for the native call.
    unsafe {
        MessageBoxW(
            std::ptr::null_mut(),
            message.as_ptr(),
            title.as_ptr(),
            MB_OK | MB_ICONWARNING | MB_SETFOREGROUND,
        );
    }
}

#[cfg(not(windows))]
pub fn explain_dirty_draft() {}

pub struct InstallAttempt;

impl InstallAttempt {
    pub fn begin() -> Result<Self, String> {
        if DRAFT_DIRTY.load(Ordering::Acquire) {
            return Err(SAVE_DRAFT.into());
        }
        INSTALL_ACTIVE
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .map(|_| Self)
            .map_err(|_| "An update is already in progress.".into())
    }
}

impl Drop for InstallAttempt {
    fn drop(&mut self) {
        INSTALL_ACTIVE.store(false, Ordering::Release);
    }
}

pub fn admit<B, T>(
    drain: impl FnOnce() -> bool,
    backup: impl FnOnce() -> Option<B>,
    install: impl FnOnce(B) -> T,
) -> Result<T, String> {
    if !drain() {
        return Err("TTSNative could not safely finish library writes. The update was not started.".into());
    }
    let Some(reservation) = backup() else {
        return Err(
            "TTSNative could not create and verify a fresh Complete backup. The update was not started.".into(),
        );
    };
    Ok(install(reservation))
}

pub fn backup(paths: &Paths, version: &str) -> Option<File> {
    let mut command = Command::new(paths.runtime.join("python").join("ttsnative-backend.exe"));
    for (key, _) in std::env::vars_os() {
        if key.to_string_lossy().to_ascii_uppercase().starts_with("LTTS_") {
            command.env_remove(key);
        }
    }
    command
        .args(["-I", "-B", "-m", "ltts.native_update_backup"])
        .env("LTTS_ENV", "production")
        .env("LTTS_AGENT_KIND", "desktop")
        .env("LTTS_BUILD_VERSION", version)
        .env("LTTS_DATA_DIR", paths.data())
        .current_dir(paths.data())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    let mut child = command.spawn().ok()?;
    let deadline = Instant::now() + Duration::from_secs(600);
    while Instant::now() < deadline {
        match child.try_wait() {
            Ok(Some(status)) if status.success() => {
                let mut id = String::new();
                child.stdout.take()?.take(33).read_to_string(&mut id).ok()?;
                return reserve(paths, &id);
            }
            Ok(Some(_)) => return None,
            Ok(None) => std::thread::sleep(Duration::from_millis(100)),
            Err(_) => break,
        }
    }
    let _ = child.kill();
    let _ = child.wait();
    None
}

fn reserve(paths: &Paths, id: &str) -> Option<File> {
    if id.len() != 32 || !id.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return None;
    }
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        // Share reads only: do not allow writing, replacement or deletion during installer handoff.
        options.share_mode(1);
    }
    options
        .open(paths.data().join("recovery").join("portable").join(format!("{id}.zip")))
        .ok()
}

#[cfg(test)]
mod tests {
    use super::admit;
    use std::cell::RefCell;

    #[test]
    fn native_admission_never_invokes_installer_after_failed_drain_or_backup() {
        assert!(admit::<(), ()>(
            || false,
            || panic!("must not snapshot active writers"),
            |_| panic!("must not install")
        )
        .is_err());
        assert!(admit::<(), ()>(|| true, || None, |_| panic!("must not install without verification")).is_err());
    }

    #[test]
    fn native_admission_consumes_backup_in_the_attempt_that_created_it() {
        let events = RefCell::new(Vec::new());
        assert_eq!(
            admit(
                || {
                    events.borrow_mut().push("drained");
                    true
                },
                || {
                    events.borrow_mut().push("verified");
                    Some(())
                },
                |()| {
                    events.borrow_mut().push("installed");
                    7
                },
            ),
            Ok(7)
        );
        assert_eq!(events.into_inner(), ["drained", "verified", "installed"]);
    }
}

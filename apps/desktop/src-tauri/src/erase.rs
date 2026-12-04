// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
//! Purpose: Run confirmed data removal during the native Windows app's shutdown.
//! Scope: Accept one request, close WebView2, and report any incomplete removal after the server stops.
//! Does NOT belong: Window state persistence, uninstallers, or filesystem traversal.

use tauri::AppHandle;

#[cfg(windows)]
#[path = "erase_files.rs"]
mod files;

#[cfg(windows)]
use std::{sync::Mutex, time::Duration};
#[cfg(windows)]
use tauri::Manager;

#[derive(Default)]
pub struct EraseOnExit {
    #[cfg(windows)]
    plan: Mutex<Option<files::Plan>>,
}

#[tauri::command]
#[cfg(windows)]
pub fn delete_user_data(app: AppHandle) -> Result<(), String> {
    if crate::update_admission::INSTALL_ACTIVE.load(std::sync::atomic::Ordering::Acquire) {
        return Err("Wait for the update to finish before removing app data.".into());
    }
    let pending = app.state::<EraseOnExit>();
    let mut planned = pending
        .plan
        .lock()
        .map_err(|_| "TTSNative couldn't prepare data removal.")?;
    if planned.is_some() {
        return Ok(());
    }

    let path = app.path();
    let state = app.state::<crate::AppState>();
    let identifier = &app.config().identifier;
    let local = path.local_data_dir().map_err(|error| error.to_string())?;
    let roaming = path.config_dir().map_err(|error| error.to_string())?;
    let config = path.app_config_dir().map_err(|error| error.to_string())?;
    if local.join(identifier) != state.paths.root || roaming.join(identifier) != config {
        return Err("TTSNative couldn't verify its Windows data locations.".into());
    }
    let window = app
        .get_webview_window("main")
        .ok_or("The TTSNative window is already closed.")?;
    let plan = files::Plan::prepare(&local, &roaming, identifier)
        .map_err(|error| format!("TTSNative couldn't safely prepare data removal. {error}"))?;
    *planned = Some(plan);
    // destroy requests normal native teardown without leaving a WebView2 profile open. It queues
    // the destruction on Tauri's event loop, so exit cleanup can take the plan after this returns.
    if let Err(error) = window.destroy() {
        *planned = None;
        return Err(format!("TTSNative couldn't close its window. {error}"));
    }
    Ok(())
}

#[tauri::command]
#[cfg(not(windows))]
pub fn delete_user_data(_app: AppHandle) -> Result<(), String> {
    Err("Deleting data from the app is only available on Windows.".into())
}

#[cfg(windows)]
pub fn finish(app: &AppHandle) {
    let pending = app.state::<EraseOnExit>();
    let Some(plan) = pending.plan.lock().ok().and_then(|mut plan| plan.take()) else {
        return;
    };
    if !app.webview_windows().is_empty() {
        show_failure("The reading window was still open.".into());
        return;
    }
    let errors = plan.erase(Duration::from_secs(30));
    if !errors.is_empty() {
        show_failure(errors.join("\n"));
    }
}

#[cfg(not(windows))]
pub fn finish(_app: &AppHandle) {}

#[cfg(windows)]
fn show_failure(details: String) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK, MB_SETFOREGROUND};

    let message = format!(
        "TTSNative couldn't delete all of its data. Some files may remain. Close any apps using those files, then reopen TTSNative and try again.\n\n{details}"
    );
    let message: Vec<u16> = message.encode_utf16().chain([0]).collect();
    let title: Vec<u16> = "TTSNative data removal".encode_utf16().chain([0]).collect();
    // The web window is gone. Use the operating system's own dialog with no parent window.
    // Both strings are NUL-terminated and remain alive for the duration of the call.
    unsafe {
        MessageBoxW(
            std::ptr::null_mut(),
            message.as_ptr(),
            title.as_ptr(),
            MB_OK | MB_ICONERROR | MB_SETFOREGROUND,
        );
    }
}

// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
//! Purpose: Find, download, verify and install official TTSNative updates from GitHub Releases.
//! Scope: Commands for the web UI: check (automatic at most every 12 hours, or on request), remind me
//!   later (3 days, for that version only), turn automatic checks on or off, and install. Tauri's
//!   updater only accepts a stable release newer than this build, and only after its minisign
//!   signature matches the public key built into the app; the server is stopped before the signed
//!   installer replaces the program files, and restarted if the installer can't be launched. A
//!   Microsoft Store build (the `store` feature) never checks or installs: the Store updates it.
//! Does NOT belong: The update endpoint and public key (tauri.conf.json) or how updates are shown
//!   (apps/web/src/features/updates).

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager};
mod transport;

use crate::prefs::{self, FoundUpdate, Prefs};
use crate::AppState;

const RECHECK_AFTER_S: u64 = 12 * 60 * 60;
const REMIND_AFTER_S: u64 = 3 * 24 * 60 * 60;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase", tag = "status")]
pub enum CheckResult {
    Available {
        update: FoundUpdate,
    },
    Snoozed {
        update: FoundUpdate,
    },
    UpToDate,
    /// GitHub answered, but no release carries an update manifest yet (before the first release that
    /// ships one): not a connection problem, and nothing to remember.
    NoRelease,
    Disabled,
    NotDue,
    /// This copy came from the Microsoft Store, which delivers its updates.
    Store,
    Failed {
        message: String,
    },
}

/// What the release address said.
enum Fetched {
    Update(FoundUpdate),
    UpToDate,
    NoRelease,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase", tag = "event")]
pub enum InstallEvent {
    Backup,
    Retrying {
        attempt: usize,
        attempts: usize,
        download: bool,
    },
    Downloading {
        downloaded: u64,
        total: Option<u64>,
    },
    Verifying,
    Installing,
}

#[tauri::command]
pub async fn update_check(app: AppHandle, manual: bool, reference: String) -> CheckResult {
    if cfg!(feature = "store") {
        return CheckResult::Store;
    }
    let state = app.state::<AppState>();
    let saved = state.prefs.get();
    let now = prefs::now();
    if !manual {
        if !saved.auto_check {
            return CheckResult::Disabled;
        }
        if saved
            .last_check
            .is_some_and(|last| now.saturating_sub(last) < RECHECK_AFTER_S)
        {
            return remembered(&app, &saved, now);
        }
    }
    match fetch(&app, &reference).await {
        Ok(Fetched::NoRelease) => CheckResult::NoRelease,
        Ok(fetched) => {
            let found = match &fetched {
                Fetched::Update(update) => Some(update.clone()),
                _ => None,
            };
            state.prefs.update(|prefs| {
                prefs.last_check = Some(now);
                prefs.last_found = found;
            });
            match fetched {
                Fetched::Update(update) if !manual && saved.is_snoozed(&update.version, now) => {
                    CheckResult::Snoozed { update }
                }
                Fetched::Update(update) => CheckResult::Available { update },
                _ => CheckResult::UpToDate,
            }
        }
        Err(message) => CheckResult::Failed { message },
    }
}

#[tauri::command]
pub fn update_snooze(app: AppHandle, version: String) {
    let until = prefs::now() + REMIND_AFTER_S;
    app.state::<AppState>().prefs.update(|prefs| {
        prefs.snoozed_version = Some(version);
        prefs.snoozed_until = Some(until);
    });
}

#[tauri::command]
pub fn update_set_auto(app: AppHandle, enabled: bool) {
    app.state::<AppState>().prefs.update(|prefs| prefs.auto_check = enabled);
}

#[tauri::command]
pub async fn update_install(
    app: AppHandle,
    version: String,
    reference: String,
    on_event: Channel<InstallEvent>,
) -> Result<(), String> {
    if cfg!(feature = "store") {
        return Err(FROM_STORE.to_string());
    }
    let attempt = crate::update_admission::InstallAttempt::begin()?;
    let update = manifest(&app, &reference, Some(&on_event))
        .await
        .map_err(|_| UNREACHABLE.to_string())?
        .ok_or_else(|| "TTSNative is already up to date.".to_string())?;
    if update.version != version {
        return Err("The available version changed. Check for updates again before installing.".into());
    }
    let bytes = transport::read(
        || {
            let progress = &on_event;
            let mut downloaded = 0_u64;
            update.download(
                move |chunk, total| {
                    downloaded += chunk as u64;
                    let _ = progress.send(InstallEvent::Downloading { downloaded, total });
                },
                move || {
                    let _ = progress.send(InstallEvent::Verifying);
                },
            )
        },
        |detail| log_read(&app, &reference, "download", &detail),
        |attempt, attempts| retry_event(&on_event, attempt, attempts, true),
    )
    .await
    .map_err(|_| NOT_VERIFIED.to_string())?;
    if crate::update_admission::DRAFT_DIRTY.load(std::sync::atomic::Ordering::Acquire) {
        return Err(crate::update_admission::SAVE_DRAFT.into());
    }
    let backup_app = app.clone();
    let backup_progress = on_event.clone();
    let outcome = tauri::async_runtime::spawn_blocking(move || {
        let server = backup_app.state::<AppState>();
        crate::update_admission::admit(
            || server.backend.stop_for_update(),
            || {
                let _ = backup_progress.send(InstallEvent::Backup);
                crate::update_admission::backup(&server.paths, &backup_app.package_info().version.to_string())
            },
            |_reservation| {
                if crate::update_admission::DRAFT_DIRTY.load(std::sync::atomic::Ordering::Acquire) {
                    return Err(crate::update_admission::SAVE_DRAFT.into());
                }
                let _ = on_event.send(InstallEvent::Installing);
                crate::backend::note(&server.paths, &format!("installing update {}", update.version));
                update.install(bytes).map_err(|_| {
                    log_read(&backup_app, &reference, "installer", "launch failed");
                    NOT_STARTED.to_string()
                })
            },
        )
        .and_then(|result| result)
    })
    .await
    .map_err(|_| "The update backup worker stopped unexpectedly.".to_string())
    .and_then(|result| result);
    if let Err(error) = outcome {
        drop(attempt);
        crate::launch(app.clone());
        return Err(error);
    }
    Ok(())
}

fn log_read(app: &AppHandle, reference: &str, stage: &str, detail: &str) {
    let reference = transport::reference(reference);
    crate::backend::note(
        &app.state::<AppState>().paths,
        &format!("update {reference} stage={stage} {detail}"),
    );
}

fn retry_event(channel: &Channel<InstallEvent>, attempt: usize, attempts: usize, download: bool) {
    let _ = channel.send(InstallEvent::Retrying {
        attempt,
        attempts,
        download,
    });
}

async fn manifest(
    app: &AppHandle,
    reference: &str,
    channel: Option<&Channel<InstallEvent>>,
) -> tauri_plugin_updater::Result<Option<tauri_plugin_updater::Update>> {
    let updater =
        transport::updater(app).inspect_err(|_| log_read(app, reference, "manifest", "configuration failed"))?;
    transport::read(
        || updater.check(),
        |detail| log_read(app, reference, "manifest", &detail),
        |attempt, attempts| {
            if let Some(channel) = channel {
                retry_event(channel, attempt, attempts, false);
            }
        },
    )
    .await
}

async fn fetch(app: &AppHandle, reference: &str) -> Result<Fetched, String> {
    match manifest(app, reference, None).await {
        Ok(Some(update)) => Ok(Fetched::Update(FoundUpdate {
            version: update.version.clone(),
            date: update.date.map(|date| date.date().to_string()),
            notes: update.body.clone(),
        })),
        Ok(None) => Ok(Fetched::UpToDate),
        // Tauri groups non-success HTTP statuses, including a missing manifest, here.
        Err(tauri_plugin_updater::Error::ReleaseNotFound) => Ok(Fetched::NoRelease),
        Err(_) => Err(UNREACHABLE.to_string()),
    }
}

/// What a check found earlier, while it's too soon to ask GitHub again.
fn remembered(app: &AppHandle, saved: &Prefs, now: u64) -> CheckResult {
    let current = &app.package_info().version;
    match &saved.last_found {
        Some(update) if is_newer(&update.version, current) => {
            if saved.is_snoozed(&update.version, now) {
                CheckResult::Snoozed { update: update.clone() }
            } else {
                CheckResult::Available { update: update.clone() }
            }
        }
        _ => CheckResult::NotDue,
    }
}

fn is_newer(candidate: &str, current: &semver::Version) -> bool {
    semver::Version::parse(candidate).is_ok_and(|version| version > *current)
}

const FROM_STORE: &str = "This copy of TTSNative is updated by the Microsoft Store.";
const NOT_VERIFIED: &str = "The update couldn't be downloaded and verified, so nothing was changed.";
const NOT_STARTED: &str = "The update couldn't be started, so TTSNative kept the current version.";
const UNREACHABLE: &str = "TTSNative couldn't check for updates. Check your internet connection, or download the \
     latest version from ttsnative.com.";

#[cfg(test)]
mod tests {
    use super::is_newer;

    #[test]
    fn only_a_newer_version_counts_as_an_update() {
        let current = semver::Version::parse("2.1.0").unwrap();
        assert!(is_newer("2.1.1", &current));
        assert!(is_newer("3.0.0", &current));
        assert!(!is_newer("2.1.0", &current));
        assert!(!is_newer("2.0.9", &current));
        assert!(!is_newer("not a version", &current));
        let development = semver::Version::parse("2.1.0-dev.4+feat-x.abc").unwrap();
        assert!(is_newer("2.1.0", &development));
    }
}

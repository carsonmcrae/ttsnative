// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
//! Purpose: Recover from short network interruptions while fetching a Direct update.
//! Scope: Retry safe reads only. Record the stage and typed failure without logging URLs,
//!   redirects, response text, paths or signature contents.
//! Does NOT belong: Verification policy, stopping the backend, backups or installing anything.

use std::error::Error as _;
use std::future::Future;
use std::time::Duration;
use tauri_plugin_updater::{Error, Result, Updater, UpdaterExt};

const DELAYS: [u64; 3] = [1, 3, 8];

pub(super) fn updater(app: &tauri::AppHandle) -> Result<Updater> {
    app.updater_builder()
        // Bound metadata requests. Tauri does not propagate this deadline to the installer.
        .timeout(Duration::from_secs(30))
        .configure_client(|client| {
            client
                .connect_timeout(Duration::from_secs(10))
                // An idle connection must not hold the update dialog forever, but a slow
                // connection still needs time to finish a several-hundred-MB download.
                .read_timeout(Duration::from_secs(45))
                .retry(reqwest::retry::never())
        })
        .build()
}

#[derive(Debug, PartialEq)]
enum Failure {
    Timeout,
    Dns,
    Connect,
    Interrupted,
    Send,
    Http(u16),
    Tls,
    InvalidResponse,
    NoManifest,
    Verification,
    Other,
}

impl Failure {
    fn can_retry(&self) -> bool {
        matches!(
            self,
            Self::Timeout
                | Self::Dns
                | Self::Connect
                | Self::Interrupted
                | Self::Send
                | Self::Http(408 | 500 | 502 | 503 | 504)
        )
    }
}

// Tauri 2.14 exposes non-success download responses only as Error::Network text.
// Do not infer retryability from arbitrary messages, authorization failures or rate limits.
fn download_status(description: &str) -> Option<u16> {
    description
        .strip_prefix("Download request failed with status: ")?
        .split_ascii_whitespace()
        .next()?
        .parse()
        .ok()
}

fn classify(error: &Error) -> Failure {
    match error {
        Error::Reqwest(e) => request_failure(e),
        Error::Network(message) => download_status(message).map_or(Failure::Other, Failure::Http),
        Error::ReleaseNotFound => Failure::NoManifest,
        Error::Serialization(_) => Failure::InvalidResponse,
        Error::Minisign(_) | Error::SignedVersionMismatch { .. } | Error::MissingSignedVersion => Failure::Verification,
        _ => Failure::Other,
    }
}

fn request_failure(error: &reqwest::Error) -> Failure {
    let mut source = error.source();
    while let Some(cause) = source {
        if cause.is::<serde_json::Error>() {
            return Failure::InvalidResponse;
        }
        if cause.is::<rustls::Error>()
            || cause
                .downcast_ref::<std::io::Error>()
                .is_some_and(|e| e.kind() == std::io::ErrorKind::InvalidData)
        {
            return Failure::Tls;
        }
        source = cause.source();
    }
    if let Some(status) = error.status() {
        Failure::Http(status.as_u16())
    } else if error.is_timeout() {
        Failure::Timeout
    } else if error.is_dns() {
        Failure::Dns
    } else if error.is_connect() {
        Failure::Connect
    } else if error.is_body() || error.is_decode() {
        Failure::Interrupted
    } else if error.is_request() {
        Failure::Send
    } else {
        Failure::InvalidResponse
    }
}

// Keep a Winsock or other OS error code when available. An error's Display text can
// contain signed redirect URLs. Do not write the raw request or source chain to disk.
fn os_code(error: &Error) -> Option<i32> {
    let mut source = error.source();
    while let Some(cause) = source {
        if let Some(code) = cause
            .downcast_ref::<std::io::Error>()
            .and_then(std::io::Error::raw_os_error)
        {
            return Some(code);
        }
        source = cause.source();
    }
    None
}

pub(super) fn reference(value: &str) -> &str {
    if value.len() == 20 && value.starts_with("TTS-") && value[4..].bytes().all(|c| c.is_ascii_hexdigit()) {
        value
    } else {
        "unavailable"
    }
}

/// Each call is a single read, never the whole install command. A new download owns
/// its buffer and progress counter. Tauri still verifies the complete result.
pub(super) async fn read<T, F: Future<Output = Result<T>>>(
    mut request: impl FnMut() -> F,
    mut record: impl FnMut(String),
    mut retrying: impl FnMut(usize, usize),
) -> Result<T> {
    let mut delays = DELAYS.into_iter();
    let mut attempt = 1;
    loop {
        let error = match request().await {
            Ok(value) => {
                if attempt > 1 {
                    record(format!("attempt={attempt} recovered"));
                }
                return Ok(value);
            }
            Err(error) => error,
        };
        let reason = classify(&error);
        let wait = delays.next().filter(|_| reason.can_retry());
        let os = os_code(&error).map_or_else(String::new, |code| format!(" os={code}"));
        record(format!(
            "attempt={attempt} reason={reason:?}{os} retry_seconds={}",
            wait.unwrap_or(0)
        ));
        let Some(seconds) = wait else {
            return Err(error);
        };
        attempt += 1;
        retrying(attempt, DELAYS.len() + 1);
        tokio::time::sleep(Duration::from_secs(seconds)).await;
    }
}

#[cfg(test)]
mod tests;

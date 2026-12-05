// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
//! Purpose: Correlate an error on the bundled start-up page with a persistent desktop log entry.
//! Scope: Opaque references and a fixed set of failure codes, including splash watchdog errors.
//! Does NOT belong: Publishing reports, storing exception text, or running the backend.

use std::hash::{BuildHasher, RandomState};

use serde::Deserialize;
use tauri::{AppHandle, Manager};

use crate::{backend::append_note, paths::Paths, AppState};

#[derive(Deserialize)]
pub(crate) enum StartupCode {
    #[serde(rename = "backend_start_failed")]
    StartFailed,
    #[serde(rename = "backend_retry_failed")]
    RetryFailed,
    #[serde(rename = "backend_status_unavailable")]
    StatusUnavailable,
    #[serde(rename = "backend_start_timeout")]
    StartTimeout,
    #[serde(rename = "backend_window_unavailable")]
    WindowUnavailable,
}

impl StartupCode {
    fn label(&self) -> &'static str {
        match self {
            Self::StartFailed => "backend_start_failed",
            Self::RetryFailed => "backend_retry_failed",
            Self::StatusUnavailable => "backend_status_unavailable",
            Self::StartTimeout => "backend_start_timeout",
            Self::WindowUnavailable => "backend_window_unavailable",
        }
    }
}

pub(crate) fn new_id() -> String {
    format!("TTS-{:016x}", RandomState::new().hash_one(()))
}

fn valid_id(id: &str) -> bool {
    id.strip_prefix("TTS-").is_some_and(|hex| {
        hex.len() == 16
            && hex
                .bytes()
                .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
    })
}

pub(crate) fn record(paths: &Paths, id: &str, code: StartupCode) -> Result<(), &'static str> {
    if !valid_id(id) {
        return Err("Invalid start-up error reference.");
    }
    append_note(paths, &format!("startup failure error_id={id} code={}", code.label()))
        .map_err(|_| "The start-up error could not be saved.")
}

#[tauri::command]
pub(crate) fn startup_error_report(app: AppHandle, error_id: String, code: StartupCode) -> Result<(), &'static str> {
    record(&app.state::<AppState>().paths, &error_id, code)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn references_are_opaque_and_only_fixed_codes_can_be_received() {
        let first = new_id();
        let second = new_id();
        assert!(valid_id(&first) && valid_id(&second));
        assert_ne!(first, second);
        assert!(!valid_id("TTS-0123456789abcdef\n"));
        assert!(!valid_id("TTS-0123456789ABCDEF"));
        assert!(serde_json::from_str::<StartupCode>(r#""backend_status_unavailable""#).is_ok());
        assert!(serde_json::from_str::<StartupCode>(r#""private-path-or-token""#).is_err());
    }
}

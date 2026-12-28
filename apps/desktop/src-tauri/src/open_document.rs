// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
//! Purpose: Deliver documents selected with Windows Open with or Finder in arrival order.
//! Scope: Bound the native queue and stream each file to the bundled loopback importer.
//! Does NOT belong: Browser-supplied paths, validating document contents, or choosing the reader route.

use std::ffi::OsStr;
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use reqwest::{header::CONTENT_LENGTH, redirect::Policy, Body, Client, Url};
use serde::{Deserialize, Serialize};
use tauri::{ipc::Channel, State};

use crate::open_document_queue::{OpenDocumentQueue, Selection};
use crate::AppState;

const UNREADABLE: &str = "The selected document is no longer readable.";
const CONNECTION_LOST: &str = "The selected file could not be sent to TTSNative. Make sure the app is running and the file is still available, then try again.";

#[derive(Default)]
pub struct PendingDocument {
    queue: Mutex<OpenDocumentQueue>,
    import_lock: tokio::sync::Mutex<()>,
}

impl PendingDocument {
    pub fn enqueue(&self, paths: impl Iterator<Item = PathBuf>) -> bool {
        self.queue.lock().is_ok_and(|mut queue| queue.enqueue(paths))
    }

    pub fn available(&self) -> bool {
        self.queue.lock().is_ok_and(|queue| queue.available())
    }

    pub fn retry_route(&self) {
        if let Ok(mut queue) = self.queue.lock() {
            queue.retry_route();
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportProgress {
    size_bytes: u64,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResults {
    last_imported_id: Option<String>,
    failed_files: usize,
    first_failed_file: Option<String>,
    first_failure: Option<String>,
    overflowed: bool,
}

impl ImportResults {
    fn record(&mut self, path: &Path, result: Result<ImportedDocument, String>) {
        match result {
            Ok(document) => self.last_imported_id = Some(document.id),
            Err(error) => {
                self.failed_files = self.failed_files.saturating_add(1);
                if self.first_failure.is_none() {
                    self.first_failed_file = path.file_name().and_then(OsStr::to_str).map(str::to_owned);
                    self.first_failure = Some(error);
                }
            }
        }
    }
}

#[derive(Deserialize)]
struct ImportedDocument {
    id: String,
}

#[derive(Deserialize)]
struct ImportRejection {
    error: ImportProblem,
}

#[derive(Deserialize)]
struct ImportProblem {
    message: String,
}

fn open_selected(path: &Path) -> Result<(&str, File, u64), String> {
    let name = path.file_name().and_then(OsStr::to_str).ok_or(UNREADABLE)?;
    let file_type = fs::symlink_metadata(path).map_err(|_| UNREADABLE)?.file_type();
    if !file_type.is_file() {
        return Err(UNREADABLE.into());
    }

    let file = File::open(path).map_err(|_| UNREADABLE)?;
    let metadata = file.metadata().map_err(|_| UNREADABLE)?;
    if !metadata.is_file() {
        return Err(UNREADABLE.into());
    }
    Ok((name, file, metadata.len()))
}

async fn upload_document(
    client: &Client,
    path: &Path,
    origin: &str,
    progress: &Channel<ImportProgress>,
) -> Result<ImportedDocument, String> {
    let (name, file, len) = open_selected(path)?;
    let _ = progress.send(ImportProgress { size_bytes: len });
    let mut url = Url::parse(&format!("{origin}/api/documents/upload")).map_err(|_| CONNECTION_LOST)?;
    url.query_pairs_mut().append_pair("filename", name);
    let response = client
        .post(url)
        .header("X-LTTS-Client", "web")
        .header("Origin", origin)
        .header("Content-Type", "application/octet-stream")
        .header(CONTENT_LENGTH, len.to_string())
        .body(Body::from(tokio::fs::File::from_std(file)))
        .send()
        .await
        .map_err(|_| CONNECTION_LOST)?;
    let imported = response.status().is_success();
    let result = response.bytes().await.map_err(|_| CONNECTION_LOST)?;
    if imported {
        return serde_json::from_slice(&result).map_err(|_| "TTSNative could not read the import result.".into());
    }
    Err(serde_json::from_slice::<ImportRejection>(&result).map_or_else(
        |_| "TTSNative could not import the selected file.".into(),
        |rejection| rejection.error.message,
    ))
}

pub(crate) fn import_client() -> reqwest::Result<Client> {
    // The updater enables rustls-no-provider for the entire crate but only initializes its
    // provider during an update request. reqwest needs it even for this plain HTTP connection.
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        #[expect(deprecated, reason = "Keep the same provider as the current Tauri updater")]
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    Client::builder()
        .no_proxy()
        .redirect(Policy::none())
        .connect_timeout(Duration::from_secs(5))
        .build()
}

/// The webview receives progress and results and supplies no path or destination.
#[tauri::command]
pub async fn import_open_documents(
    pending: State<'_, PendingDocument>,
    state: State<'_, AppState>,
    on_progress: Channel<ImportProgress>,
) -> Result<ImportResults, String> {
    let _import = pending.import_lock.lock().await;
    let Some(origin) = state.backend.origin() else {
        pending.retry_route();
        return Err(CONNECTION_LOST.into());
    };
    let client = import_client().map_err(|_| {
        pending.retry_route();
        CONNECTION_LOST
    })?;
    let mut results = ImportResults::default();
    loop {
        let selection = pending.queue.lock().map_err(|_| UNREADABLE)?.take_next();
        match selection {
            Selection::File(path) => {
                results.record(&path, upload_document(&client, &path, &origin, &on_progress).await);
            }
            Selection::Finished { overflowed } => {
                results.overflowed = overflowed;
                return Ok(results);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn native_client_constructs_without_an_updater_request() {
        assert!(import_client().is_ok());
    }

    #[test]
    fn missing_file_failure_leaves_later_import_results_available() {
        let mut results = ImportResults::default();
        let missing = std::env::temp_dir().join(format!("ttsnative-missing-open-document-{}.txt", std::process::id()));
        let error = open_selected(&missing).unwrap_err();
        results.record(&missing, Err(error));
        results.record(Path::new("next.txt"), Ok(ImportedDocument { id: "next".into() }));
        assert_eq!(results.failed_files, 1);
        assert_eq!(results.first_failure.as_deref(), Some(UNREADABLE));
        assert_eq!(
            results.first_failed_file.as_deref(),
            missing.file_name().and_then(OsStr::to_str)
        );
        assert_eq!(results.last_imported_id.as_deref(), Some("next"));
    }

    #[test]
    fn reader_opens_a_large_file_and_reports_only_its_basename() {
        let path = std::env::temp_dir().join(format!("ttsnative-open-document-{}.pdf", std::process::id()));
        let length = 120 * 1024 * 1024;
        File::create(&path).unwrap().set_len(length).unwrap();
        let (name, file, size) = open_selected(&path).unwrap();
        assert_eq!(name, path.file_name().unwrap().to_str().unwrap());
        assert_eq!(size, length);
        assert!(Body::from(tokio::fs::File::from_std(file)).as_bytes().is_none());
        fs::remove_file(&path).unwrap();
        assert!(open_selected(path.parent().unwrap()).is_err());
    }
}

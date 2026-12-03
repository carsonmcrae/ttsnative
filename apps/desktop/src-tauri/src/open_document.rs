// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
//! Purpose: One-shot delivery of a document selected with Windows Open with.
//! Scope: Validate a native path argument and stream that file to the bundled loopback importer.
//! Does NOT belong: Browser-supplied paths, validating document contents, or choosing the reader route.

use std::ffi::OsStr;
use std::fs::{self, File};
use std::path::{Component, Path, PathBuf, Prefix};
use std::sync::Mutex;
use std::time::Duration;

use reqwest::{header::CONTENT_LENGTH, redirect::Policy, Body, Client, Url};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::AppState;

const FORMATS: &[&str] = &["pdf", "docx", "epub", "txt", "md", "mobi", "fb2"];
const UNREADABLE: &str = "The selected document is no longer readable.";
const NO_FILE: &str = "No document was selected.";
const CONNECTION_LOST: &str = "The selected file could not be sent to TTSNative. Make sure the app is running and the file is still available, then try again.";

#[derive(Default)]
pub struct PendingDocument(Mutex<Option<PathBuf>>);

impl PendingDocument {
    pub fn set(&self, path: PathBuf) {
        if let Ok(mut pending) = self.0.lock() {
            *pending = Some(path);
        }
    }

    pub fn available(&self) -> bool {
        self.0.lock().is_ok_and(|pending| pending.is_some())
    }
}

pub fn argument(args: impl Iterator<Item = impl AsRef<OsStr>>) -> Option<PathBuf> {
    args.skip(1).find_map(|arg| {
        let path = Path::new(arg.as_ref());
        let local = matches!(
            path.components().next(),
            Some(Component::Prefix(prefix)) if matches!(prefix.kind(), Prefix::Disk(_))
        );
        let extension = path.extension()?.to_str()?.to_ascii_lowercase();
        (local && path.is_absolute() && FORMATS.contains(&extension.as_str())).then(|| path.to_path_buf())
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SelectionInfo {
    size_bytes: u64,
}

#[derive(Deserialize, Serialize)]
pub struct ImportedDocument {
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

async fn upload_document(path: &Path, origin: &str) -> Result<ImportedDocument, String> {
    let (name, file, len) = open_selected(path)?;
    let mut url = Url::parse(&format!("{origin}/api/documents/upload")).map_err(|_| CONNECTION_LOST)?;
    url.query_pairs_mut().append_pair("filename", name);
    let client = Client::builder()
        .no_proxy()
        .redirect(Policy::none())
        .connect_timeout(Duration::from_secs(5))
        .build()
        .map_err(|_| CONNECTION_LOST)?;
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
        return serde_json::from_slice(&result)
            .map_err(|_| "TTSNative could not read the import result.".into());
    }
    Err(serde_json::from_slice::<ImportRejection>(&result).map_or_else(
        |_| "TTSNative could not import the selected file.".into(),
        |rejection| rejection.error.message,
    ))
}

/// Only file size goes to the webview to show a warning while the native import runs.
#[tauri::command]
pub fn open_document_info(pending: State<'_, PendingDocument>) -> Result<SelectionInfo, String> {
    let pending = pending.0.lock().map_err(|_| UNREADABLE)?;
    let (_, _, size_bytes) = open_selected(pending.as_deref().ok_or(NO_FILE)?)?;
    Ok(SelectionInfo { size_bytes })
}

/// No path or destination argument is accepted from the webview.
#[tauri::command]
pub async fn take_open_document(
    pending: State<'_, PendingDocument>,
    state: State<'_, AppState>,
) -> Result<ImportedDocument, String> {
    let origin = state.backend.origin().ok_or(CONNECTION_LOST)?;
    let path = pending
        .0
        .lock()
        .map_err(|_| UNREADABLE)?
        .take()
        .ok_or(NO_FILE)?;
    upload_document(&path, &origin).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[cfg(windows)]
    fn only_absolute_local_documents_are_accepted() {
        let chosen = "C:\\My Documents\\Read Me.PDF";
        assert_eq!(
            argument(["TTSNative.exe", chosen].into_iter()),
            Some(PathBuf::from(chosen))
        );
        for invalid in [
            "notes.pdf",
            "C:notes.pdf",
            "C:\\folder\\notes.exe",
            "\\\\network\\share\\notes.pdf",
            "\\\\?\\C:\\notes.pdf",
        ] {
            assert!(argument(["TTSNative.exe", invalid].into_iter()).is_none());
        }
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

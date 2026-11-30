// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
//! Purpose: One-shot delivery of a document selected with Windows Open with.
//! Scope: Validate a native path argument and return only that file's name and bounded bytes.
//! Does NOT belong: Browser-supplied paths, importing a document, or choosing the reader route.

use std::ffi::OsStr;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Component, Path, PathBuf, Prefix};
use std::sync::Mutex;
use tauri::ipc::Response;
use tauri::State;

const MAX_BYTES: u64 = 25 * 1024 * 1024;
const FORMATS: &[&str] = &["pdf", "docx", "epub", "txt", "md", "mobi", "fb2"];
const UNREADABLE: &str = "The selected document is no longer readable.";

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

fn read_document(path: &Path) -> Result<Vec<u8>, String> {
    let name = path.file_name().and_then(OsStr::to_str).ok_or(UNREADABLE)?;
    let file_type = fs::symlink_metadata(path).map_err(|_| UNREADABLE)?.file_type();
    if !file_type.is_file() {
        return Err(UNREADABLE.into());
    }

    let file = File::open(path).map_err(|_| UNREADABLE)?;
    let mut bytes = name.as_bytes().to_vec();
    bytes.push(0);
    let header = bytes.len();
    file.take(MAX_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| UNREADABLE)?;
    if bytes.len() - header > MAX_BYTES as usize {
        return Err("The selected document is larger than 25 MB.".into());
    }
    Ok(bytes)
}

/// No path argument is accepted from the webview. Names and bytes never go in a URL.
#[tauri::command]
pub async fn take_open_document(pending: State<'_, PendingDocument>) -> Result<Response, String> {
    let path = pending
        .0
        .lock()
        .map_err(|_| UNREADABLE)?
        .take()
        .ok_or("No document was selected.")?;
    let bytes = tauri::async_runtime::spawn_blocking(move || read_document(&path))
        .await
        .map_err(|_| UNREADABLE)??;
    Ok(Response::new(bytes))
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
    fn reader_prefixes_only_the_basename() {
        let path = std::env::temp_dir().join(format!("ttsnative-open-document-{}.txt", std::process::id()));
        fs::write(&path, "Selected content.").unwrap();
        let bytes = read_document(&path).unwrap();
        let name = path.file_name().unwrap().to_str().unwrap().as_bytes();
        assert_eq!(bytes.get(..name.len()), Some(name));
        assert_eq!(bytes[name.len()], 0);
        assert_eq!(&bytes[name.len() + 1..], b"Selected content.");
        fs::remove_file(&path).unwrap();
        assert!(!read_document(path.parent().unwrap()).unwrap_err().is_empty());
    }
}

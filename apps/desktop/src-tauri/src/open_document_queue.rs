// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
//! Purpose: Preserve native file-open requests in arrival order.
//! Scope: Accept only supported local path arguments and keep a bounded queue.
//! Does NOT belong: Opening files, uploading their contents, or navigating the webview.

use std::collections::VecDeque;
use std::ffi::OsStr;
use std::path::{Component, Path, PathBuf, Prefix};

const FORMATS: &[&str] = &["pdf", "docx", "epub", "txt", "md", "mobi", "fb2"];
const MAX_PENDING: usize = 32;

#[derive(Default)]
pub struct OpenDocumentQueue {
    paths: VecDeque<PathBuf>,
    overflowed: bool,
    route_requested: bool,
}

pub enum Selection {
    File(PathBuf),
    Finished { overflowed: bool },
}

impl OpenDocumentQueue {
    /// The first request in a batch asks for navigation. Later requests join the active batch.
    pub fn enqueue(&mut self, paths: impl Iterator<Item = PathBuf>) -> bool {
        for path in paths {
            if self.paths.len() == MAX_PENDING {
                self.overflowed = true;
                break;
            }
            self.paths.push_back(path);
        }
        let request_route = !self.route_requested && self.available();
        self.route_requested |= request_route;
        request_route
    }

    pub fn available(&self) -> bool {
        !self.paths.is_empty()
    }

    pub fn retry_route(&mut self) {
        self.route_requested = false;
    }

    pub fn take_next(&mut self) -> Selection {
        if let Some(path) = self.paths.pop_front() {
            return Selection::File(path);
        }
        self.retry_route();
        Selection::Finished {
            overflowed: std::mem::take(&mut self.overflowed),
        }
    }
}

pub fn arguments<T: AsRef<OsStr>>(args: impl Iterator<Item = T>) -> impl Iterator<Item = PathBuf> {
    args.skip(1).filter_map(|arg| {
        let path = Path::new(arg.as_ref());
        let local = matches!(
            path.components().next(),
            Some(Component::Prefix(prefix)) if matches!(prefix.kind(), Prefix::Disk(_))
        );
        let extension = path.extension()?.to_str()?.to_ascii_lowercase();
        (local && path.is_absolute() && FORMATS.contains(&extension.as_str())).then(|| path.to_path_buf())
    })
}

/// Finder passes URLs directly to the native application. A page can never submit a file path.
#[cfg(target_os = "macos")]
pub fn finder_document(url: &tauri::Url) -> Option<PathBuf> {
    if url.scheme() != "file" || url.host().is_some() || url.query().is_some() || url.fragment().is_some() {
        return None;
    }
    let path = url.to_file_path().ok()?;
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    (path.is_absolute() && FORMATS.contains(&extension.as_str())).then_some(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[cfg(target_os = "macos")]
    fn finder_accepts_only_local_documents_and_decodes_once() {
        let convert = |raw: &str| finder_document(&tauri::Url::parse(raw).unwrap());
        assert_eq!(
            convert("file:///Users/guest/One%20%2520Book.EPUB"),
            Some(PathBuf::from("/Users/guest/One %20Book.EPUB"))
        );
        for invalid in [
            "https://example.org/book.txt",
            "file://server/share/book.txt",
            "file:///Users/guest/book.txt?other",
            "file:///Users/guest/book.txt#page",
            "file:///Users/guest/file.app",
        ] {
            assert!(convert(invalid).is_none());
        }
    }

    #[test]
    #[cfg(windows)]
    fn only_absolute_local_documents_are_accepted() {
        let first = "C:\\My Documents\\First.TXT";
        let second = "C:\\My Documents\\Second.EPUB";
        let args = [
            "TTSNative.exe",
            first,
            "notes.pdf",
            "C:notes.pdf",
            "C:\\folder\\notes.exe",
            "\\\\network\\share\\notes.pdf",
            "\\\\?\\C:\\notes.pdf",
            second,
        ];
        assert_eq!(
            arguments(args.into_iter()).collect::<Vec<_>>(),
            [PathBuf::from(first), PathBuf::from(second)]
        );
    }

    #[test]
    fn queued_opens_keep_order_during_startup_and_an_import() {
        let mut queue = OpenDocumentQueue::default();
        assert!(!queue.available());
        assert!(queue.enqueue([PathBuf::from("first.txt")].into_iter()));
        assert!(queue.available());
        assert!(!queue.enqueue([PathBuf::from("second.txt")].into_iter()));
        assert!(matches!(queue.take_next(), Selection::File(path) if path == Path::new("first.txt")));
        assert!(!queue.enqueue([PathBuf::from("third.txt")].into_iter()));
        assert!(matches!(queue.take_next(), Selection::File(path) if path == Path::new("second.txt")));
        assert!(matches!(queue.take_next(), Selection::File(path) if path == Path::new("third.txt")));
        assert!(matches!(queue.take_next(), Selection::Finished { overflowed: false }));
        assert!(queue.enqueue([PathBuf::from("next-batch.txt")].into_iter()));
    }

    #[test]
    fn overflow_keeps_every_accepted_file_and_reports_once() {
        let mut queue = OpenDocumentQueue::default();
        assert!(queue.enqueue((0..=MAX_PENDING).map(|index| PathBuf::from(format!("{index}.txt")))));
        for index in 0..MAX_PENDING {
            let filename = format!("{index}.txt");
            assert!(matches!(queue.take_next(), Selection::File(path) if path == Path::new(&filename)));
        }
        assert!(matches!(queue.take_next(), Selection::Finished { overflowed: true }));
        assert!(matches!(queue.take_next(), Selection::Finished { overflowed: false }));
    }

    #[test]
    fn a_failed_navigation_can_request_the_route_again_without_dropping_files() {
        let mut queue = OpenDocumentQueue::default();
        assert!(queue.enqueue([PathBuf::from("first.txt")].into_iter()));
        queue.retry_route();
        assert!(queue.enqueue([PathBuf::from("second.txt")].into_iter()));
        assert!(matches!(queue.take_next(), Selection::File(path) if path == Path::new("first.txt")));
    }
}

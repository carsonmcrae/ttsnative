// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
//! Purpose: Erase the two known Windows app directories without crossing their filesystem boundaries.
//! Scope: Pin ancestors, validate directory identity, handle temporary locks and report leftovers.
//! Does NOT belong: Requesting user consent, closing windows or showing results.

use std::ffi::OsStr;
use std::fs::{self, File, OpenOptions};
use std::io::{self, ErrorKind};
use std::mem::size_of;
use std::os::windows::fs::{FileTypeExt, OpenOptionsExt};
use std::os::windows::io::AsRawHandle;
use std::path::{Component, Path, PathBuf, Prefix};
use std::time::{Duration, Instant};

use windows_sys::Win32::Foundation::{
    ERROR_ACCESS_DENIED, ERROR_DIR_NOT_EMPTY, ERROR_LOCK_VIOLATION, ERROR_SHARING_VIOLATION,
};
use windows_sys::Win32::Storage::FileSystem::{
    FileDispositionInfo, GetFileInformationByHandle, SetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION, DELETE,
    FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT, FILE_DISPOSITION_INFO, FILE_FLAG_BACKUP_SEMANTICS,
    FILE_FLAG_OPEN_REPARSE_POINT, FILE_LIST_DIRECTORY, FILE_READ_ATTRIBUTES, FILE_SHARE_DELETE, FILE_SHARE_READ,
    FILE_SHARE_WRITE,
};

const RETRY_INTERVAL: Duration = Duration::from_millis(200);

/// The directory was opened without following reparse points. Keep its identity across shutdown.
#[derive(Debug, Eq, PartialEq)]
struct DirectoryId {
    volume: u32,
    file: (u32, u32),
}

fn open_directory(path: &Path, access: u32, sharing: u32) -> io::Result<(File, DirectoryId)> {
    let file = OpenOptions::new()
        .access_mode(access | FILE_READ_ATTRIBUTES)
        .share_mode(sharing)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path)?;
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // The File owns a live Windows handle, and info is writable for the duration of the call.
    if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0 {
        return Err(io::Error::last_os_error());
    }
    if info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY == 0
        || info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT != 0
    {
        return Err(io::Error::new(
            ErrorKind::InvalidData,
            "An expected directory is a link or an unexpected file.",
        ));
    }
    let identity = DirectoryId {
        volume: info.dwVolumeSerialNumber,
        file: (info.nFileIndexHigh, info.nFileIndexLow),
    };
    Ok((file, identity))
}

/// Visit from the drive root toward the known folder. Each open refuses a link, and the handles
/// prevent a parent from being moved or opened for writing while its descendants are accessed.
fn pin_ancestors(base: &Path) -> io::Result<Vec<File>> {
    let mut components = base.components();
    let local_drive = matches!(
        components.next(),
        Some(Component::Prefix(prefix)) if matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_))
    );
    if !local_drive
        || components.next() != Some(Component::RootDir)
        || !components.all(|part| matches!(part, Component::Normal(_)))
        || base.parent().is_none()
    {
        return Err(io::Error::new(
            ErrorKind::InvalidInput,
            "The Windows app data location is not a local directory.",
        ));
    }
    let chain = base.ancestors().take_while(|path| path.has_root()).collect::<Vec<_>>();
    chain
        .into_iter()
        .rev()
        // Metadata-only handles do not participate in Windows share-mode checks.
        .map(|path| open_directory(path, FILE_LIST_DIRECTORY, FILE_SHARE_READ).map(|(guard, _)| guard))
        .collect()
}

struct Target {
    folder: PathBuf,
    identity: Option<DirectoryId>,
    _parent_guards: Vec<File>,
}

impl Target {
    fn prepare(base: &Path, identifier: &OsStr) -> io::Result<Self> {
        let folder = base.join(identifier);
        let parent_guards = pin_ancestors(base)?;
        let identity = match open_directory(&folder, 0, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE) {
            Ok((_, identity)) => Some(identity),
            Err(error) if error.kind() == ErrorKind::NotFound => None,
            Err(error) => return Err(error),
        };
        Ok(Self {
            folder,
            identity,
            _parent_guards: parent_guards,
        })
    }

    fn erase(&mut self) -> io::Result<()> {
        let (root, identity) = match open_directory(&self.folder, DELETE | FILE_LIST_DIRECTORY, FILE_SHARE_READ) {
            Ok(opened) => opened,
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(()),
            Err(error) => return Err(error),
        };
        if self.identity.as_ref().is_some_and(|expected| *expected != identity) {
            return Err(io::Error::new(
                ErrorKind::InvalidData,
                "TTSNative's data directory changed while the app was closing.",
            ));
        }
        // The window-state plugin can create the roaming folder on exit. Pin its identity on
        // the first attempt too, so a replacement at the same path can never be retried.
        self.identity = Some(identity);
        let mut failure = Ok(());
        for child in self.folder.read_dir()? {
            if let Err(error) = child.and_then(remove_child) {
                // Clear the other entries even when this file is locked or cannot be removed.
                failure = Err(error);
            }
        }
        failure?;

        // Mark this exact open directory for deletion. Holding the handle without delete sharing
        // prevents a rename or substitution between listing the contents and deleting the root.
        let disposition = FILE_DISPOSITION_INFO { DeleteFile: true };
        // The handle has DELETE access and disposition is the Windows struct for this information class.
        if unsafe {
            SetFileInformationByHandle(
                root.as_raw_handle(),
                FileDispositionInfo,
                (&disposition as *const FILE_DISPOSITION_INFO).cast(),
                size_of::<FILE_DISPOSITION_INFO>() as u32,
            )
        } == 0
        {
            return Err(io::Error::last_os_error());
        }
        drop(root);
        match fs::symlink_metadata(&self.folder) {
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
            Err(error) => Err(error),
            Ok(_) => Err(io::Error::from_raw_os_error(ERROR_DIR_NOT_EMPTY as i32)),
        }
    }
}

fn remove_child(child: fs::DirEntry) -> io::Result<()> {
    let kind = child.file_type()?;
    // Rust's Windows remove_dir_all opens the root and children with no reparse-point
    // traversal and uses handle-relative traversal within the directory.
    let result = if kind.is_dir() || kind.is_symlink_dir() {
        fs::remove_dir_all(child.path())
    } else {
        fs::remove_file(child.path())
    };
    match result {
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
        result => result,
    }
}

pub(super) struct Plan {
    local: Target,
    roaming: Target,
}

impl Plan {
    pub(super) fn prepare(local: &Path, roaming: &Path, identifier: &str) -> io::Result<Self> {
        // The identifier comes from embedded app configuration. Accept just one simple name.
        if !identifier.starts_with("com.ttsnative.")
            || !identifier
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b".-".contains(&b))
            || identifier.ends_with('.')
        {
            return Err(io::Error::new(
                ErrorKind::InvalidInput,
                "Unexpected TTSNative application identifier.",
            ));
        }
        let identifier = OsStr::new(identifier);
        Ok(Self {
            local: Target::prepare(local, identifier)?,
            roaming: Target::prepare(roaming, identifier)?,
        })
    }

    pub(super) fn erase(mut self, retry_for: Duration) -> Vec<String> {
        let deadline = Instant::now() + retry_for;
        let mut errors = Vec::new();
        for (label, target) in [
            ("Local app data", &mut self.local),
            ("Roaming app data", &mut self.roaming),
        ] {
            loop {
                match target.erase() {
                    Ok(()) => break,
                    Err(error) if is_transient(&error) && Instant::now() < deadline => {
                        std::thread::sleep(RETRY_INTERVAL);
                    }
                    Err(error) => {
                        errors.push(format!("{label} ({error})"));
                        break;
                    }
                }
            }
        }
        errors
    }
}

fn is_transient(error: &io::Error) -> bool {
    matches!(
        error.raw_os_error().map(|code| code as u32),
        Some(ERROR_ACCESS_DENIED | ERROR_DIR_NOT_EMPTY | ERROR_LOCK_VIOLATION | ERROR_SHARING_VIOLATION)
    )
}

#[cfg(test)]
#[path = "erase_files_tests.rs"]
mod tests;

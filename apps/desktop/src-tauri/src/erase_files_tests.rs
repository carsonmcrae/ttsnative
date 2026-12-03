// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
//! Purpose: Verify Windows data removal using synthetic NTFS fixtures.
//! Scope: Directory safety, external sentinels, junctions, partial failures and retry.
//! Does NOT belong: Running against a real Windows profile or certifying S mode.

use super::*;
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};

const ID: &str = "com.ttsnative.desktop";

struct Fixture {
    home: PathBuf,
    local: PathBuf,
    roaming: PathBuf,
}

impl Fixture {
    fn new() -> Self {
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let base = std::env::temp_dir().canonicalize().unwrap();
        let home = loop {
            let folder = base.join(format!(
                "ttsnative-erase-{}-{}",
                std::process::id(),
                NEXT.fetch_add(1, Ordering::Relaxed)
            ));
            match fs::create_dir(&folder) {
                Ok(()) => break folder,
                Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
                Err(error) => panic!("Creating the synthetic fixture failed: {error}"),
            }
        };
        let local = home.join("Local");
        let roaming = home.join("Roaming");
        for base in [&local, &roaming] {
            fs::create_dir_all(base.join(ID)).unwrap();
        }
        Self { home, local, roaming }
    }

    fn plan(&self) -> Plan {
        Plan::prepare(&self.local, &self.roaming, ID).unwrap()
    }

    fn sentinel(&self) -> PathBuf {
        let path = self.home.join("external-sentinel.txt");
        fs::write(&path, b"leave this alone").unwrap();
        path
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.home);
    }
}

fn make_junction(link: &Path, target: &Path) {
    // Only test fixture creation uses PowerShell. Junctions need no developer-mode permission.
    // Windows PowerShell 5.1 needs DOS paths for these local fixtures.
    let link = link.to_str().unwrap().trim_start_matches(r"\\?\");
    let target = target.to_str().unwrap().trim_start_matches(r"\\?\");
    let status = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "New-Item -ItemType Junction -Path $env:TTSNATIVE_TEST_JUNCTION -Target $env:TTSNATIVE_TEST_DEST -ErrorAction Stop | Out-Null",
        ])
        .env("TTSNATIVE_TEST_JUNCTION", link)
        .env("TTSNATIVE_TEST_DEST", target)
        .status()
        .unwrap();
    assert!(status.success(), "could not create the synthetic NTFS junction");
}

#[test]
fn erases_both_directories_and_is_idempotent_without_touching_the_external_sentinel() {
    let fixture = Fixture::new();
    let sentinel = fixture.sentinel();
    let nested = fixture.local.join(ID).join("Library");
    fs::create_dir(&nested).unwrap();
    fs::write(nested.join("sample.txt"), b"local fixture").unwrap();
    fs::write(fixture.roaming.join(ID).join("window.json"), b"roaming fixture").unwrap();
    let journal = fixture.local.join(ID).join("logs/error-references.log");
    let webview_storage = fixture.local.join(ID).join("EBWebView/Default/Local Storage/queue");
    for path in [&journal, &webview_storage] {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, b"synthetic error reference").unwrap();
    }

    assert!(fixture.plan().erase(Duration::ZERO).is_empty());
    assert!(!journal.exists());
    assert!(!webview_storage.exists());
    assert!(!fixture.local.join(ID).exists());
    assert!(!fixture.roaming.join(ID).exists());
    assert!(fixture.plan().erase(Duration::ZERO).is_empty());
    assert_eq!(fs::read(sentinel).unwrap(), b"leave this alone");
}

#[test]
fn erases_roaming_state_written_during_the_first_shutdown() {
    let fixture = Fixture::new();
    let roaming_app = fixture.roaming.join(ID);
    fs::remove_dir(&roaming_app).unwrap();
    let plan = fixture.plan();
    fs::create_dir(&roaming_app).unwrap();
    fs::write(roaming_app.join("window.json"), b"first window state").unwrap();

    assert!(plan.erase(Duration::ZERO).is_empty());
    assert!(!roaming_app.exists());
}

#[test]
fn nested_junction_and_hard_link_removal_preserve_the_external_sentinel() {
    let fixture = Fixture::new();
    let sentinel = fixture.sentinel();
    let outside = fixture.home.join("Outside");
    fs::create_dir(&outside).unwrap();
    let outside_sentinel = outside.join("protected.txt");
    fs::write(&outside_sentinel, b"protected").unwrap();
    make_junction(&fixture.local.join(ID).join("linked directory"), &outside);
    fs::hard_link(&sentinel, fixture.local.join(ID).join("hard link.txt")).unwrap();

    assert!(fixture.plan().erase(Duration::ZERO).is_empty());
    assert!(!fixture.local.join(ID).exists());
    assert_eq!(fs::read(outside_sentinel).unwrap(), b"protected");
    assert_eq!(fs::read(sentinel).unwrap(), b"leave this alone");
}

#[test]
fn rejects_junctions_at_the_root_and_in_the_known_folder_path() {
    let fixture = Fixture::new();
    let outside = fixture.home.join("Outside");
    fs::create_dir(&outside).unwrap();
    let sentinel = outside.join("protected.txt");
    fs::write(&sentinel, b"protected").unwrap();
    let local_app = fixture.local.join(ID);
    fs::remove_dir(&local_app).unwrap();
    make_junction(&local_app, &outside);
    assert!(Plan::prepare(&fixture.local, &fixture.roaming, ID).is_err());
    fs::remove_dir(&local_app).unwrap();
    fs::remove_dir(&fixture.local).unwrap();
    make_junction(&fixture.local, &outside);
    assert!(Plan::prepare(&fixture.local, &fixture.roaming, ID).is_err());
    assert!(
        fixture.roaming.join(ID).is_dir(),
        "validation deletes neither directory"
    );
    assert_eq!(fs::read(sentinel).unwrap(), b"protected");
}

#[test]
fn rejects_unexpected_app_directory_shapes_and_names() {
    let fixture = Fixture::new();
    assert!(Plan::prepare(&fixture.local, &fixture.roaming, "..").is_err());
    assert!(Plan::prepare(&fixture.local, &fixture.roaming, "com.ttsnative.a\\b").is_err());
    assert!(Plan::prepare(&fixture.local, &fixture.roaming, "com.ttsnative.a:stream").is_err());
    assert!(Plan::prepare(Path::new("relative"), &fixture.roaming, ID).is_err());
    let local_app = fixture.local.join(ID);
    fs::remove_dir(&local_app).unwrap();
    fs::write(&local_app, b"unexpected file").unwrap();
    assert!(Plan::prepare(&fixture.local, &fixture.roaming, ID).is_err());
    assert_eq!(fs::read(local_app).unwrap(), b"unexpected file");
}

#[test]
fn holds_the_known_folder_in_place() {
    let fixture = Fixture::new();
    let plan = fixture.plan();
    assert!(fs::rename(&fixture.local, fixture.home.join("moved parent")).is_err());
    assert!(fixture.local.join(ID).is_dir());
    assert!(plan.erase(Duration::ZERO).is_empty());
}

#[test]
fn refuses_to_erase_a_different_directory_at_the_app_path() {
    let fixture = Fixture::new();
    let local_app = fixture.local.join(ID);
    let mut old_plan = fixture.plan();
    let identity = old_plan.local.identity.take();
    drop(old_plan);
    fs::rename(&local_app, fixture.local.join("saved")).unwrap();
    fs::create_dir(&local_app).unwrap();
    let sentinel = local_app.join("replacement sentinel.txt");
    fs::write(&sentinel, b"replacement").unwrap();

    // Use the original identity with the pinned known-folder path. This models an identity
    // mismatch independently of the share-mode protection for the parent.
    let mut plan = fixture.plan();
    plan.local.identity = identity;
    let errors = plan.erase(Duration::ZERO);
    assert_eq!(errors.len(), 1, "{errors:?}");
    assert!(errors[0].contains("changed while the app was closing"), "{errors:?}");
    assert_eq!(fs::read(sentinel).unwrap(), b"replacement");
    assert!(!fixture.roaming.join(ID).exists());
}

#[test]
fn reports_a_locked_file_and_clears_the_rest_then_allows_another_request() {
    let fixture = Fixture::new();
    let sentinel = fixture.sentinel();
    let local_app = fixture.local.join(ID);
    let locked_path = local_app.join("locked.txt");
    fs::write(&locked_path, b"locked fixture").unwrap();
    let other = local_app.join("unlocked.txt");
    fs::write(&other, b"unlocked fixture").unwrap();
    let locked = OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ)
        .open(&locked_path)
        .unwrap();

    let errors = fixture.plan().erase(Duration::ZERO);
    assert_eq!(errors.len(), 1, "{errors:?}");
    assert!(errors[0].starts_with("Local app data"));
    assert!(locked_path.is_file());
    assert!(!other.exists());
    assert!(!fixture.roaming.join(ID).exists());
    drop(locked);

    assert!(fixture.plan().erase(Duration::ZERO).is_empty());
    assert!(!local_app.exists());
    assert_eq!(fs::read(sentinel).unwrap(), b"leave this alone");
}

#[test]
fn retries_a_file_released_during_shutdown() {
    let fixture = Fixture::new();
    let locked_path = fixture.local.join(ID).join("temporarily-locked.txt");
    fs::write(&locked_path, b"temporary fixture").unwrap();
    let locked = OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ)
        .open(&locked_path)
        .unwrap();
    let release = std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(350));
        drop(locked);
    });
    assert!(fixture.plan().erase(Duration::from_secs(3)).is_empty());
    release.join().unwrap();
    assert!(!locked_path.exists());
}

// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
//! Purpose: Verify startup lifecycle ownership and release of the local backend process.
//! Scope: Retry reservations, queued completion, process exit, shutdown, and launch environment.
//! Does NOT belong: WebView or packaged Windows acceptance.

use std::collections::BTreeMap;
use std::ffi::OsString;
use std::path::PathBuf;
use std::sync::mpsc;

use super::*;

#[test]
fn a_delayed_retry_cannot_replace_a_ready_attempt() {
    let backend = Backend::new("2.5.0".into());
    let first = backend.begin_start(None).unwrap();
    backend.finish_start(Status::Starting);
    let current = backend.begin_start(Some(retry(first))).unwrap();
    backend.finish_start(ready());
    // A delayed Retry whose caller saw a failure must not stop a recovered backend.
    assert!(backend.begin_start(Some(retry(first))).is_none());
    assert!(backend.begin_start(Some(retry(current))).is_none());
    assert!(backend
        .begin_start(Some(StartupRetry {
            replace_ready: true,
            ..retry(first)
        }))
        .is_none());
    assert!(backend
        .begin_start(Some(StartupRetry {
            observed_attempt: None,
            replace_ready: false,
        }))
        .is_none());
    let state = serde_json::to_value(backend.startup_status()).unwrap();
    assert_eq!(state["state"], "ready");
    assert_eq!(state["attempt"], current);
}

fn ready() -> Status {
    Status::Ready {
        url: "http://127.0.0.1:8770/".into(),
        origin: "http://127.0.0.1:8770".into(),
    }
}

fn retry(attempt: u32) -> StartupRetry {
    StartupRetry {
        observed_attempt: Some(attempt),
        replace_ready: false,
    }
}

#[test]
fn a_superseded_startup_completion_cannot_navigate() {
    let backend = Backend::new("2.5.0".into());
    let first = backend.begin_start(None).unwrap();
    backend.finish_start(ready());
    // A user who actually saw Ready without navigation can explicitly restart that attempt.
    let current = backend
        .begin_start(Some(StartupRetry {
            replace_ready: true,
            ..retry(first)
        }))
        .unwrap();
    assert!(backend.begin_start(Some(retry(current))).is_none());
    backend.with_current_start(first, || panic!("stale navigation while another attempt is active"));
    backend.finish_start(ready());
    backend.with_current_start(first, || panic!("stale navigation after the newer attempt finished"));
    let mut navigated = false;
    backend.with_current_start(current, || navigated = true);
    assert!(navigated);
    backend.shutdown();
    backend.with_current_start(current, || panic!("navigation after shutdown"));
    assert!(backend.begin_start(None).is_none());
}

#[test]
fn backend_child_fixture() {
    match std::env::var("TTSNATIVE_STARTUP_TEST_CHILD").as_deref() {
        Ok("exit") => std::process::exit(17),
        Ok("wait-for-stdin") => {
            std::io::copy(&mut std::io::stdin(), &mut std::io::sink()).unwrap();
            let marker = std::env::var_os("TTSNATIVE_STARTUP_TEST_MARKER").unwrap();
            std::fs::write(marker, "stdin closed").unwrap();
        }
        _ => {}
    }
}

fn fixture_child(mode: &str, marker: &Path) -> Result<Child, StartError> {
    Command::new(std::env::current_exe().unwrap())
        .args(["--exact", "backend::tests::backend_child_fixture"])
        .env("TTSNATIVE_STARTUP_TEST_CHILD", mode)
        .env("TTSNATIVE_STARTUP_TEST_MARKER", marker)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| StartError::new(error.to_string(), None))
}

#[test]
fn an_early_backend_exit_reports_the_child_status_without_navigation() {
    let backend = Backend::new("2.5.0".into());
    let attempt = backend.begin_start(None).unwrap();
    let root = std::env::temp_dir().join(startup_report::new_id());
    let paths = Paths {
        runtime: root.join("unused-runtime"),
        root,
    };
    paths.ensure().unwrap();
    let log = paths.logs().join("server.log");
    std::fs::write(&log, "synthetic child failure").unwrap();
    assert!(backend.spawn_child(|| fixture_child("exit", &log)).is_ok());
    let code = backend
        .running
        .lock()
        .unwrap()
        .as_mut()
        .unwrap()
        .child
        .wait()
        .unwrap()
        .code();
    assert_eq!(code, Some(17));
    let failure = backend.wait_until_healthy(0, &log).err().unwrap();
    backend.stop();
    let Status::Failed { message, detail, .. } = backend.fail_start(&paths, failure) else {
        panic!("a terminated child cannot produce readiness");
    };
    assert!(message.contains("stopped while starting"));
    assert_eq!(detail.as_deref(), Some("synthetic child failure"));
    assert!(backend.origin().is_none());
    assert_eq!(backend.startup_status().attempt, attempt);
    std::fs::remove_dir_all(paths.root).unwrap();
}

#[test]
fn shutdown_owns_a_child_spawned_during_recovery_and_rejects_later_spawns() {
    let backend = Backend::new("2.5.0".into());
    assert!(backend.begin_start(None).is_some());
    let marker = std::env::temp_dir().join(startup_report::new_id());
    let (started, spawned) = mpsc::sync_channel(0);
    let (publish, continue_spawn) = mpsc::sync_channel(0);
    std::thread::scope(|scope| {
        let backend = &backend;
        let marker = &marker;
        let worker = scope.spawn(move || {
            backend.spawn_child(|| {
                let child = fixture_child("wait-for-stdin", marker)?;
                started.send(()).unwrap();
                continue_spawn.recv().unwrap();
                Ok(child)
            })
        });
        spawned.recv_timeout(Duration::from_secs(5)).unwrap();
        let closing = scope.spawn(|| backend.shutdown());
        let delay = Instant::now() + Duration::from_secs(5);
        while !backend.is_closing() && Instant::now() < delay {
            std::thread::sleep(Duration::from_millis(1));
        }
        let shutdown_started = backend.is_closing();
        publish.send(()).unwrap();
        assert!(worker.join().unwrap().is_ok());
        closing.join().unwrap();
        assert!(shutdown_started);
    });
    assert_eq!(std::fs::read_to_string(&marker).unwrap(), "stdin closed");
    std::fs::remove_file(marker).unwrap();
    assert!(backend.running.lock().unwrap().is_none());
    assert!(backend.spawn_child(|| panic!("spawn after shutdown")).is_err());
}

#[test]
fn failed_starts_keep_their_reference_in_the_log_across_backend_instances() {
    let root = std::env::temp_dir().join(startup_report::new_id());
    let paths = Paths {
        runtime: root.join("missing-runtime"),
        root,
    };
    paths.ensure().unwrap();
    let attempt = || {
        let backend = Backend::new("2.5.0".into());
        assert!(backend.begin_start(None).is_some());
        assert!(backend.begin_start(None).is_none());
        let Status::Failed { error_id, .. } = backend.start(&paths) else {
            panic!("the fixture has no installed runtime");
        };
        let status = serde_json::to_value(backend.status()).unwrap();
        assert_eq!(status["errorId"], error_id);
        assert!(backend.begin_start(None).is_some());
        error_id
    };
    let first = attempt();
    let second = attempt();
    let log = std::fs::read_to_string(paths.logs().join("desktop.log")).unwrap();
    std::fs::remove_dir_all(paths.root).unwrap();
    assert_ne!(first, second);
    for id in [first, second] {
        assert_eq!(
            log.matches(&format!("error_id={id} code=backend_start_failed")).count(),
            1
        );
    }
    assert!(!log.contains("missing-runtime"));
}

#[test]
fn only_the_explicit_lan_tls_settings_pass_through() {
    for key in ["LTTS_LAN_CERTFILE", "ltts_lan_keyfile", "UNRELATED_SETTING"] {
        assert!(!remove_backend_setting(key), "{key}");
    }
    for key in ["LTTS_ALLOW_NETWORK", "LTTS_ACCESS_TOKEN", "ltts_data_dir"] {
        assert!(remove_backend_setting(key), "{key}");
    }
}

#[test]
fn uv_cache_stays_with_the_apps_unvirtualized_tools() {
    let paths = Paths {
        root: PathBuf::from("user data"),
        runtime: PathBuf::from("installed runtime"),
    };
    let mut command = Command::new("not-executed");
    command
        .env("UV_CACHE_DIR", "redirected cache")
        .env("UNRELATED_SETTING", "kept");
    configure_environment(&mut command, &paths, "2.3.0", 8773);
    let environment: BTreeMap<OsString, Option<OsString>> = command
        .get_envs()
        .map(|(key, value)| (key.to_os_string(), value.map(OsString::from)))
        .collect();
    assert_eq!(
        environment.get(&OsString::from("UV_CACHE_DIR")),
        Some(&Some(paths.tools().join("uv-cache").into_os_string()))
    );
    assert_eq!(
        environment.get(&OsString::from("LTTS_UV_PYTHON_DIR")),
        Some(&Some(paths.tools().join("python").into_os_string()))
    );
    assert_eq!(
        environment.get(&OsString::from("LTTS_DATA_DIR")),
        Some(&Some(paths.data().into_os_string()))
    );
    assert_eq!(
        environment.get(&OsString::from("LTTS_ERROR_LOG_DIR")),
        Some(&Some(paths.logs().into_os_string()))
    );
    assert_eq!(
        environment.get(&OsString::from("UNRELATED_SETTING")),
        Some(&Some(OsString::from("kept")))
    );
    for (key, value) in [
        ("LTTS_AGENT_KIND", "desktop"),
        ("LTTS_AGENT_PORT", "8773"),
        ("LTTS_AGENT_UI_URL", "http://127.0.0.1:8773"),
    ] {
        assert_eq!(
            environment.get(&OsString::from(key)),
            Some(&Some(OsString::from(value)))
        );
    }
    assert_eq!(
        environment.get(&OsString::from("LTTS_AGENT_LAUNCHER")),
        Some(&Some(std::env::current_exe().unwrap().into_os_string()))
    );
}

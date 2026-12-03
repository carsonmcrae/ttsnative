// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
//! Purpose: Start, watch and stop the bundled TTSNative server behind the desktop window.
//! Scope: Picks a loopback port (a fixed one first, so the window's origin and its per-device settings
//!   stay the same between launches), starts the bundled Python with no console window inside a
//!   kill-on-close Job Object (the server and its helpers can't outlive the app, even after a crash),
//!   strips inherited `LTTS_*` settings, sends its output to `logs/server.log`, waits for
//!   `/api/health`, and stops it cleanly by closing its stdin (forcefully after a grace period).
//! Does NOT belong: The window or its navigation rules (main.rs) or updates (updates.rs).

use std::fs::{File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::net::{Ipv4Addr, SocketAddrV4, TcpListener, TcpStream};
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::paths::Paths;
use crate::startup_report::{self, StartupCode};

const PREFERRED_PORT: u16 = 8770;
const PORT_ATTEMPTS: u16 = 20;
/// The first start after installing can be slow while Windows scans the new files.
const START_TIMEOUT: Duration = Duration::from_secs(180);
const STOP_GRACE: Duration = Duration::from_secs(8);
const LOG_TAIL_BYTES: u64 = 4096;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase", rename_all_fields = "camelCase", tag = "state")]
pub enum Status {
    Starting,
    Ready { url: String, origin: String },
    Failed {
        message: String,
        detail: Option<String>,
        error_id: String,
    },
}

struct Running {
    child: Child,
    /// Closing this pipe asks the server to shut down cleanly (`ltts serve --exit-with-stdin`).
    stdin: Option<ChildStdin>,
}

struct StartError {
    message: String,
    detail: Option<String>,
}

impl StartError {
    fn new(message: impl Into<String>, detail: Option<String>) -> Self {
        Self {
            message: message.into(),
            detail,
        }
    }
}

pub struct Backend {
    /// This build's version, so the server reports the same one the app shows.
    version: String,
    launching: AtomicBool,
    status: Mutex<Status>,
    running: Mutex<Option<Running>>,
}

impl Backend {
    pub fn new(version: String) -> Self {
        Self {
            version,
            launching: AtomicBool::new(false),
            status: Mutex::new(Status::Starting),
            running: Mutex::new(None),
        }
    }

    pub fn status(&self) -> Status {
        self.status
            .lock()
            .map(|status| status.clone())
            .unwrap_or(Status::Starting)
    }

    /// The window's allowed origin while the server runs, e.g. `http://127.0.0.1:8770`.
    pub fn origin(&self) -> Option<String> {
        match self.status() {
            Status::Ready { origin, .. } => Some(origin),
            _ => None,
        }
    }

    fn set(&self, status: Status) {
        if let Ok(mut slot) = self.status.lock() {
            *slot = status;
        }
    }

    /// Reserve startup before the worker is scheduled, including while a stalled caller retries.
    pub fn begin_start(&self) -> bool {
        if self.launching.swap(true, Ordering::AcqRel) {
            return false;
        }
        self.set(Status::Starting);
        true
    }

    fn finish_start(&self, status: Status) -> Status {
        self.set(status.clone());
        self.launching.store(false, Ordering::Release);
        status
    }

    fn fail_start(&self, paths: &Paths, error: StartError) -> Status {
        let error_id = startup_report::new_id();
        let _ = startup_report::record(paths, &error_id, StartupCode::BackendStartFailed);
        note(paths, &format!("server did not start: {}", error.message));
        self.finish_start(Status::Failed {
            message: error.message,
            detail: error.detail,
            error_id,
        })
    }

    /// Finish a reserved attempt when the OS could not start its worker thread.
    pub fn fail_worker_start(&self, paths: &Paths, error: std::io::Error) {
        self.fail_start(
            paths,
            StartError::new(
                "TTSNative's reading engine couldn't be started.",
                Some(error.to_string()),
            ),
        );
    }

    /// Starts a reserved attempt (stopping one that still runs) and returns how it went.
    pub fn start(&self, paths: &Paths) -> Status {
        self.stop();
        match self.spawn_and_wait(paths) {
            Ok(port) => self.finish_start(Status::Ready {
                url: format!("http://127.0.0.1:{port}/"),
                origin: format!("http://127.0.0.1:{port}"),
            }),
            Err(error) => {
                self.stop();
                self.fail_start(paths, error)
            }
        }
    }

    fn spawn_and_wait(&self, paths: &Paths) -> Result<u16, StartError> {
        let python = paths.runtime.join("python").join("ttsnative-backend.exe");
        if !python.is_file() {
            return Err(StartError::new(
                "Some of TTSNative's files are missing. Reinstall TTSNative from ttsnative.com; your documents and voices are kept.",
                Some(format!("Not found: {}", python.display())),
            ));
        }
        let port = free_port().ok_or_else(|| {
            StartError::new(
                "No free local port was found for TTSNative's reading engine. Restart your computer and try again.",
                None,
            )
        })?;
        let log_path = paths.logs().join("server.log");
        let log = open_log(&log_path)
            .map_err(|error| StartError::new("TTSNative couldn't write its log file.", Some(error.to_string())))?;
        let mut child = self.command(paths, &python, port, log)?;
        contain(&child);
        let stdin = child.stdin.take();
        if let Ok(mut slot) = self.running.lock() {
            *slot = Some(Running { child, stdin });
        }
        note(paths, &format!("server starting on port {port}"));
        self.wait_until_healthy(port, &log_path)
    }

    fn command(&self, paths: &Paths, python: &Path, port: u16, log: File) -> Result<Child, StartError> {
        let runtime = &paths.runtime;
        let mut command = Command::new(python);
        // -I ignores PYTHON* variables and user site-packages; -B keeps the install folder free of caches.
        command
            .args([
                "-I",
                "-B",
                "-X",
                "utf8",
                "-m",
                "ltts.cli",
                "serve",
                "--host",
                "127.0.0.1",
            ])
            .arg("--port")
            .arg(port.to_string())
            .arg("--static")
            .arg(runtime.join("web"))
            .arg("--exit-with-stdin")
            .current_dir(paths.data());
        configure_environment(&mut command, paths, &self.version, port);
        let errors = log
            .try_clone()
            .map_err(|error| StartError::new("TTSNative couldn't write its log file.", Some(error.to_string())))?;
        command
            .stdin(Stdio::piped())
            .stdout(Stdio::from(log))
            .stderr(Stdio::from(errors));
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            command.creation_flags(CREATE_NO_WINDOW);
        }
        command.spawn().map_err(|error| {
            StartError::new(
                "TTSNative's reading engine couldn't be started.",
                Some(error.to_string()),
            )
        })
    }

    fn wait_until_healthy(&self, port: u16, log_path: &Path) -> Result<u16, StartError> {
        let deadline = Instant::now() + START_TIMEOUT;
        loop {
            let exited = self.running.lock().ok().and_then(|mut slot| {
                slot.as_mut()
                    .and_then(|running| running.child.try_wait().ok().flatten())
            });
            if let Some(code) = exited {
                return Err(StartError::new(
                    format!("TTSNative's reading engine stopped while starting ({code})."),
                    log_tail(log_path),
                ));
            }
            if healthy(port) {
                return Ok(port);
            }
            if Instant::now() > deadline {
                return Err(StartError::new(
                    "TTSNative's reading engine took too long to start.",
                    log_tail(log_path),
                ));
            }
            std::thread::sleep(Duration::from_millis(250));
        }
    }

    /// Asks the server to finish cleanly, then ends it if it hasn't within the grace period.
    pub fn stop(&self) {
        let running = self.running.lock().ok().and_then(|mut slot| slot.take());
        let Some(mut running) = running else { return };
        drop(running.stdin.take());
        let deadline = Instant::now() + STOP_GRACE;
        while Instant::now() < deadline {
            if matches!(running.child.try_wait(), Ok(Some(_))) {
                return;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        let _ = running.child.kill();
        let _ = running.child.wait();
    }
}

fn free_port() -> Option<u16> {
    (PREFERRED_PORT..PREFERRED_PORT + PORT_ATTEMPTS)
        .find(|port| TcpListener::bind(SocketAddrV4::new(Ipv4Addr::LOCALHOST, *port)).is_ok())
}

fn healthy(port: u16) -> bool {
    let address = SocketAddrV4::new(Ipv4Addr::LOCALHOST, port).into();
    let Ok(mut stream) = TcpStream::connect_timeout(&address, Duration::from_secs(2)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let request = format!("GET /api/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n");
    if stream.write_all(request.as_bytes()).is_err() {
        return false;
    }
    let mut response = String::new();
    let _ = stream.take(16 * 1024).read_to_string(&mut response);
    response.starts_with("HTTP/1.1 200") && response.contains("\"status\":\"ok\"")
}

fn remove_backend_setting(key: &str) -> bool {
    let key = key.to_ascii_uppercase();
    key.starts_with("LTTS_") && !matches!(key.as_str(), "LTTS_LAN_CERTFILE" | "LTTS_LAN_KEYFILE")
}

fn configure_environment(command: &mut Command, paths: &Paths, version: &str, port: u16) {
    for (key, _) in std::env::vars_os() {
        if remove_backend_setting(&key.to_string_lossy()) {
            command.env_remove(key);
        }
    }
    command
        .env("LTTS_ENV", "production")
        .env("LTTS_AGENT_KIND", "desktop")
        .env("LTTS_AGENT_PORT", port.to_string())
        .env("LTTS_AGENT_UI_URL", format!("http://127.0.0.1:{port}"))
        .env("LTTS_DATA_DIR", paths.data())
        .env("LTTS_ERROR_LOG_DIR", paths.logs())
        .env("LTTS_BUNDLED_MODELS_DIR", paths.runtime.join("models"))
        .env("LTTS_BUNDLED_BOOKS", "false")
        .env("LTTS_UV_BIN", paths.runtime.join("uv").join("uv.exe"))
        .env("LTTS_WORKER_PROJECT_DIR", paths.runtime.join("worker"))
        .env("LTTS_UV_PYTHON_DIR", paths.tools().join("python"))
        // uv writes its interpreter probe into this cache, then its downloaded Python imports it.
        // Keep both processes in the app's unvirtualized user folder: the Store redirects uv's
        // default LocalAppData cache, which the downloaded interpreter cannot read by that path.
        .env("UV_CACHE_DIR", paths.tools().join("uv-cache"))
        .env("LTTS_BUILD_VERSION", version);
    if let Ok(executable) = std::env::current_exe() {
        command.env("LTTS_AGENT_LAUNCHER", executable);
    }
}

/// Keeps the previous run's log as `server.previous.log` and starts a fresh one.
fn open_log(path: &Path) -> std::io::Result<File> {
    if path.is_file() {
        let _ = std::fs::rename(path, path.with_file_name("server.previous.log"));
    }
    File::create(path)
}

fn log_tail(path: &Path) -> Option<String> {
    let mut file = File::open(path).ok()?;
    let length = file.metadata().ok()?.len();
    file.seek(SeekFrom::Start(length.saturating_sub(LOG_TAIL_BYTES))).ok()?;
    let mut bytes = Vec::new();
    file.read_to_end(&mut bytes).ok()?;
    let text = String::from_utf8_lossy(&bytes).trim().to_string();
    (!text.is_empty()).then_some(text)
}

/// Puts the server in a Job Object that ends everything in it when the app exits or crashes. The job's
/// handle is deliberately kept open (leaked) until this process ends.
#[cfg(windows)]
fn contain(child: &Child) {
    use std::os::windows::io::AsRawHandle;
    let mut info = win32job::ExtendedLimitInfo::new();
    info.limit_kill_on_job_close();
    if let Ok(job) = win32job::Job::create_with_limit_info(&info) {
        if job.assign_process(child.as_raw_handle() as isize).is_ok() {
            std::mem::forget(job);
        }
    }
}

#[cfg(not(windows))]
fn contain(_child: &Child) {}

/// Appends a line to `logs/desktop.log`. Callers are responsible for the contents.
pub fn note(paths: &Paths, message: &str) {
    let _ = append_note(paths, message);
}

pub(crate) fn append_note(paths: &Paths, message: &str) -> std::io::Result<()> {
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(paths.logs().join("desktop.log"))?;
    writeln!(file, "{} {message}", crate::prefs::now())
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;
    use std::ffi::OsString;
    use std::path::PathBuf;

    use super::*;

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
            assert!(backend.begin_start());
            assert!(!backend.begin_start());
            let Status::Failed { error_id, .. } = backend.start(&paths) else {
                panic!("the fixture has no installed runtime");
            };
            let status = serde_json::to_value(backend.status()).unwrap();
            assert_eq!(status["errorId"], error_id);
            assert!(backend.begin_start());
            error_id
        };
        let first = attempt();
        let second = attempt();
        let log = std::fs::read_to_string(paths.logs().join("desktop.log")).unwrap();
        std::fs::remove_dir_all(paths.root).unwrap();
        assert_ne!(first, second);
        for id in [first, second] {
            assert_eq!(
                log.matches(&format!("error_id={id} code=backend_start_failed"))
                    .count(),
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
}

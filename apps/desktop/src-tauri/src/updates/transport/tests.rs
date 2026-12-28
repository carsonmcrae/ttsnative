// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
//! Purpose: Exercise the updater's retry boundaries without contacting GitHub.
//! Scope: Dropped local requests, attempt limits, permanent failures and redacted diagnostics.
//! Does NOT belong: Running a signed installer or modifying the library.

use super::{classify, read, reference, Error, Failure};
use std::future::ready;
use std::time::Duration;

fn status(code: u16) -> Error {
    Error::Network(format!("Download request failed with status: {code} test"))
}

#[test]
fn only_transient_responses_are_retried() {
    for code in [408, 500, 502, 503, 504] {
        assert!(classify(&status(code)).can_retry());
    }
    for code in [400, 401, 403, 404, 429, 501, 505] {
        assert!(!classify(&status(code)).can_retry());
    }
    for error in [
        Error::Network("unexpected 503".into()),
        Error::ReleaseNotFound,
        Error::InsecureTransportProtocol,
        Error::MissingSignedVersion,
        Error::SignedVersionMismatch {
            signed: "1".into(),
            announced: "2".into(),
        },
    ] {
        assert!(!classify(&error).can_retry());
    }
    assert_eq!(reference("TTS-0123456789abcdef"), "TTS-0123456789abcdef");
    assert_eq!(reference("TTS-0123456789abcde\n"), "unavailable");
    assert_eq!(reference("private URL"), "unavailable");
}

#[test]
fn a_failed_request_can_recover_without_repeating_the_install() {
    let _ = rustls::crypto::ring::default_provider().install_default();
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let endpoint = format!("http://{}/test?private", listener.local_addr().unwrap());
    let client = reqwest::Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(2))
        .build()
        .unwrap();
    let mut log = Vec::new();
    let mut events = Vec::new();
    let mut attempts = 0;
    let result = tauri::async_runtime::block_on(read(
        || {
            attempts += 1;
            let request = client.get(&endpoint);
            let first = attempts == 1;
            async move {
                if first {
                    // Nothing accepts the connection, so waiting for headers must time out.
                    request.send().await?;
                }
                Ok(42)
            }
        },
        |message| log.push(message),
        |n, total| events.push((n, total)),
    ));
    drop(listener);
    assert_eq!(result.unwrap(), 42);
    assert_eq!(events, [(2, 4)]);
    assert!(log[0].contains("reason=Timeout"));
    assert!(!log[0].contains("private"));
    assert_eq!(log[1], "attempt=2 recovered");
}

#[test]
fn a_signature_failure_ends_a_retry_sequence_immediately() {
    let mut outcomes = [Err(status(502)), Err(Error::MissingSignedVersion), Ok(())].into_iter();
    let mut events = Vec::new();
    let error = tauri::async_runtime::block_on(read(|| ready(outcomes.next().unwrap()), |_| {}, |n, _| events.push(n)))
        .unwrap_err();
    assert_eq!(events, [2]);
    assert_eq!(classify(&error), Failure::Verification);
    assert_eq!(outcomes.len(), 1);
}

#[test]
fn an_unavailable_download_stops_after_four_attempts() {
    let mut events = Vec::new();
    let mut log = Vec::new();
    let result = tauri::async_runtime::block_on(read(
        || ready(Err::<(), _>(status(503))),
        |message| log.push(message),
        |n, _| events.push(n),
    ));
    assert_eq!(classify(&result.unwrap_err()), Failure::Http(503));
    assert_eq!(events, [2, 3, 4]);
    assert_eq!(log.len(), 4);
    assert_eq!(log[3], "attempt=4 reason=Http(503) retry_seconds=0");
}

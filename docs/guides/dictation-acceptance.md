# Dictation acceptance

## Product surfaces and setup

| Surface                   | Recognition and setup                                                                    | Evidence required to advertise support                                                                 |
| ------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Windows installed app     | Optional verified Whisper.cpp CPU runtime and English model on x64                       | Signed candidate, physical microphone, disconnected-network pass and documented recording              |
| Windows localhost browser | Host Whisper with the optional component, or browser on-device recognition where offered | Physical microphone evidence for each advertised path and browser                                      |
| macOS localhost browser   | Guided CPU build on Apple Silicon with existing host build tools, plus English model     | Native CLI execution, microphone, editor and offline tests                                             |
| Linux localhost browser   | Guided CPU build on x86-64 or ARM64 with existing host build tools, plus English model   | Native CLI execution, microphone, editor and offline tests on each advertised architecture             |
| Android paired browser    | On-device browser recognition only where the secure browser exposes it                   | Physical Android test of the on-device path, including network isolation and a clear unavailable state |
| iOS paired browser        | On-device browser recognition only where the secure browser exposes it                   | Physical iOS test of the on-device path, including network isolation and a clear unavailable state     |

The Windows desktop app ships the Microsoft runtime libraries needed for its optional Whisper
component. The app copies them alongside the verified Whisper executable for each transcription.
This lets it run from either Windows installation channel without changing system files. When running
TTSNative from source on Windows, install the [Microsoft Visual C++ x64 Redistributable](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist)
if Windows reports that it cannot load a dictation library.

macOS and Linux are host-browser targets for this work. Use **Dictate**, select **Use offline host
dictation** where offered, then choose **Build and download offline dictation**. The host needs
CMake and C/C++ build tools, including make, visible to TTSNative. On macOS, select an existing
Apple developer toolchain. On Linux, use the development tools supplied by your distribution.
Setup checks the tools before downloading and leaves toolchain installation to the host owner.
The current locked ONNX Runtime package provides a macOS wheel for Apple Silicon. The full app
requires Apple Silicon on macOS until its pinned dependencies support Intel Macs.

After consent, TTSNative downloads and verifies the decoded upstream release archive, builds a CPU
CLI in a temporary app folder and smoke-tests it. It stages that CLI, the upstream MIT license and
the verified English model, then activates the files together. Expect up to 160 MB of downloads and
allow a few minutes for the build. Once it succeeds, dictation works without the build tools and
without downloading anything during transcription. Existing administrators can continue to use an
absolute `TTSNATIVE_WHISPER_CLI` and its `TTSNATIVE_WHISPER_CLI_SHA256` instead. An invalid explicit
runtime fails verification and requires fixing the trusted configuration.
[Whisper.cpp source release](https://github.com/ggml-org/whisper.cpp/releases/tag/v1.9.6)

On upgrade from the earlier managed runtime, run offline dictation setup again. TTSNative reuses
the old English model only if its checksum still matches. Windows setup downloads the verified
CPU package from the upstream Windows build. Verify recognition after upgrading and repeat it
with the internet disconnected. [Windows build](https://github.com/ggml-org/whisper.cpp/releases/tag/b5907)

The Ubuntu and macOS CI jobs run the actual managed build and recognition of the upstream public
reference recording. This test verifies the host runtime and API. Native desktop packaging and
physical microphone acceptance require their own evidence, including on architectures absent from
the hosted runner matrix.

## Paired microphone transport

Browser microphone capture requires a secure context. TTSNative's LAN listener accepts an
operator-provided certificate and key, and its discovery URL currently uses the listener IP.
A usable paired audio path needs a trusted HTTPS origin whose hostname matches the certificate, QR
pairing and local resolution on the phone, certificate renewal, and clear handling of expiry and
network changes. A publicly trusted certificate for a controlled hostname can be provisioned using
DNS validation without exposing the local listener on the public internet. That approach needs
domain ownership, scoped DNS credentials and a reliable local resolver. Provisioning and renewal can
use the internet while dictation traffic stays on the LAN. A certificate-warning bypass or an
untrusted root is unsuitable for a supported setup.
[Secure browser microphone context](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
· [DNS validation and renewal](https://letsencrypt.org/docs/challenge-types/#dns-01-challenge)

When trusted LAN HTTPS is available, a separate paired API should authorize only transcription
and its minimal capability status. The host owner must explicitly grant access per device and be
able to revoke it immediately. Enforce HTTPS at the listener, existing pairing and origin checks,
per-device request limits, a global concurrency limit and bounded PCM input. Reuse the local
Whisper execution and cleanup path. Display where audio goes before starting capture. Remote
installation and general host APIs stay restricted to the host. Test absent, expired and revoked
pairings, missing consent, invalid audio, oversize requests, interrupted uploads, and a rejected
HTTP connection. Test real Android and iOS browsers with WAN disconnected while LAN stays online.

Paired devices use browser-provided on-device dictation where it is available. The host setup action
appears on the computer running TTSNative. Neither a paired connection nor an HTTPS certificate
grants access to the host dictation endpoint.

## Device test

Record the source commit, operating system, CPU, browser or installed version, and installer
filename and SHA-256 where applicable. Use a disposable Windows environment with genuine mic
access for an unsigned local diagnostic run, then repeat on the signed candidate.

1. Select a physical microphone. Speak during the meter test and record the opened input name.
   Check a second input, mute, denied permission, and disconnect/reconnect.
2. Complete optional setup, disconnect the WAN, and use the specified browser or installed app for
   the rest of the test. Keep only the LAN connected for a paired-device test.
3. In both editors, dictate a short sentence, then a 20–30 second paragraph containing pauses,
   punctuation, real and fictional names, and an uncommon term. Repeat in quiet and noisy
   conditions. Record the intended and actual text, insertions and omissions, and the elapsed time
   from Dictate to listening and Finish to insertion. Note how paragraph breaks are handled.
4. Verify cursor insertion, selection replacement, repeated dictation, undo/redo, cancellation
   and navigation during transcription. Switch chapters with a request pending and confirm the
   arrival cannot change the new chapter. Trigger a failure and confirm existing text is intact.
5. Save, exit, reopen and verify the manuscript. Create and restore a portable backup in the
   disposable environment. Dictate into Simple TTS and listen to Kokoro read the inserted text.
6. Record which connections were used, whether the mic indicator stopped, and whether scratch files
   remained after success and failure. Check the issue draft and diagnostic logs for private
   content. Keep the sample recording, transcript and diagnostic evidence local.

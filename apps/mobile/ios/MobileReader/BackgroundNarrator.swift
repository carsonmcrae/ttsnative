// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Run a single opt-in phone narration independently of WebKit and screen state.
 * Scope: Local speech, audio focus, system controls, sleep deadline and terminal cleanup.
 * Does NOT belong: Purchase checks, network access or retaining a book after playback.
 */

import Foundation
import AVFoundation
import MediaPlayer

@MainActor
final class BackgroundNarrator: NSObject, AVSpeechSynthesizerDelegate {
    private weak var reader: Reader?
    private var queue: NarrationQueue
    private let audio = AVAudioSession.sharedInstance()
    private let speech = AVSpeechSynthesizer()
    private var voice: AVSpeechSynthesisVoice?
    private var utterance: AVSpeechUtterance?
    private var started = false
    private var active = false
    private var ended = false
    private var controls: [(MPRemoteCommand, Any)] = []
    private var observers: [NSObjectProtocol] = []
    private let clock = ContinuousClock()
    private var sleepAt: ContinuousClock.Instant?
    private var idleUntil: ContinuousClock.Instant?
    private var deadline: Task<Void, Never>?
    private var watchdog: Task<Void, Never>?

    init(_ queue: NarrationQueue, reader: Reader) {
        self.queue = queue
        self.reader = reader
        super.init()
    }

    func start() {
        if !queue.voice.isEmpty {
            guard let selected = AVSpeechSynthesisVoice(identifier: queue.voice) else {
                end("error", code: "VOICE")
                return
            }
            voice = selected
        }
        speech.usesApplicationAudioSession = true
        speech.delegate = self
        installControls()
        observeAudio()
        setTimer(queue.initialSleepMs)
        read()
    }

    func transport(_ data: [String: Any]) {
        guard NarrationQueue.requestId(data) == queue.id,
              let name = data["command"] as? String,
              let command = NarrationQueue.Command(rawValue: name) else { return }
        perform(command)
    }

    func timer(_ data: [String: Any]) {
        guard NarrationQueue.requestId(data) == queue.id, !expired(),
              let delay = NarrationQueue.sleepMs(data) else { return }
        setTimer(delay)
    }

    func reconcile() {
        guard !expired(), started || queue.paused else { return }
        publishPosition()
    }

    private func setTimer(_ milliseconds: Int) {
        sleepAt = milliseconds > 0 ? clock.now.advanced(by: .milliseconds(milliseconds)) : nil
        scheduleDeadline()
    }

    private func scheduleDeadline() {
        deadline?.cancel()
        idleUntil = queue.paused && sleepAt == nil ? clock.now.advanced(by: .seconds(600)) : nil
        guard let due = sleepAt ?? idleUntil else { return }
        deadline = Task { [weak self] in
            do { try await ContinuousClock().sleep(until: due) } catch { return }
            guard !Task.isCancelled else { return }
            _ = self?.expired()
        }
    }

    // iOS can suspend a paused app. Recheck before accepting any command, including resume.
    private func expired() -> Bool {
        if ended { return true }
        if let sleepAt, clock.now >= sleepAt { end("slept") }
        else if let idleUntil, clock.now >= idleUntil { end("interrupted") }
        return ended
    }

    private func perform(_ command: NarrationQueue.Command) {
        guard !expired() else { return }
        guard queue.apply(command) else { reconcile(); return }
        cancelUtterance()
        scheduleDeadline()
        if queue.paused {
            publishPosition()
            releaseAudio()
        } else {
            read()
            // Acknowledge an accepted skip or resume while the engine starts the new line.
            if !ended && !started { publishPosition() }
        }
    }

    private func read() {
        guard !expired(), !queue.paused else { return }
        if !active {
            do {
                try audio.setCategory(.playback, mode: .spokenAudio, options: [])
                try audio.setActive(true)
                active = true
            } catch {
                end("error", code: "PLAY")
                return
            }
        }
        let line = AVSpeechUtterance(string: queue.textToSpeak())
        if let voice { line.voice = voice }
        line.rate = min(AVSpeechUtteranceMaximumSpeechRate, AVSpeechUtteranceDefaultSpeechRate * queue.rate)
        utterance = line
        started = false
        limit(line, seconds: 12)
        speech.speak(line)
    }

    private func limit(_ line: AVSpeechUtterance, seconds: Int) {
        watchdog?.cancel()
        watchdog = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(seconds)) } catch { return }
            guard !Task.isCancelled, let self, self.utterance === line, !self.expired() else { return }
            self.end("error", code: "PLAY")
        }
    }

    private func cancelUtterance() {
        // Invalidate identity before stopping. A cancellation can arrive after a skip or resume.
        utterance = nil
        started = false
        watchdog?.cancel()
        speech.stopSpeaking(at: .immediate)
    }

    private func releaseAudio() {
        guard active else { return }
        active = false
        try? audio.setActive(false, options: .notifyOthersOnDeactivation)
    }

    func stop() {
        guard !ended else { return }
        ended = true
        deadline?.cancel()
        for observer in observers { NotificationCenter.default.removeObserver(observer) }
        observers.removeAll()
        for (control, token) in controls { control.removeTarget(token) }
        controls.removeAll()
        speech.delegate = nil
        cancelUtterance()
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        releaseAudio()
    }

    private func end(_ event: String, code: String? = nil) {
        guard !ended else { return }
        stop()
        var result: [String: Any] = ["event": event, "id": queue.id, "index": queue.index]
        if let code { result["code"] = code }
        reader?.publish(result, from: self, terminal: true)
    }

    private func publishPosition() {
        // Never send a title, filename, voice identifier or book contents to system surfaces.
        let center = MPRemoteCommandCenter.shared()
        center.playCommand.isEnabled = queue.paused
        center.pauseCommand.isEnabled = !queue.paused
        center.previousTrackCommand.isEnabled = queue.index > 0
        center.nextTrackCommand.isEnabled = queue.index + 1 < queue.passages.count
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [
            MPMediaItemPropertyTitle: "TTSNative",
            MPMediaItemPropertyArtist: queue.passageLabel,
            MPNowPlayingInfoPropertyPlaybackRate: queue.paused ? 0.0 : Double(queue.rate)
        ]
        reader?.publish(queue.position, from: self, terminal: false)
    }

    private func bind(_ command: MPRemoteCommand, _ action: @escaping @MainActor (BackgroundNarrator) -> Void) {
        command.isEnabled = true
        let token = command.addTarget { [weak self] _ in
            guard let self else { return .commandFailed }
            Task { @MainActor in
                guard !self.expired() else { return }
                action(self)
            }
            return .success
        }
        controls.append((command, token))
    }

    private func installControls() {
        let center = MPRemoteCommandCenter.shared()
        bind(center.playCommand) { $0.perform(.resume) }
        bind(center.pauseCommand) { $0.perform(.pause) }
        bind(center.togglePlayPauseCommand) { $0.perform($0.queue.paused ? .resume : .pause) }
        bind(center.nextTrackCommand) { $0.perform(.next) }
        bind(center.previousTrackCommand) { $0.perform(.previous) }
        bind(center.stopCommand) { $0.end("interrupted") }
    }

    private func observeAudio() {
        let center = NotificationCenter.default
        observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification,
                                            object: audio, queue: .main) { [weak self] note in
            let type = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
            guard type == AVAudioSession.InterruptionType.began.rawValue else { return }
            Task { @MainActor in self?.perform(.pause) }
        })
        observers.append(center.addObserver(forName: AVAudioSession.routeChangeNotification,
                                            object: audio, queue: .main) { [weak self] note in
            let reason = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
            guard reason == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue else { return }
            Task { @MainActor in self?.perform(.pause) }
        })
        for name in [AVAudioSession.mediaServicesWereLostNotification, AVAudioSession.mediaServicesWereResetNotification] {
            observers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                Task { @MainActor in self?.end("interrupted") }
            })
        }
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart line: AVSpeechUtterance) {
        guard line === utterance, !expired() else { return }
        started = true
        limit(line, seconds: 240)
        publishPosition()
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, willSpeakRangeOfSpeechString range: NSRange,
                           utterance line: AVSpeechUtterance) {
        guard line === utterance, !expired() else { return }
        queue.noteWord(range)
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish line: AVSpeechUtterance) {
        guard line === utterance, !expired() else { return }
        watchdog?.cancel()
        utterance = nil
        guard started else { end("error", code: "PLAY"); return }
        if queue.apply(.next) { read() }
        else { end("done") }
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel line: AVSpeechUtterance) {
        guard line === utterance, !expired() else { return }
        end("interrupted")
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didPause line: AVSpeechUtterance) {
        if line === utterance { perform(.pause) }
    }
}

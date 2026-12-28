// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Validate one in-memory narration request and track its original passage positions.
 * Scope: Bridge limits, transport, UTF-16 word offsets and queued progress.
 * Does NOT belong: File access, speaking, persistent storage or purchases.
 */

import Foundation
import CoreFoundation

struct NarrationQueue {
    enum Command: String { case pause, resume, next, previous }

    let id: Int
    let voice: String
    let rate: Float
    let passages: [String]
    let initialSleepMs: Int
    private(set) var index: Int
    private(set) var paused = false
    private var startOffset = 0
    private var wordOffset = 0

    // JSONSerialization bridges both numbers and Booleans to NSNumber.
    private static func number(_ raw: Any?) -> NSNumber? {
        guard let value = raw as? NSNumber, CFGetTypeID(value) != CFBooleanGetTypeID() else { return nil }
        return value
    }

    private static func integer(_ raw: Any?) -> Int? {
        guard let value = number(raw)?.doubleValue, value >= 0, value <= 9_007_199_254_740_991 else { return nil }
        return Int(exactly: value)
    }

    static func requestId(_ data: [String: Any]) -> Int? { integer(data["id"]) }

    static func sleepMs(_ data: [String: Any]) -> Int? {
        guard let value = integer(data["sleepMs"]), value <= 7_200_000 else { return nil }
        return value
    }

    init?(_ data: [String: Any]) {
        guard let id = Self.requestId(data),
              let delay = Self.sleepMs(data),
              let passages = data["passages"] as? [String], (1...20_000).contains(passages.count),
              let index = Self.integer(data["index"]), passages.indices.contains(index),
              let voice = data["voice"] as? String, voice.utf16.count <= 512, !voice.utf8.contains(0),
              let rate = Self.number(data["rate"])?.doubleValue, (0.5...2.0).contains(rate) else { return nil }
        var remaining = 500_000
        for passage in passages {
            let length = passage.utf16.count
            guard (1...650).contains(length), length <= remaining, !passage.utf8.contains(0),
                  !passage.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
            remaining -= length
        }
        self.id = id
        self.initialSleepMs = delay
        self.passages = passages
        self.index = index
        self.voice = voice
        self.rate = Float(rate)
    }

    var position: [String: Any] {
        ["event": "position", "id": id, "index": index, "paused": paused]
    }

    var passageLabel: String { "Passage \(index + 1) of \(passages.count)" }

    // Recreate utterances when resuming so that pausing can fully release the audio session.
    mutating func textToSpeak() -> String {
        startOffset = wordOffset
        return (passages[index] as NSString).substring(from: startOffset)
    }

    mutating func noteWord(_ range: NSRange) {
        let passage = passages[index]
        let remaining = passage.utf16.count - startOffset
        guard range.location >= 0, range.location < remaining,
              range.length > 0, range.length <= remaining - range.location else { return }
        let absolute = NSRange(location: startOffset + range.location, length: range.length)
        if Range(absolute, in: passage) != nil { wordOffset = absolute.location }
    }

    mutating func apply(_ command: Command) -> Bool {
        switch command {
        case .pause, .resume:
            let requested = command == .pause
            guard requested != paused else { return false }
            paused = requested
        case .next, .previous:
            let requested = index + (command == .next ? 1 : -1)
            guard passages.indices.contains(requested) else { return false }
            index = requested
            wordOffset = 0
            startOffset = 0
        }
        return true
    }
}

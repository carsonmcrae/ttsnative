// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the iPhone queue with the same JSON types as the script bridge.
 * Scope: Bounds, invalid payloads, word offsets, absolute positions, skips and privacy.
 * Does NOT belong: Simulating iOS audio hardware, interruptions or Lock Screen controls.
 */

import Foundation

@main
struct NarrationQueueTest {
    static let request: [String: Any] = [
        "id": 7, "passages": ["First", "A \u{1F4D6} private chapter", "End"],
        "index": 1, "voice": "system.voice", "rate": 1.25, "sleepMs": 7_200_000
    ]

    static func changing(_ key: String, _ value: Any) -> [String: Any] {
        var copy = request
        copy[key] = value
        return copy
    }

    static func main() throws {
        let bytes = try JSONSerialization.data(withJSONObject: request)
        let message = try JSONSerialization.jsonObject(with: bytes) as! [String: Any]
        guard var queue = NarrationQueue(message) else { fatalError("Valid JSON narration was rejected") }
        precondition(queue.id == 7 && queue.index == 1 && queue.rate == 1.25 && queue.initialSleepMs == 7_200_000)
        precondition(queue.passageLabel == "Passage 2 of 3")
        precondition(Set(queue.position.keys) == ["event", "id", "index", "paused"])
        precondition(queue.position["index"] as? Int == 1 && queue.position["paused"] as? Bool == false)
        precondition(queue.textToSpeak() == "A \u{1F4D6} private chapter")
        queue.noteWord(NSRange(location: 5, length: 7))
        precondition(queue.apply(.pause) && !queue.apply(.pause))
        precondition(queue.position["paused"] as? Bool == true)
        precondition(queue.apply(.resume) && queue.textToSpeak() == "private chapter")
        queue.noteWord(NSRange(location: 8, length: 7))
        queue.noteWord(NSRange(location: NSNotFound, length: 1))
        precondition(queue.apply(.pause) && queue.apply(.resume) && queue.textToSpeak() == "chapter")
        precondition(queue.apply(.pause) && queue.apply(.next) && queue.paused)
        precondition(queue.index == 2 && !queue.apply(.next))
        precondition(queue.apply(.resume) && queue.textToSpeak() == "End")
        precondition(queue.apply(.previous) && queue.textToSpeak() == "A \u{1F4D6} private chapter")
        precondition(queue.apply(.previous) && !queue.apply(.previous) && queue.index == 0)

        for (key, value) in [
            ("index", -1 as Any), ("index", 3), ("index", 1.5), ("id", false), ("id", "7"),
            ("sleepMs", 7_200_001), ("sleepMs", -1), ("sleepMs", true), ("rate", true),
            ("rate", 0.49), ("rate", 2.01), ("voice", "voice\0"), ("passages", [String]()),
            ("passages", ["First", " "]), ("passages", ["First", "bad\0text"]),
            ("passages", ["First", String(repeating: "\u{1F4D6}", count: 326)]),
            ("passages", Array(repeating: "a", count: 20_001))
        ] as [(String, Any)] {
            precondition(NarrationQueue(changing(key, value)) == nil, "Accepted invalid \(key)")
        }
        var full = Array(repeating: String(repeating: "x", count: 25), count: 20_000)
        precondition(NarrationQueue(changing("passages", full)) != nil)
        full[0].append("!")
        precondition(NarrationQueue(changing("passages", full)) == nil)
        precondition(NarrationQueue.sleepMs(["sleepMs": 0]) == 0)
        precondition(NarrationQueue.sleepMs(["sleepMs": 2.5]) == nil)
        precondition(NarrationQueue.requestId(["id": 9_007_199_254_740_992]) == nil)
    }
}

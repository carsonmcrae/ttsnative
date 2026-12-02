// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Supply a final transcript in editor integration tests.
 * Scope: The on-device recognition API boundary.
 * Does NOT belong: Real microphone input or recognition lifecycle tests.
 */
import { vi } from 'vitest';

export function stubDictation(passage: string) {
  class Recognition extends EventTarget {
    static available = async () => 'available';
    processLocally = true;

    start() {
      this.dispatchEvent(
        Object.assign(new Event('result'), {
          resultIndex: 0,
          results: [{ isFinal: true, 0: { transcript: passage } }],
        }),
      );
    }

    stop() {
      this.dispatchEvent(new Event('end'));
    }

    abort() {}
  }
  vi.stubGlobal('SpeechRecognition', Recognition);
}

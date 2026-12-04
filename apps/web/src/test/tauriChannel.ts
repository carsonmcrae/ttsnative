// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Model the native progress channel in update tests.
 * Scope: Receiving native test messages without loading Tauri.
 * Does NOT belong: Mocking command results or update state.
 */
export class TestTauriChannel {
  onmessage: (message: unknown) => void = () => undefined;
}

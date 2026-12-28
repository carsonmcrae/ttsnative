// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Expose one app-wide PlaybackController to React and keep it in sync with preferences.
 * Scope: Creates the controller with real fetch/audio dependencies (or injected ones for tests),
 *   subscribes via useSyncExternalStore, applies saved voice/rate/pace once, debounces progress
 *   saves, applies this device's narration volume, wires the Media Session API (lock-screen and
 *   hardware media keys) and hosts the background music, which follows this player.
 * Does NOT belong: Player UI (PlayerBar), keyboard shortcuts (useShortcuts) or music rules
 *   (features/music).
 */
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { ApiError, api, describeError, prepareAudio } from '@/api/client';
import { keys, usePreferences } from '@/api/queries';
import { readNarrationVolume } from '@/features/mixer/narration';
import { MusicProvider } from '@/features/music/MusicProvider';
import { reportError } from '@/lib/errorReports';
import type { MediaLike, PlayerState } from './controller';
import { PlaybackController } from './controller';

interface PlayerContextValue {
  controller: PlaybackController;
  state: PlayerState;
  preferencesReady: boolean;
  closeDocument: () => Promise<boolean>;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);
const SAVE_DEBOUNCE_MS = 800;

function createController(
  media: MediaLike,
  onSaved: (documentId: string, closing: boolean) => Promise<void> | undefined,
) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const writes = new Map<string, Promise<void>>();
  const saveNow = (documentId: string, index: number, voiceId: string, closing = false) => {
    globalThis.clearTimeout(timers.get(documentId));
    timers.delete(documentId);
    // Finish any in-flight update first so an older position cannot overwrite the closing position.
    const previous = writes.get(documentId) ?? Promise.resolve();
    const write = previous
      .catch(() => undefined)
      .then(() =>
        api(`/api/documents/${documentId}/progress`, {
          method: 'PUT',
          json: { segmentIndex: index, voiceId },
        }),
      )
      .then(() => onSaved(documentId, closing));
    writes.set(documentId, write);
    const release = () => {
      if (writes.get(documentId) === write) writes.delete(documentId);
    };
    void write.then(release, release);
    return write;
  };
  const controller = new PlaybackController(
    {
      media,
      fetchSegment: (documentId, index, voiceId, pace, prefetch, signal) =>
        prepareAudio(`/api/documents/${documentId}/segments/${index}/audio`, {
          query: { voice: voiceId, pace, prefetch: prefetch || undefined },
          signal,
        }),
      saveProgress: (documentId, index, voiceId) => {
        globalThis.clearTimeout(timers.get(documentId));
        timers.set(
          documentId,
          globalThis.setTimeout(() => {
            void saveNow(documentId, index, voiceId).catch(() => undefined);
          }, SAVE_DEBOUNCE_MS),
        );
      },
      toError: (error) => {
        const code = error instanceof ApiError ? error.code : 'playback_error';
        const report = reportError(error, 'runtime', code);
        return { code, message: describeError(error), report };
      },
    },
    { voiceId: 'kokoro:af_heart', rate: 1, pace: 1 },
  );
  return { controller, saveNow };
}

function useMediaSession(controller: PlaybackController, state: PlayerState): void {
  const { document, segmentIndex, status } = state;
  const title = document?.title;
  const artist = useMemo(
    () => (document ? controller.sectionAt(segmentIndex)?.title : undefined) ?? 'TTSNative',
    [controller, document, segmentIndex],
  );
  const hasDocument = document !== null;
  const playing = status === 'playing';

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata =
      title === undefined ? null : new MediaMetadata({ title, artist, album: 'TTSNative' });
  }, [title, artist]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (!hasDocument) {
      navigator.mediaSession.playbackState = 'none';
      return;
    }
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }, [hasDocument, playing]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return undefined;
    const handlers: [MediaSessionAction, () => void][] = [
      ['play', () => void controller.play('gesture')],
      ['pause', () => controller.pause()],
      ['previoustrack', () => void controller.previous()],
      ['nexttrack', () => void controller.next()],
    ];
    for (const [action, handler] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Unsupported action on this browser.
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          // ignore
        }
      }
    };
  }, [controller]);
}

export function PlayerProvider({
  children,
  media,
}: Readonly<{ children: ReactNode; media?: MediaLike }>) {
  const queryClient = useQueryClient();
  const [{ controller, saveNow }] = useState(() => {
    const created = createController(media ?? new Audio(), (documentId, closing) => {
      // Refresh only the library list and this document's summary — never cached section text.
      void queryClient.invalidateQueries({ queryKey: keys.documents, exact: true });
      const summary = queryClient.invalidateQueries({
        queryKey: keys.document(documentId),
        exact: true,
        refetchType: closing ? 'all' : 'active',
      });
      // Immediate reopening should use the just-saved position even if this summary was inactive.
      return closing ? summary : undefined;
    });
    // The narration level chosen in the audio mixer on this device.
    created.controller.setVolume(readNarrationVolume() / 100);
    return created;
  });
  const state = useSyncExternalStore(
    (listener) => controller.subscribe(listener),
    () => controller.getState(),
  );
  const preferences = usePreferences();
  const applied = useRef(false);
  const [preferencesReady, setPreferencesReady] = useState(false);

  useEffect(() => {
    if (applied.current || !preferences.data) return;
    applied.current = true;
    controller.setRate(preferences.data.playbackRate);
    void controller.setVoice(preferences.data.defaultVoiceId);
    void controller.setPace(preferences.data.pace);
    setPreferencesReady(true);
  }, [controller, preferences.data]);

  useEffect(() => () => controller.unload(), [controller]);
  useMediaSession(controller, state);

  const closeDocument = useCallback(async () => {
    const { document, segmentIndex, voiceId } = controller.getState();
    if (!document) return false;
    controller.pause(false);
    await saveNow(document.id, segmentIndex, voiceId, true);
    if (controller.getState().document?.id !== document.id) return false;
    controller.unload();
    return true;
  }, [controller, saveNow]);

  const value = useMemo(
    () => ({
      controller,
      state,
      preferencesReady: preferencesReady || preferences.isError,
      closeDocument,
    }),
    [controller, state, preferencesReady, preferences.isError, closeDocument],
  );
  return (
    <PlayerContext.Provider value={value}>
      <MusicProvider player={controller}>{children}</MusicProvider>
    </PlayerContext.Provider>
  );
}

export function usePlayer(): PlayerContextValue {
  const value = useContext(PlayerContext);
  if (!value) throw new Error('usePlayer must be used inside <PlayerProvider>');
  return value;
}

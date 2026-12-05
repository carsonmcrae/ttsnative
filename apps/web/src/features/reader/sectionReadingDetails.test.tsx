// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Exercise the section reading panel with long dialogue and overlapping audio.
 * Scope: Passage numbering, navigation, assignment scope, mixer state, refresh and request failures.
 * Does NOT belong: Synthesizing audio or modifying a book preset.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import * as library from '@/features/music/library';
import { useMusic } from '@/features/music/MusicProvider';
import { usePlayer } from '@/features/player/PlayerProvider';
import { useSfx } from '@/features/sfx/SfxProvider';
import { documentDetail, json, mockReaderApi, renderWithApp, sectionText } from '@/test/render';
import { SectionReadingDetails } from './SectionReadingDetails';

const section = { index: 1, title: 'Ferry crossing', startSegment: 2, segmentCount: 10 };
const base = documentDetail();
const book = documentDetail({ ...base, segmentCount: 12, sections: [base.sections[0]!, section] });
const root = 'GET /api/documents/' + book.id;
const sectionKey = root + '/sections/1';
const indexes = Array.from({ length: 10 }, (_, offset) => section.startSegment + offset);
const error = () => json({ error: { code: 'offline', message: 'Offline section.' } }, 503);

function Mixer() {
  const { music } = useMusic();
  const { sfx } = useSfx();
  const { controller } = usePlayer();
  return (
    <button
      onClick={async () => {
        await controller.load(book, 2, false);
        music.setEnabled(true);
        sfx.setEnabled(true);
      }}
    >
      Enable mixer
    </button>
  );
}

function openDetails(routes: Record<string, unknown>) {
  mockReaderApi(book, routes);
  const jump = vi.fn();
  const view = renderWithApp(
    <>
      <Mixer />
      <SectionReadingDetails
        documentId={book.id}
        section={section}
        originalPage={undefined}
        playerHasDocument
        narratorId="narrator"
        dialogueVoiceId="dialogue"
        voiceName={(id) => 'Voice ' + id}
        styled={new Map([[4, 'Low voice']])}
        skipped={new Set([4, 5])}
        onJump={jump}
      />
    </>,
  );
  return { ...view, jump, user: userEvent.setup() };
}

it('pages through a long cast, jumps to the true segment, and folds the selected character', async () => {
  const { user, jump } = openDetails({
    [sectionKey + '/characters']: [{ name: 'Ada', voiceId: null, indexes }],
  });
  const character = await screen.findByRole('button', { name: 'Ada · 10 lines · Voice dialogue' });
  await user.click(character);
  const cast = within(screen.getByRole('list', { name: 'Ada dialogue' }));
  expect(cast.getAllByRole('button')).toHaveLength(8);
  expect(screen.getByRole('button', { name: 'Previous passages' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Next passages' }));
  expect(screen.getByText('9–10 of 10')).toBeVisible();
  await user.click(cast.getByRole('button', { name: /Sentence 10 / }));
  expect(jump).toHaveBeenCalledWith(11);
  expect(screen.getByRole('button', { name: 'Next passages' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Previous passages' }));
  expect(screen.getByText('1–8 of 10')).toBeVisible();
  await user.click(character);
  expect(character).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('list', { name: 'Ada dialogue' })).toBeNull();
  await user.click(screen.getByText('2 sentences with reading overrides'));
  const overrides = within(screen.getByRole('list', { name: 'Reading overrides in this section' }));
  await user.click(
    overrides.getByRole('button', { name: /Low voice · Skipped when reading aloud · Sentence 3/ }),
  );
  expect(jump).toHaveBeenLastCalledWith(4);
});

it.each([true, false])(
  'shows section media availability %s and labels a stale effect continuing from the previous section',
  async (available) => {
    const { user, jump } = openDetails({
      [root + '/media']: [
        {
          sectionIndex: null,
          media: { id: 'a', kind: 'music', name: 'Waves', volume: 32, available },
        },
        {
          sectionIndex: 1,
          media: { id: 'b', kind: 'effect', name: 'Harbour bell', volume: 27, available },
        },
      ],
      [root + '/sound-effects']: {
        effects: [
          {
            id: 'old',
            soundId: 'archived-sound',
            segmentIndex: 0,
            untilSegment: 5,
            enabled: true,
            status: 'accepted',
            stale: true,
          },
        ],
        analyses: [],
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Enable mixer' }));
    const suffix = available ? '' : ' · Audio unavailable';
    expect(
      await screen.findByText('Waves · On · 10% mixer volume · Book assignment at 32%' + suffix),
    ).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Sound effects · On' })).toBeVisible();
    const items = within(
      screen.getByRole('list', { name: 'Sound effect placements in this section' }),
    );
    expect(
      items.getByText('Harbour bell · Section assignment at 27%' + suffix + ' · Sentence 1'),
    ).toBeVisible();
    await user.click(
      items.getByRole('button', {
        name: /archived-sound · Enabled · Needs review · Continues from previous section · Sentence 1/,
      }),
    );
    expect(jump).toHaveBeenCalledWith(2);
  },
);

it.each([true, false])(
  'shows book-wide effect availability %s without claiming a sentence placement',
  async (available) => {
    openDetails({
      [root + '/media']: [
        {
          sectionIndex: null,
          media: { id: 'g', kind: 'effect', name: 'Ship horn', volume: 38, available },
        },
      ],
    });
    expect(
      await screen.findByText(
        'Ship horn · Book assignment at 38%' + (available ? '' : ' · Audio unavailable'),
      ),
    ).toBeVisible();
    expect(
      screen.queryByRole('list', { name: 'Sound effect placements in this section' }),
    ).toBeNull();
  },
);

it.each(['text', 'cast'])(
  'reports a %s fetch failure and the imported audio error',
  async (failed) => {
    openDetails({
      [sectionKey]: failed === 'text' ? error : sectionText(book, 1),
      [sectionKey + '/characters']: failed === 'cast' ? error : [],
      [root + '/media']: error,
    });
    for (const title of [
      "Couldn't load section dialogue.",
      "Couldn't load section music.",
      "Couldn't load all section effects.",
    ]) {
      const message = await screen.findByText(title);
      const alert = message.closest<HTMLElement>('[role="alert"]')!;
      expect(alert).toHaveTextContent('Offline section.');
      expect(within(alert).getByRole('link', { name: 'Report on GitHub' })).toBeVisible();
    }
  },
);

it('hides previously loaded passage links during a text refresh and shows the updated text afterward', async () => {
  let finish: (() => void) | undefined;
  let loading = false;
  const content = sectionText(book, 1);
  const { queryClient, user } = openDetails({
    [sectionKey]: () =>
      loading
        ? new Promise((resolve) => {
            finish = () =>
              resolve({
                ...content,
                segments: content.segments.map((s) => ({ ...s, text: 'Revised text.' })),
              });
          })
        : content,
    [sectionKey + '/characters']: [],
    [root + '/media']: [
      {
        sectionIndex: 1,
        media: { id: 'bell', kind: 'effect', name: 'Dock bell', volume: 10, available: true },
      },
    ],
  });
  await user.click(await screen.findByText('2 sentences with reading overrides'));
  expect(screen.getByRole('list', { name: 'Reading overrides in this section' })).toBeVisible();
  loading = true;
  act(() => {
    void queryClient.invalidateQueries({
      queryKey: ['documents', book.id, 'sections', 1],
      exact: true,
    });
  });
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  await waitFor(() => expect(screen.queryByText('2 sentences with reading overrides')).toBeNull());
  expect(
    screen.queryByRole('list', { name: 'Sound effect placements in this section' }),
  ).toBeNull();
  await act(async () => finish?.());
  await user.click(await screen.findByText('2 sentences with reading overrides'));
  expect(
    within(screen.getByRole('list', { name: 'Reading overrides in this section' })).getAllByText(
      'Revised text.',
    ),
  ).toHaveLength(2);
});

it('can display a device without bundled music tracks', async () => {
  vi.spyOn(library, 'TRACKS', 'get').mockReturnValue([]);
  openDetails({});
  expect(await screen.findByText(/No track selected · Off/)).toBeVisible();
});

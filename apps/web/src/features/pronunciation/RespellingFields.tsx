// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The fields for one pronunciation: the word as written, how to say it and, if wanted, its
 *   exact sounds, each heard side by side.
 * Scope: "Word or name" and "Say it as" (written the way it sounds, with plain examples; hyphens and
 *   capitals for the stressed syllable), "Hear as written" and "Hear respelling" in the reading voice,
 *   "Hear exact sounds" in a voice that follows them, what a chosen set of sounds means for each voice,
 *   what is playing announced politely, and preview errors. Shared by Settings and the reader's dialog.
 * Does NOT belong: Saving, scopes or the list of rules (PronunciationSection, FixPronunciationDialog).
 */
import { Square, Volume2 } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { Button } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Input } from '@/components/ui/Field';
import type { VoiceInfo } from '@/api/types';
import { ExactSounds } from './ExactSounds';
import { MAX_SAY_AS_CHARS, MAX_WORD_CHARS } from './pronunciationRules';
import type { Heard, PronunciationPreview } from './usePronunciationPreview';

const RESPELLING_HINT =
  'Write it as it sounds: gnocchi → NYOH-kee, quinoa → KEEN-wah, Nguyen → Win. Join syllables with ' +
  'hyphens and put the stressed one in capitals. No special symbols needed.';
const SPELLING_HINT =
  'Cloned and designed voices read this spelling. Built-in voices use the exact sounds.';

const PLAYING: Record<Heard, string> = {
  written: 'Playing the word as written.',
  respelling: 'Playing the respelling.',
  sounds: 'Playing the exact sounds.',
};

function HearButton({
  kind,
  text,
  preview,
  exact,
  children,
}: Readonly<{
  kind: Heard;
  text: string;
  preview: PronunciationPreview;
  exact?: { ipa: string; voiceId: string };
  children: ReactNode;
}>) {
  const playing = preview.playing === kind;
  return (
    <Button
      size="sm"
      icon={playing ? <Square size={13} fill="currentColor" /> : <Volume2 size={15} />}
      loading={preview.loading === kind}
      disabled={text.trim() === '' || (preview.loading !== null && preview.loading !== kind)}
      aria-pressed={playing}
      onClick={() => void preview.hear(kind, text, exact)}
    >
      {children}
    </Button>
  );
}

export function RespellingFields({
  word,
  sayAs,
  ipa,
  onWord,
  onSayAs,
  onIpa,
  preview,
  exactVoice,
  wordHint = 'As it is written in your documents.',
  sayAsRef,
}: Readonly<{
  word: string;
  sayAs: string;
  ipa: string | null;
  onWord: (word: string) => void;
  onSayAs: (sayAs: string) => void;
  onIpa: (ipa: string | null) => void;
  preview: PronunciationPreview;
  /** The voice exact sounds are heard in; none when no voice that follows them is installed. */
  exactVoice: VoiceInfo | undefined;
  wordHint?: string;
  /** The respelling field, for moving focus to it. */
  sayAsRef?: Ref<HTMLInputElement>;
}>) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Word or name" hint={wordHint}>
          {({ id, describedBy }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              maxLength={MAX_WORD_CHARS}
              value={word}
              onChange={(event) => onWord(event.target.value)}
            />
          )}
        </Field>
        <Field label="Say it as" hint={ipa ? SPELLING_HINT : RESPELLING_HINT}>
          {({ id, describedBy }) => (
            <Input
              id={id}
              ref={sayAsRef}
              aria-describedby={describedBy}
              maxLength={MAX_SAY_AS_CHARS}
              placeholder="NYOH-kee"
              autoComplete="off"
              spellCheck={false}
              value={sayAs}
              onChange={(event) => onSayAs(event.target.value)}
            />
          )}
        </Field>
      </div>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Compare in the reading voice</legend>
        <HearButton kind="written" text={word} preview={preview}>
          Hear as written
        </HearButton>
        <HearButton kind="respelling" text={sayAs} preview={preview}>
          Hear respelling
        </HearButton>
        {ipa && exactVoice ? (
          <HearButton
            kind="sounds"
            text={word}
            preview={preview}
            exact={{ ipa, voiceId: exactVoice.id }}
          >
            Hear exact sounds ({exactVoice.name})
          </HearButton>
        ) : null}
        {ipa ? (
          <Button size="sm" variant="ghost" onClick={() => onIpa(null)}>
            Remove exact sounds
          </Button>
        ) : null}
      </fieldset>
      <StatusRegion className="sr-only">
        {preview.playing ? PLAYING[preview.playing] : ''}
      </StatusRegion>
      <ExactSounds
        text={sayAs.trim() || word.trim()}
        sayAs={sayAs}
        ipa={ipa}
        onIpa={onIpa}
        onSayAs={onSayAs}
        preview={preview}
      />
      {preview.error ? <Banner tone="error">{preview.error}</Banner> : null}
    </div>
  );
}

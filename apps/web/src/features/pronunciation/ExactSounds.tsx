// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Choose exactly how a word sounds, without knowing a phonetic alphabet.
 * Scope: The sounds of a spelling (or of the sounds already chosen), each vowel changed from a list named by
 *   everyday words, which vowel is stressed, the same sounds as IPA for people who know it, and spellings of
 *   them for cloned and designed voices, heard as they are chosen. Changing a sound also picks a spelling.
 * Does NOT belong: The word and its respelling (RespellingFields), or saving (the forms that use it).
 */
import { useRef, useState } from 'react';
import { api, describeError } from '@/api/client';
import type { components } from '@/api/schema.gen';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/Field';
import { OptionList } from '@/components/ui/Menu';
import { onThisComputer } from '@/features/lan/LanIndicator';
import type { PronunciationPreview } from './usePronunciationPreview';

type Sounds = components['schemas']['SoundsOut'];
type Part = components['schemas']['SoundPart'];

const MAIN_STRESS = 'ˈ';
const MAX_IPA_CHARS = 100;

const joined = (parts: readonly Part[]) =>
  parts.map((part) => `${part.stress}${part.ipa}`).join('');

const withVowel = (parts: readonly Part[], place: number, ipa: string) =>
  joined(parts.map((part, index) => (index === place ? { ...part, ipa } : part)));

/** Moves the main stress to one vowel; a lighter stress elsewhere stays. */
const withStress = (parts: readonly Part[], place: number) =>
  joined(
    parts.map((part, index) => {
      if (index === place) return { ...part, stress: MAIN_STRESS };
      return part.stress === MAIN_STRESS ? { ...part, stress: '' } : part;
    }),
  );

function VowelSelect({
  part,
  position,
  vowels,
  onChange,
}: Readonly<{
  part: Part;
  position: number;
  vowels: Sounds['vowels'];
  onChange: (ipa: string) => void;
}>) {
  return (
    <Select
      aria-label={`Vowel ${position}`}
      className="w-auto"
      value={part.ipa}
      onChange={(event) => onChange(event.target.value)}
    >
      {vowels.some(({ ipa }) => ipa === part.ipa) ? null : (
        <option value={part.ipa}>{part.ipa}</option>
      )}
      {vowels.map(({ ipa, spelling, example }) => (
        <option key={ipa} value={ipa}>
          {spelling}, as in {example}
        </option>
      ))}
    </Select>
  );
}

function SoundParts({
  sounds,
  onChange,
}: Readonly<{ sounds: Sounds; onChange: (ipa: string) => void }>) {
  const { parts } = sounds;
  const vowels = parts.flatMap((part, place) => (part.vowel ? [{ part, place }] : []));
  const oneWord = !parts.some(({ ipa }) => ipa === ' ');
  return (
    <>
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="mb-1.5 text-sm font-medium">Sounds, in order</legend>
        {parts.map((part, place) =>
          part.vowel ? (
            <VowelSelect
              key={place}
              part={part}
              position={vowels.findIndex((vowel) => vowel.place === place) + 1}
              vowels={sounds.vowels}
              onChange={(ipa) => onChange(withVowel(parts, place, ipa))}
            />
          ) : (
            <span key={place} className="font-medium">
              {part.spelling}
            </span>
          ),
        )}
      </fieldset>
      {vowels.length > 1 && oneWord ? (
        <Field label="Stressed vowel">
          {({ id }) => (
            <Select
              id={id}
              value={vowels.find(({ part }) => part.stress === MAIN_STRESS)?.place ?? ''}
              onChange={(event) => onChange(withStress(parts, Number(event.target.value)))}
            >
              <option value="" disabled>
                Choose…
              </option>
              {vowels.map(({ part, place }, index) => (
                <option key={place} value={place}>
                  {`Vowel ${index + 1} (${part.spelling})`}
                </option>
              ))}
            </Select>
          )}
        </Field>
      ) : null}
    </>
  );
}

interface ExactSoundsProps {
  /** Where to start when no sounds are chosen yet: the respelling, or the word itself. */
  text: string;
  sayAs: string;
  ipa: string | null;
  onIpa: (ipa: string | null) => void;
  onSayAs: (sayAs: string) => void;
  preview: PronunciationPreview;
}

export function ExactSounds({
  text,
  sayAs,
  ipa,
  onIpa,
  onSayAs,
  preview,
}: Readonly<ExactSoundsProps>) {
  const [answer, setAnswer] = useState<Sounds | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The spelling the sounds were read from; none once they were chosen here. */
  const [readFrom, setReadFrom] = useState<string | null>(null);
  const latest = useRef(0);
  // Sounds read from a spelling that has changed since, or that were removed, no longer describe the word.
  const sounds = ipa || readFrom === text ? answer : null;

  /** The sounds of a spelling or of typed IPA; an answer that a newer question overtook is ignored. */
  const read = async (body: { text: string } | { ipa: string }) => {
    latest.current += 1;
    const asked = latest.current;
    try {
      const found = await api<Sounds>('/api/pronunciations/sounds', { method: 'POST', json: body });
      if (asked !== latest.current) return null;
      setAnswer(found);
      setError(null);
      return found;
    } catch (error_) {
      if (asked === latest.current) setError(describeError(error_));
      return null;
    }
  };

  const start = () => {
    setReadFrom(ipa ? null : text);
    if (ipa) void read({ ipa });
    else if (text) void read({ text });
  };

  /** Sounds typed as IPA stay as typed; ones chosen from a list are tidied as a dictionary writes them. */
  const change = async (next: string, chosen = false) => {
    setReadFrom(null);
    onIpa(next.trim() ? next : null);
    if (!next.trim()) {
      setError(null);
      return;
    }
    const found = await read({ ipa: next });
    if (!found) return;
    if (chosen) onIpa(found.ipa);
    onSayAs(found.spellings[0] ?? (sayAs || text));
  };

  const choose = (spelling: string, chosen: Sounds) => {
    onIpa(ipa ?? chosen.ipa);
    onSayAs(spelling);
    if (onThisComputer()) void preview.hear('respelling', spelling);
  };

  return (
    <details
      className="rounded-md border border-line px-3 py-2 text-sm"
      onToggle={(event) => {
        if (event.currentTarget.open) start();
      }}
    >
      <summary className="cursor-pointer font-medium">Choose the exact sounds</summary>
      <div className="mt-2 flex flex-col gap-4">
        <p className="text-muted">
          Change a vowel until the word sounds right. “dove” starts with “uh, as in cup”; for the
          past tense of dive, choose “oh, as in go”.
        </p>
        {sounds ? (
          <SoundParts sounds={sounds} onChange={(next) => void change(next, true)} />
        ) : null}
        {!ipa && text && text !== readFrom ? (
          <Button size="sm" className="self-start" onClick={start}>
            Start from “{text}”
          </Button>
        ) : null}
        <Field
          label="IPA"
          hint="Type or paste phonetic symbols here, such as /doʊv/. Chatterbox, including cloned and designed voices, can’t read IPA directly. It reads the spelling you choose below."
          error={error ?? undefined}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              autoComplete="off"
              spellCheck={false}
              maxLength={MAX_IPA_CHARS}
              value={ipa ?? sounds?.ipa ?? ''}
              onChange={(event) => void change(event.target.value)}
            />
          )}
        </Field>
        {sounds?.spellings.length ? (
          <div className="flex flex-col gap-1.5">
            <p className="font-medium" aria-hidden="true">
              Spelling for cloned and designed voices
            </p>
            <p className="text-[13px] text-muted">
              Built-in voices say the exact sounds. Choose a spelling to hear it in your reading
              voice and keep the one that sounds right.
            </p>
            <OptionList
              label="Spelling for cloned and designed voices"
              options={sounds.spellings.map((spelling) => ({ value: spelling, label: spelling }))}
              value={sayAs}
              onSelect={(spelling) => choose(spelling, sounds)}
            />
          </div>
        ) : null}
      </div>
    </details>
  );
}

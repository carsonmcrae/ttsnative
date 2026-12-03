// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Collect the plain-language voice description and shared audition passage.
 * Scope: Local form controls, defaults and limits for a Voice Designer request.
 * Does NOT belong: Submitting the request or showing its results.
 */
import { Button } from '@/components/ui/Button';
import { Field, Select, Textarea } from '@/components/ui/Field';

const DESCRIPTION_LIMIT = 300;
const PASSAGE_LIMIT = 200;
const RUSSIAN_ACCENT_PROMPT =
  'An adult man speaking fluent English with a clear, natural Russian accent. He grew up in Moscow. Speak clearly with measured pacing and a steady, warm tone for audiobook narration.';
export const VOICE_NAME_LIMIT = 60;
export const DEFAULT_DESIGN = {
  description: '',
  text: 'Beyond the station, a narrow road winds between the trees. We have time to see where it leads.',
  count: 2,
};

export function canGenerateVoice({ description, text }: typeof DEFAULT_DESIGN): boolean {
  return description.trim().length >= 5 && text.trim().length >= 15;
}

export function VoiceDesignInputs({
  draft,
  onChange,
  disabled,
}: Readonly<{
  draft: typeof DEFAULT_DESIGN;
  onChange: (draft: typeof DEFAULT_DESIGN) => void;
  disabled: boolean;
}>) {
  return (
    <fieldset disabled={disabled} className="flex flex-col gap-4">
      <Field
        label="Describe your voice"
        hint="Use 5–300 characters. Try a tone, pace, and way of speaking."
      >
        {({ id, describedBy }) => (
          <Textarea
            id={id}
            aria-describedby={describedBy}
            value={draft.description}
            onChange={(event) => onChange({ ...draft, description: event.target.value })}
            minLength={5}
            maxLength={DESCRIPTION_LIMIT}
            placeholder="A warm, low voice with measured pacing and a dry sense of humor"
            className="min-h-20 resize-y"
            required
          />
        )}
      </Field>
      <Button
        size="sm"
        variant="subtle"
        className="self-start"
        onClick={() => onChange({ ...draft, description: RUSSIAN_ACCENT_PROMPT })}
      >
        Fill Russian-accented English prompt
      </Button>
      <Field
        label="Audition passage"
        hint="Use 15–200 characters. Every candidate reads this same text so you can compare."
      >
        {({ id, describedBy }) => (
          <Textarea
            id={id}
            aria-describedby={describedBy}
            value={draft.text}
            onChange={(event) => onChange({ ...draft, text: event.target.value })}
            minLength={15}
            maxLength={PASSAGE_LIMIT}
            className="min-h-20 resize-y"
            required
          />
        )}
      </Field>
      <Field label="Voices to generate" className="w-fit">
        {({ id }) => (
          <Select
            id={id}
            value={draft.count}
            onChange={(event) => onChange({ ...draft, count: Number(event.target.value) })}
          >
            <option value={2}>2 voices</option>
            <option value={3}>3 voices</option>
          </Select>
        )}
      </Field>
    </fieldset>
  );
}

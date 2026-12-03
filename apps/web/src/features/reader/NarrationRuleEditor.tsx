// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Edit and audition one automatic narration rule.
 * Scope: Trigger choices, emphasis, bounded pace and pause controls, and ordinary narration previews.
 * Does NOT belong: Saving the book's rules or applying them to narration.
 */
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { describeError } from '@/api/client';
import { prepareNarrationRule } from '@/api/narrationRuleQueries';
import { useEngines, useVoices } from '@/api/queries';
import type { NarrationRule } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Banner } from '@/components/ui/Feedback';
import { Field, Input, Select } from '@/components/ui/Field';
import { useClipPlayer } from '@/features/studio/useClipPlayer';

export type NarrationTrigger = NarrationRule['trigger'];

export const TRIGGER_NAMES = {
  bold: 'Bold text',
  italic: 'Italic text',
  paragraph: 'Paragraph boundary',
  heading: 'Heading',
} satisfies Record<NarrationTrigger, string>;

export const TRIGGERS = Object.keys(TRIGGER_NAMES) as NarrationTrigger[];

type Emphasis = NonNullable<NarrationRule['emphasis']>;

export const EMPHASIS_NAMES = {
  subtle: 'Subtle',
  moderate: 'Moderate',
} satisfies Record<Emphasis, string>;

const EMPHASIS_LEVELS = Object.keys(EMPHASIS_NAMES) as Emphasis[];

export function usesPace(trigger: NarrationTrigger): boolean {
  return trigger === 'bold' || trigger === 'italic';
}

function displayValue(rule: NarrationRule): string {
  return String(usesPace(rule.trigger) ? rule.value : rule.value / 1000);
}

export interface RulePreviewProps {
  documentId: string;
  voiceId: string;
  pace: number;
  onPreview: () => void;
}

function usePreviewSupport(voiceId: string, rule: NarrationRule) {
  const voices = useVoices();
  const engines = useEngines();
  const voice = voices.data?.find((candidate) => candidate.id === voiceId);
  const engine = engines.data?.find((candidate) => candidate.id === voice?.engineId);
  return {
    unsupportedPace:
      usesPace(rule.trigger) &&
      engine !== undefined &&
      !engine.controls.some(({ name }) => name === 'pace'),
    unsupportedEmphasis:
      Boolean(rule.emphasis) &&
      voice !== undefined &&
      (voice.engineId !== 'kokoro' || !/^en(?:-|$)/i.test(voice.languageCode)),
  };
}

function PreviewClips({
  documentId,
  voiceId,
  pace,
  rule,
  onPreview,
}: Readonly<RulePreviewProps & { rule: NarrationRule }>) {
  const player = useClipPlayer();
  const { unsupportedPace, unsupportedEmphasis } = usePreviewSupport(voiceId, rule);
  const request = useRef<AbortController | null>(null);
  const [clips, setClips] = useState<Partial<Record<'ordinary' | 'rule', string>>>({});
  useEffect(() => () => request.current?.abort(), []);
  const preview = useMutation({
    mutationFn: (kind: 'ordinary' | 'rule') => {
      const controller = new AbortController();
      request.current = controller;
      return prepareNarrationRule(
        documentId,
        { rule, voiceId, pace, original: kind === 'ordinary' },
        controller.signal,
      );
    },
  });
  const hear = (kind: 'ordinary' | 'rule') => {
    preview.reset();
    const saved = clips[kind];
    if (saved) {
      if (saved !== player.playing) onPreview();
      player.toggle(saved);
      return;
    }
    if (player.playing) player.toggle(player.playing);
    onPreview();
    preview.mutate(kind, {
      onSuccess: ({ url }) => {
        setClips((current) => ({ ...current, [kind]: url }));
        player.toggle(url);
      },
    });
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {(['ordinary', 'rule'] as const).map((kind) => {
          const playing = player.playing !== null && player.playing === clips[kind];
          return (
            <Button
              key={kind}
              size="sm"
              loading={preview.isPending && preview.variables === kind}
              disabled={!voiceId || preview.isPending || (kind === 'rule' && unsupportedPace)}
              onClick={() => hear(kind)}
            >
              {playing ? 'Stop preview' : kind === 'ordinary' ? 'Preview ordinary' : 'Preview rule'}
            </Button>
          );
        })}
      </div>
      {!voiceId ? <p className="text-muted">Choose a reading voice to preview.</p> : null}
      {unsupportedPace ? (
        <p className="text-muted">
          Your current voice uses its ordinary pace. Choose a voice with pace control to hear this
          rule.
        </p>
      ) : null}
      {unsupportedEmphasis ? (
        <p className="text-muted">
          Choose an English Kokoro voice to preview emphasis. Your current voice can still use the
          rule’s pace if it supports pace control.
        </p>
      ) : null}
      {preview.error ? <Banner tone="error">{describeError(preview.error)}</Banner> : null}
      {player.failed ? <Banner tone="error">The preview could not play. Try again.</Banner> : null}
    </div>
  );
}

export function RulePreview(props: Readonly<RulePreviewProps & { rule: NarrationRule }>) {
  return (
    <PreviewClips
      key={JSON.stringify([
        props.rule.trigger,
        props.rule.value,
        props.rule.emphasis,
        props.voiceId,
        props.pace,
      ])}
      {...props}
    />
  );
}

function EmphasisField({
  trigger,
  value,
  disabled,
  onChange,
}: Readonly<{
  trigger: NarrationTrigger;
  value: NarrationRule['emphasis'];
  disabled: boolean;
  onChange: (emphasis: Emphasis | null) => void;
}>) {
  if (!usesPace(trigger)) return null;
  return (
    <Field
      label="Emphasis"
      hint="Makes the marked words louder when an English Kokoro voice can time them reliably."
    >
      {({ id, describedBy }) => (
        <Select
          id={id}
          aria-describedby={describedBy}
          value={value ?? ''}
          disabled={disabled}
          onChange={(event) => {
            const selected = event.currentTarget.value;
            onChange(EMPHASIS_LEVELS.find((level) => level === selected) ?? null);
          }}
        >
          <option value="">None</option>
          {EMPHASIS_LEVELS.map((level) => (
            <option key={level} value={level}>
              {EMPHASIS_NAMES[level]}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

interface EditorProps {
  initial: NarrationRule;
  creating: boolean;
  available: readonly NarrationTrigger[];
  preview: RulePreviewProps;
  error: unknown;
  busy: boolean;
  onCancel: () => void;
  onSave: (rule: NarrationRule) => void;
  onCloseAutoFocus: (event: Event) => void;
}

export function NarrationRuleEditor({
  initial,
  creating,
  available,
  preview,
  error,
  busy,
  onCancel,
  onSave,
  onCloseAutoFocus,
}: Readonly<EditorProps>) {
  const [trigger, setTrigger] = useState(initial.trigger);
  const [input, setInput] = useState(() => displayValue(initial));
  const [emphasis, setEmphasis] = useState(initial.emphasis);
  const pace = usesPace(trigger);
  const amount = Number(input);
  const scaled = amount * (pace ? 20 : 1000);
  const valid =
    input !== '' &&
    amount >= (pace ? 0.5 : 0) &&
    amount <= (pace ? 2 : 10) &&
    Math.abs(scaled - Math.round(scaled)) < 0.000001;
  const rule: NarrationRule = {
    trigger,
    enabled: initial.enabled,
    value: Math.round(scaled) / (pace ? 20 : 1),
    ...(pace && emphasis !== undefined ? { emphasis } : {}),
  };
  const canSave = valid && available.includes(trigger);

  return (
    <Dialog
      open
      size="sm"
      title={creating ? 'Add narration rule' : 'Edit narration rule'}
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
      onCloseAutoFocus={onCloseAutoFocus}
      footer={
        <>
          <Button disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} disabled={!canSave} onClick={() => onSave(rule)}>
            Save rule
          </Button>
        </>
      }
    >
      <div className="grid gap-4 text-sm">
        {error ? <Banner tone="error">{describeError(error)}</Banner> : null}
        <Field
          label="Trigger"
          hint="Each trigger can have one rule, including disabled rules."
          error={available.includes(trigger) ? undefined : 'This trigger already has a rule.'}
        >
          {({ id, describedBy, invalid }) => (
            <Select
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={trigger}
              disabled={busy}
              onChange={(event) => {
                const next = event.target.value as NarrationTrigger;
                if (usesPace(next) !== pace) setInput(usesPace(next) ? '0.85' : '0.4');
                setTrigger(next);
              }}
            >
              {TRIGGERS.map((option) => (
                <option key={option} value={option} disabled={!available.includes(option)}>
                  {TRIGGER_NAMES[option]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label={pace ? 'Speaking pace (×)' : 'Extra pause (seconds)'}
          hint={
            pace
              ? 'Changes the pace of the sentence on voices that support pace.'
              : 'Adds silence after the boundary. Enter 0 for no extra pause.'
          }
          error={
            valid
              ? undefined
              : pace
                ? 'Enter a pace from 0.5 to 2 in steps of 0.05.'
                : 'Enter a duration from 0 to 10 seconds with up to three decimal places.'
          }
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              type="number"
              inputMode="decimal"
              min={pace ? 0.5 : 0}
              max={pace ? 2 : 10}
              step={pace ? 0.05 : 0.001}
              value={input}
              disabled={busy}
              onChange={(event) => setInput(event.target.value)}
            />
          )}
        </Field>
        <EmphasisField trigger={trigger} value={emphasis} disabled={busy} onChange={setEmphasis} />
        {valid && !busy ? <RulePreview {...preview} rule={rule} /> : null}
      </div>
    </Dialog>
  );
}

// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Edit and audition one automatic narration rule.
 * Scope: Trigger choices, bounded pace and pause controls, and comparison with ordinary narration.
 * Does NOT belong: Saving the book's rules or applying them to narration.
 */
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { prepareNarrationRule } from '@/api/narrationRuleQueries';
import { useEngines, useVoices } from '@/api/queries';
import type { NarrationRule } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Banner } from '@/components/ui/Feedback';
import { FailureBanner } from '@/components/ui/RecoverableError';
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

function useUnsupportedPace(voiceId: string, trigger: NarrationTrigger) {
  const voices = useVoices();
  const engines = useEngines();
  const engineId = voices.data?.find((voice) => voice.id === voiceId)?.engineId;
  const engine = engines.data?.find((candidate) => candidate.id === engineId);
  return (
    usesPace(trigger) &&
    engine !== undefined &&
    !engine.controls.some(({ name }) => name === 'pace')
  );
}

function PreviewClips({
  documentId,
  voiceId,
  pace,
  rule,
  onPreview,
}: Readonly<RulePreviewProps & { rule: NarrationRule }>) {
  const player = useClipPlayer();
  const unsupportedPace = useUnsupportedPace(voiceId, rule.trigger);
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
              {playing ? 'Stop preview' : previewLabel(kind)}
            </Button>
          );
        })}
      </div>
      {voiceId ? null : <p className="text-muted">Choose a reading voice to preview.</p>}
      {unsupportedPace ? (
        <p className="text-muted">
          Your current voice uses its ordinary pace. Choose a voice with pace control to hear this
          rule.
        </p>
      ) : null}
      {preview.error ? <FailureBanner error={preview.error} /> : null}
      {player.failed ? <Banner tone="error">The preview could not play. Try again.</Banner> : null}
    </div>
  );
}

function previewLabel(kind: string) {
  return kind === 'ordinary' ? 'Preview ordinary' : 'Preview rule';
}

export function RulePreview(props: Readonly<RulePreviewProps & { rule: NarrationRule }>) {
  return (
    <PreviewClips
      key={JSON.stringify([props.rule.trigger, props.rule.value, props.voiceId, props.pace])}
      {...props}
    />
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

function validAmount(input: string, amount: number, scaled: number, pace: boolean) {
  return (
    input !== '' &&
    amount >= (pace ? 0.5 : 0) &&
    amount <= (pace ? 2 : 10) &&
    Math.abs(scaled - Math.round(scaled)) < 0.000001
  );
}
function amountError(pace: boolean) {
  return pace
    ? 'Enter a pace from 0.5 to 2 in steps of 0.05.'
    : 'Enter a duration from 0 to 10 seconds with up to three decimal places.';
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
  const pace = usesPace(trigger);
  const amount = Number(input);
  const scaled = amount * (pace ? 20 : 1000);
  const valid = validAmount(input, amount, scaled, pace);
  const rule: NarrationRule = {
    trigger,
    enabled: initial.enabled,
    value: Math.round(scaled) / (pace ? 20 : 1),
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
        {error ? <FailureBanner error={error} /> : null}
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
          error={valid ? undefined : amountError(pace)}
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
        {valid && !busy ? <RulePreview {...preview} rule={rule} /> : null}
      </div>
    </Dialog>
  );
}

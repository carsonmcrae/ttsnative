// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Manage the automatic narration rules for one book.
 * Scope: List and status, individual saves and removals, and restoring the empty defaults.
 * Does NOT belong: Audio synthesis or the reader's visual indentation preference.
 */
import { useId, useRef, useState } from 'react';
import { describeError } from '@/api/client';
import { useNarrationRules, useSaveNarrationRules } from '@/api/narrationRuleQueries';
import type { NarrationRule } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import {
  EMPHASIS_NAMES,
  NarrationRuleEditor,
  RulePreview,
  TRIGGERS,
  TRIGGER_NAMES,
  usesPace,
  type RulePreviewProps,
} from './NarrationRuleEditor';

type RuleDialog =
  | { kind: 'edit'; rule: NarrationRule; creating: boolean }
  | { kind: 'preview'; rule: NarrationRule }
  | { kind: 'reset' };

interface RuleRowProps {
  rule: NarrationRule;
  busy: boolean;
  onPreview: (button: HTMLButtonElement) => void;
  onEdit: (button: HTMLButtonElement) => void;
  onToggle: () => void;
  onDelete: () => void;
}

function RuleRow({ rule, busy, onPreview, onEdit, onToggle, onDelete }: Readonly<RuleRowProps>) {
  const name = TRIGGER_NAMES[rule.trigger];
  const enabled = rule.enabled;
  const toggle = enabled ? 'Disable' : 'Enable';
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
      <div>
        <p className="font-medium">{name}</p>
        <p className="text-muted">
          {usesPace(rule.trigger) ? `${rule.value}× pace` : `${rule.value / 1000} s extra pause`}
          {rule.emphasis ? ` · ${EMPHASIS_NAMES[rule.emphasis]} emphasis` : null}
          {' · '}
          {enabled ? 'Active' : 'Disabled'}
        </p>
      </div>
      <div className="flex flex-wrap gap-1">
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Preview ${name} rule`}
          onClick={(event) => onPreview(event.currentTarget)}
          disabled={busy}
        >
          Preview
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Edit ${name} rule`}
          onClick={(event) => onEdit(event.currentTarget)}
          disabled={busy}
        >
          Edit
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={`${toggle} ${name} rule`}
          onClick={onToggle}
          disabled={busy}
        >
          {toggle}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Delete ${name} rule`}
          onClick={onDelete}
          disabled={busy}
        >
          Delete
        </Button>
      </div>
    </li>
  );
}

export function NarrationRules({
  onChanged,
  ...preview
}: Readonly<RulePreviewProps & { onChanged: () => void }>) {
  const { documentId } = preview;
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [dialog, setDialog] = useState<RuleDialog | null>(null);
  const [dialogRevision, setDialogRevision] = useState<string>();
  const query = useNarrationRules(documentId);
  const save = useSaveNarrationRules(documentId, onChanged, (latestRevision) =>
    setDialogRevision((revision) => (revision === undefined ? undefined : latestRevision)),
  );
  const rules = query.data ? query.data.rules : [];
  const unused = TRIGGERS.filter((trigger) => rules.every((rule) => rule.trigger !== trigger));
  const newTrigger = unused[0];
  const show = (next: RuleDialog, button: HTMLButtonElement) => {
    opener.current = button;
    save.reset();
    setDialogRevision(query.data?.revision);
    setDialog(next);
  };
  const close = () => {
    save.reset();
    setDialogRevision(undefined);
    setDialog(null);
  };
  const closeFocus = (event: Event) => {
    event.preventDefault();
    const target = opener.current;
    if (target?.isConnected && !target.disabled) target.focus();
    else heading.current?.focus();
  };
  const update = (updates: NarrationRule[], onSuccess?: () => void) => {
    if (query.data && !save.isPending) {
      save.mutate(
        { rules: updates, expectedRevision: dialogRevision ?? query.data.revision },
        { onSuccess: () => onSuccess?.() },
      );
    }
  };
  const without = (rule: NarrationRule) => rules.filter((entry) => entry.trigger !== rule.trigger);

  return (
    <section aria-labelledby={headingId} className="my-4 space-y-3 border-t border-line pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} ref={heading} tabIndex={-1} className="font-semibold">
          Narration rules
        </h2>
        {query.data ? (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={save.isPending || !newTrigger}
              onClick={(event) => {
                if (newTrigger) {
                  show(
                    {
                      kind: 'edit',
                      rule: {
                        trigger: newTrigger,
                        value: usesPace(newTrigger) ? 0.85 : 400,
                        enabled: true,
                      },
                      creating: true,
                    },
                    event.currentTarget,
                  );
                }
              }}
            >
              Add rule
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={save.isPending || rules.length === 0}
              onClick={(event) => show({ kind: 'reset' }, event.currentTarget)}
            >
              Reset to defaults
            </Button>
          </div>
        ) : null}
      </div>
      <p className="text-muted">These rules apply to playback and exports of this book.</p>
      <details className="text-muted">
        <summary className="w-fit cursor-pointer font-medium">How rules combine</summary>
        <p className="mt-2">
          An explicit sentence delivery style takes priority over automatic pace and emphasis. When
          both pace rules apply to a sentence, bold wins. When both emphasis rules apply to the same
          words, bold wins on those words. An explicit sentence pause takes priority over an
          automatic pause. Paragraph rules apply after paragraphs, and heading rules apply after
          headings.
        </p>
      </details>
      {query.isPending ? <StatusRegion>Loading narration rules…</StatusRegion> : null}
      {query.isError ? (
        <Banner
          tone="error"
          action={
            <Button size="sm" onClick={() => void query.refetch()}>
              Retry
            </Button>
          }
        >
          {describeError(query.error)}
        </Banner>
      ) : null}
      {save.error && !dialog ? <Banner tone="error">{describeError(save.error)}</Banner> : null}
      {query.data && rules.length === 0 ? (
        <p className="text-muted">Ordinary narration is on. This book has no rules yet.</p>
      ) : null}
      {rules.length > 0 ? (
        <ul aria-label="Book rules" className="divide-y divide-line">
          {rules.map((rule) => (
            <RuleRow
              key={rule.trigger}
              rule={rule}
              busy={save.isPending}
              onPreview={(button) => show({ kind: 'preview', rule }, button)}
              onEdit={(button) => show({ kind: 'edit', rule, creating: false }, button)}
              onToggle={() => update([...without(rule), { ...rule, enabled: !rule.enabled }])}
              onDelete={() => update(without(rule), () => heading.current?.focus())}
            />
          ))}
        </ul>
      ) : null}
      {dialog?.kind === 'edit' ? (
        <NarrationRuleEditor
          initial={dialog.rule}
          creating={dialog.creating}
          available={dialog.creating ? unused : [...unused, dialog.rule.trigger]}
          preview={preview}
          error={save.error}
          busy={save.isPending}
          onCancel={close}
          onSave={(rule) =>
            update([...(dialog.creating ? rules : without(dialog.rule)), rule], close)
          }
          onCloseAutoFocus={closeFocus}
        />
      ) : null}
      {dialog?.kind === 'preview' ? (
        <Dialog
          open
          size="sm"
          title={`Preview ${TRIGGER_NAMES[dialog.rule.trigger]} rule`}
          description="Compare the same sample with ordinary narration and with this rule applied."
          onOpenChange={(open) => {
            if (!open) close();
          }}
          onCloseAutoFocus={closeFocus}
        >
          <RulePreview {...preview} rule={dialog.rule} />
        </Dialog>
      ) : null}
      {dialog?.kind === 'reset' ? (
        <ConfirmDialog
          open
          title="Reset narration rules?"
          description={
            <>
              Reset removes all configured rules for this book and restores ordinary narration.
              {save.error ? <Banner tone="error">{describeError(save.error)}</Banner> : null}
            </>
          }
          confirmLabel="Reset rules"
          onOpenChange={(open) => {
            if (!open && !save.isPending) close();
          }}
          onConfirm={() => update([], close)}
          onCloseAutoFocus={closeFocus}
          busy={save.isPending}
        />
      ) : null}
    </section>
  );
}

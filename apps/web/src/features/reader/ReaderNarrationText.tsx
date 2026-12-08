// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Read, exclude, and restore the speech-only selections in the viewed section.
 * Scope: Integrates the text, the selection tools, and the keyboard-accessible restoration list.
 * Does NOT belong: Document editing, audio synthesis, or applying the annotations.
 */
import { useMemo, useRef, useState, type ComponentProps, type RefObject } from 'react';
import { useIgnoredText, useSaveIgnoredText } from '@/api/ignoredTextQueries';
import { useSection } from '@/api/queries';
import type { DocumentStyles, IgnoredRange, IgnoreSelection } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { StatusRegion } from '@/components/ui/Feedback';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { SectionBody } from './ReaderParts';
import { selectedSentenceRanges } from './readerSelection';
import { SelectionStyler } from './SentenceStyling';

type SelectionControls = Pick<
  ComponentProps<typeof SelectionStyler>,
  'styles' | 'voiceId' | 'onChanged' | 'onCorrectSpeaker' | 'renderSelectionActions'
>;

interface Props extends ComponentProps<typeof SectionBody> {
  textRoot: RefObject<HTMLDivElement | null>;
  controls: SelectionControls;
  onNarrationChanged: (styles: DocumentStyles | undefined, indexes: readonly number[]) => void;
}

function groupBySentence(ranges: readonly IgnoredRange[]) {
  const byIndex = new Map<number, IgnoredRange[]>();
  for (const range of ranges) {
    const sentence = byIndex.get(range.index) ?? [];
    sentence.push(range);
    byIndex.set(range.index, sentence);
  }
  return byIndex;
}

function overlaps(a: IgnoredRange, b: IgnoredRange) {
  return a.start < b.end && b.start < a.end;
}

/** A newly made selection must survive the completion of an earlier save. */
function canRefocusSentence(root: HTMLElement, original: readonly IgnoreSelection[]) {
  const native = document.getSelection();
  if (native?.isCollapsed !== false) return true;
  const current = selectedSentenceRanges(root);
  return (
    current.length > 0 &&
    current.length === original.length &&
    current.every((range, index) => {
      const previous = original[index]!;
      return (
        range.index === previous.index &&
        range.start === previous.start &&
        range.end === previous.end &&
        range.expectedText === previous.expectedText
      );
    })
  );
}

function SelectionActions({
  ranges,
  ignored,
  styles,
  busy,
  onSave,
}: Readonly<{
  ranges: readonly IgnoreSelection[];
  ignored: ReadonlyMap<number, readonly IgnoredRange[]>;
  styles: SelectionControls['styles'];
  busy: boolean;
  onSave: (ranges: IgnoreSelection[], ignored: boolean) => void;
}>) {
  const toIgnore = ranges.filter(
    (range) =>
      !styles.get(range.index)?.skip &&
      !ignored.get(range.index)?.some((part) => part.start <= range.start && part.end >= range.end),
  );
  const toRestore = ranges.filter(
    (range) =>
      ignored.get(range.index)?.some((part) => overlaps(part, range)) ||
      (styles.get(range.index)?.skip === 'manual' &&
        range.start === 0 &&
        range.end === range.expectedText.length),
  );
  if (ranges.length > 256) {
    return <p className="rounded bg-surface px-2 text-sm">Select up to 256 sentences at a time.</p>;
  }
  return (
    <>
      {toIgnore.length > 0 ? (
        <Button
          size="sm"
          disabled={busy}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onSave(toIgnore, true)}
        >
          Ignore in narration
        </Button>
      ) : null}
      {toRestore.length > 0 ? (
        <Button
          size="sm"
          disabled={busy}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onSave(toRestore, false)}
        >
          Read aloud again
        </Button>
      ) : null}
    </>
  );
}

function RestoreTextList({
  documentId,
  sectionIndex,
  ranges,
  busy,
  onRestore,
}: Readonly<{
  documentId: string;
  sectionIndex: number;
  ranges: readonly IgnoredRange[];
  busy: boolean;
  onRestore: (range: IgnoreSelection) => void;
}>) {
  const section = useSection(documentId, sectionIndex);
  const texts = useMemo(
    () => new Map(section.data?.segments.map(({ index, text }) => [index, text])),
    [section.data],
  );
  const groups = useMemo(() => [...groupBySentence(ranges)], [ranges]);
  return (
    <details className="my-3 rounded-md border border-line px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">Ignored text ({ranges.length})</summary>
      <ul className="mt-2 divide-y divide-line">
        {groups.map(([index, passages]) => {
          const expectedText = texts.get(index);
          if (expectedText === undefined) return null;
          return passages.map((range, position) => {
            const selected = expectedText.slice(range.start, range.end);
            const location = `sentence ${index + 1}`;
            const passage =
              passages.length > 1 ? `, passage ${position + 1} of ${passages.length}` : '';
            return (
              <li
                key={`${index}-${range.start}`}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <div className="min-w-0 wrap-anywhere">
                  <p>“{selected}”</p>
                  <p className="text-xs text-muted first-letter:uppercase">
                    {location}
                    {passage}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Read aloud again for “${selected}” in ${location}${passage}`}
                  disabled={busy}
                  onClick={() => onRestore({ ...range, expectedText })}
                >
                  Read aloud again
                </Button>
              </li>
            );
          });
        })}
      </ul>
    </details>
  );
}

export function ReaderNarrationText({
  textRoot,
  controls,
  onNarrationChanged,
  ...body
}: Readonly<Props>) {
  const { documentId, sectionIndex } = body;
  const query = useIgnoredText(documentId, sectionIndex);
  const save = useSaveIgnoredText(documentId, onNarrationChanged);
  const submitting = useRef(false);
  const [notice, setNotice] = useState('');
  const ranges = query.data?.ranges;
  const ignored = useMemo(() => (ranges ? groupBySentence(ranges) : undefined), [ranges]);
  const apply = (selected: IgnoreSelection[], omit: boolean) => {
    if (!query.data || submitting.current) return;
    const original = textRoot.current ? selectedSentenceRanges(textRoot.current) : [];
    submitting.current = true;
    setNotice('');
    save.mutate(
      { ranges: selected, ignored: omit, expectedRevision: query.data.revision, sectionIndex },
      {
        onSettled: () => {
          submitting.current = false;
        },
        onSuccess: () => {
          const first = selected[0];
          const reader = textRoot.current;
          const sentence = reader?.querySelector<HTMLElement>(
            `.reader-seg[data-index="${first?.index}"]`,
          );
          if (sentence && reader && canRefocusSentence(reader, original)) {
            document.getSelection()?.removeAllRanges();
            sentence.focus({ preventScroll: true });
          }
          setNotice(omit ? 'Selection ignored in narration.' : 'Selection restored to narration.');
        },
      },
    );
  };
  return (
    <>
      {query.isError ? (
        <FailureBanner
          error={query.error}
          title="Ignored text could not be loaded"
          action={
            <Button size="sm" onClick={() => void query.refetch()}>
              Retry
            </Button>
          }
        />
      ) : null}
      {save.isError ? <FailureBanner error={save.error} /> : null}
      <StatusRegion className="sr-only">
        {save.isPending ? 'Saving narration selection…' : notice}
      </StatusRegion>
      <div ref={textRoot}>
        <SectionBody {...body} ignored={ignored} />
      </div>
      <SelectionStyler
        {...controls}
        documentId={documentId}
        root={textRoot}
        renderNarrationActions={
          ignored
            ? (selection) => (
                <SelectionActions
                  ranges={selection}
                  ignored={ignored}
                  styles={controls.styles}
                  busy={save.isPending}
                  onSave={apply}
                />
              )
            : undefined
        }
      />
      {ranges?.length ? (
        <RestoreTextList
          documentId={documentId}
          sectionIndex={sectionIndex}
          ranges={ranges}
          busy={save.isPending}
          onRestore={(range) => apply([range], false)}
        />
      ) : null}
    </>
  );
}

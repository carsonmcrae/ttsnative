// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Render one section's text for reading along, with the spoken sentence highlighted.
 * Scope: Groups segments into headings and paragraphs in the reader's chosen size, spacing and
 *   typeface, highlights the active segment (sentence-level timing is exact because each segment is
 *   its own audio clip), marks bookmarked sentences, sentences with their own voice or effect and
 *   sentences that carry a sound effect (each with an accessible description) and shows skipped
 *   ones muted and labelled "skipped" (in their accessible name too), starts
 *   playback from any clicked or keyboard-activated sentence (the text is a single tab stop; arrow
 *   keys move between sentences, Enter or Space plays), and keeps the active sentence in view
 *   without fighting a user who scrolls away.
 * Does NOT belong: Section navigation or player controls.
 */
import type { KeyboardEvent, ReactNode } from 'react';
import { memo, useCallback, useEffect, useId, useMemo, useRef } from 'react';
import { MessageSquare } from 'lucide-react';
import type { IgnoredRange, SegmentOut } from '@/api/types';
import {
  readingTextStyle,
  useReadingText,
  type HighlightMode,
  type ReadingText,
} from '@/lib/readingText';
import type { ReadingWord } from '@/lib/wordTiming';
import { extendSentenceSelection } from './readerSelection';
import { SentenceWords } from './SentenceWords';

interface Block {
  key: number;
  kind: 'heading' | 'paragraph';
  segments: SegmentOut[];
}

export function toBlocks(segments: readonly SegmentOut[]): Block[] {
  const blocks: Block[] = [];
  for (const segment of segments) {
    const last = blocks.at(-1);
    if (last?.key === segment.paragraphIndex) last.segments.push(segment);
    else blocks.push({ key: segment.paragraphIndex, kind: segment.kind, segments: [segment] });
  }
  return blocks;
}

/** What follows a sentence that isn't the last in its block: a line break where the text had one. */
const separator = (segment: SegmentOut): ReactNode => (segment.boundary === 'line' ? <br /> : ' ');

/** Arrow keys move focus between sentences (reading order); Enter and Space play from one. */
const MOVES: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

interface SentenceProps {
  segment: SegmentOut;
  active: boolean;
  highlight: boolean;
  word?: ReadingWord | undefined;
  ignored: readonly IgnoredRange[] | undefined;
  bookmarked: boolean;
  /** "Sound effect: …" when a sound effect is placed on this sentence. */
  effect: string | undefined;
  /** The ids of the hidden texts describing it: "Bookmarked", its voice or effect, and its sound effect. */
  describedBy: string | undefined;
  /** How the sentence is styled ("Read by Sam · Telephone call"), when it is. */
  styled: string | undefined;
  /** Left out when reading aloud. */
  skipped: boolean;
  tabStop: boolean;
  onSelect: (index: number) => void;
  onMove: (index: number, step: number) => void;
}

function Sentence({
  segment,
  active,
  highlight,
  word,
  ignored,
  bookmarked,
  effect,
  describedBy,
  styled,
  skipped,
  tabStop,
  onSelect,
  onMove,
}: Readonly<SentenceProps>) {
  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.shiftKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      extendSentenceSelection(
        event.currentTarget,
        event.key === 'ArrowRight',
        event.ctrlKey || event.altKey,
      );
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(segment.index);
      return;
    }
    const step = MOVES[event.key];
    if (step === undefined) return;
    event.preventDefault();
    onMove(segment.index, step);
  };
  return (
    // A <button> always renders as an inline-block box, so a long sentence would no longer wrap
    // with the rest of its paragraph. A span with the button role and keyboard support keeps the
    // text flowing.
    <span // NOSONAR(typescript:S6819): inline sentence control, see the comment above
      role="button"
      tabIndex={tabStop ? 0 : -1}
      className={skipped ? 'reader-seg text-muted' : 'reader-seg'}
      data-index={segment.index}
      data-active={active && highlight}
      data-bookmarked={bookmarked}
      data-effect={effect !== undefined}
      data-styled={styled !== undefined}
      data-skipped={skipped}
      title={skipped ? [styled, 'Skipped when reading aloud'].filter(Boolean).join(' · ') : styled}
      aria-describedby={describedBy}
      aria-current={active ? 'true' : undefined}
      // Dragging across text to select it (to give it a voice or effect) mustn't start playback.
      onClick={() => {
        if (document.getSelection()?.isCollapsed !== false) onSelect(segment.index);
      }}
      onKeyDown={onKeyDown}
    >
      <SentenceWords text={segment.text} word={word} ignored={ignored} />
      {skipped ? (
        // Not colour alone: a visible label, also part of the sentence's accessible name.
        <>
          {' '}
          <span
            data-skipped-label
            className="inline-block rounded-[3px] border border-line px-1 align-[0.12em] font-sans text-[0.62em] leading-snug font-medium tracking-wide uppercase select-none"
          >
            skipped
          </span>
        </>
      ) : null}
    </span>
  );
}

function CommentIndicator({
  notes,
  onOpen,
}: Readonly<{ notes: readonly string[] | undefined; onOpen: DocumentTextProps['onOpenComment'] }>) {
  if (!notes?.length || !onOpen) return null;
  return (
    <button
      type="button"
      aria-label={
        notes.length === 1 ? 'View passage comment' : 'View ' + notes.length + ' passage comments'
      }
      className="ml-1 inline-flex min-h-6 min-w-6 items-center justify-center rounded align-middle text-accent-text hover:bg-accent-soft"
      onClick={() => onOpen(notes[0]!)}
    >
      <MessageSquare size={14} aria-hidden="true" />
    </button>
  );
}

export interface DocumentTextProps {
  segments: readonly SegmentOut[];
  activeIndex: number | null;
  word?: ReadingWord | undefined;
  bookmarked: ReadonlySet<number>;
  /** Descriptions of the sentences with their own voice or effect, by segment index. */
  styled?: ReadonlyMap<number, string>;
  /** Sentences left out when reading aloud. */
  skipped?: ReadonlySet<number>;
  ignored?: ReadonlyMap<number, readonly IgnoredRange[]> | undefined;
  /** Descriptions of the sentences that carry a sound effect, by segment index. */
  effects?: ReadonlyMap<number, string> | undefined;
  commentIndicators?: ReadonlyMap<number, readonly string[]> | undefined;
  onOpenComment?: ((commentId: string) => void) | undefined;
  autoScroll: boolean;
  indentParagraphs?: boolean;
  readingText?: ReadingText;
  requestedSentence?: number | null;
  navigationTarget?: { index: number } | null;
  onSelect: (index: number) => void;
}

interface SentenceGroupData {
  segments: readonly SegmentOut[];
  followed: boolean;
}

// Dense paragraphs use fragments of bounded size. They still render as one paragraph in the DOM.
const SENTENCES_PER_GROUP = 32;

function groupBlocks(segments: readonly SegmentOut[]) {
  const groupByIndex = new Map<number, SentenceGroupData>();
  const blocks = toBlocks(segments).map(({ key, kind, segments: sentences }) => {
    const groups: SentenceGroupData[] = [];
    for (let first = 0; first < sentences.length; first += SENTENCES_PER_GROUP) {
      const end = first + SENTENCES_PER_GROUP;
      const group = { segments: sentences.slice(first, end), followed: end < sentences.length };
      groups.push(group);
      for (const segment of group.segments) groupByIndex.set(segment.index, group);
    }
    return { key, kind, groups, indentation: sentences[0]?.indentation };
  });
  return { blocks, groupByIndex };
}

interface SentencePresentation {
  bookmarked: DocumentTextProps['bookmarked'];
  styled: DocumentTextProps['styled'];
  skipped: DocumentTextProps['skipped'];
  ignored: DocumentTextProps['ignored'];
  effects: DocumentTextProps['effects'];
  commentIndicators: DocumentTextProps['commentIndicators'];
  onOpenComment: DocumentTextProps['onOpenComment'];
  highlight: HighlightMode;
  bookmarkLabel: string;
  styleLabel: string;
  effectLabel: string;
  ignoredLabel: string;
  selectionHint: string;
}

interface SentenceGroupProps {
  group: SentenceGroupData;
  presentation: SentencePresentation;
  activeIndex: number | null;
  tabStop: number | null;
  word: ReadingWord | undefined;
  onSelect: SentenceProps['onSelect'];
  onMove: SentenceProps['onMove'];
}

const SentenceGroup = memo(function SentenceGroup({
  group,
  presentation,
  activeIndex,
  tabStop,
  word,
  onSelect,
  onMove,
}: Readonly<SentenceGroupProps>) {
  const {
    bookmarked,
    styled,
    skipped,
    ignored,
    effects,
    commentIndicators,
    onOpenComment,
    highlight,
    bookmarkLabel,
    styleLabel,
    effectLabel,
    ignoredLabel,
    selectionHint,
  } = presentation;
  const tabStopHint = ignored ? selectionHint : '';
  return (
    <>
      {group.segments.map((segment, position) => {
        const style = styled?.get(segment.index);
        const effect = effects?.get(segment.index);
        const notes = commentIndicators?.get(segment.index);
        const omitted = ignored?.get(segment.index);
        const described = [
          bookmarked.has(segment.index) ? bookmarkLabel : '',
          style ? `${styleLabel}-${segment.index}` : '',
          effect ? `${effectLabel}-${segment.index}` : '',
          omitted?.length ? ignoredLabel : '',
          segment.index === tabStop ? tabStopHint : '',
        ].filter(Boolean);
        return (
          <span key={segment.index}>
            {style ? (
              <span id={`${styleLabel}-${segment.index}`} hidden>
                {style}
              </span>
            ) : null}
            {effect ? (
              <span id={`${effectLabel}-${segment.index}`} hidden>
                {effect}
              </span>
            ) : null}
            <Sentence
              segment={segment}
              active={segment.index === activeIndex}
              ignored={omitted}
              highlight={highlight !== 'off'}
              word={segment.index === activeIndex && highlight === 'words' ? word : undefined}
              bookmarked={bookmarked.has(segment.index)}
              effect={effect}
              describedBy={described.length ? described.join(' ') : undefined}
              styled={style}
              skipped={skipped?.has(segment.index) ?? false}
              tabStop={segment.index === tabStop}
              onSelect={onSelect}
              onMove={onMove}
            />
            <CommentIndicator notes={notes} onOpen={onOpenComment} />
            {group.followed || position < group.segments.length - 1 ? separator(segment) : null}
          </span>
        );
      })}
    </>
  );
});

export function DocumentText({
  segments,
  activeIndex,
  word,
  bookmarked,
  styled,
  skipped,
  ignored,
  effects,
  commentIndicators,
  onOpenComment,
  autoScroll,
  indentParagraphs = false,
  readingText: textOverride,
  requestedSentence,
  navigationTarget,
  onSelect,
}: Readonly<DocumentTextProps>) {
  const { blocks, groupByIndex } = useMemo(() => groupBlocks(segments), [segments]);
  const [deviceText] = useReadingText();
  const readingText = textOverride ?? deviceText;
  const bookmarkLabel = useId();
  const styleLabel = useId();
  const effectLabel = useId();
  const ignoredLabel = useId();
  const selectionHint = useId();
  const highlight = readingText.highlight;
  const presentation = useMemo(
    () => ({
      bookmarked,
      styled,
      skipped,
      ignored,
      effects,
      commentIndicators,
      onOpenComment,
      highlight,
      bookmarkLabel,
      styleLabel,
      effectLabel,
      ignoredLabel,
      selectionHint,
    }),
    [
      bookmarked,
      styled,
      skipped,
      ignored,
      effects,
      commentIndicators,
      onOpenComment,
      highlight,
      bookmarkLabel,
      styleLabel,
      effectLabel,
      ignoredLabel,
      selectionHint,
    ],
  );
  const container = useRef<HTMLDivElement>(null);
  const lastUserScroll = useRef(0);

  useEffect(() => {
    const scroller = container.current?.closest('main');
    if (!scroller) return undefined;
    const mark = () => {
      lastUserScroll.current = Date.now();
    };
    scroller.addEventListener('wheel', mark, { passive: true });
    scroller.addEventListener('touchmove', mark, { passive: true });
    return () => {
      scroller.removeEventListener('wheel', mark);
      scroller.removeEventListener('touchmove', mark);
    };
  }, []);

  useEffect(() => {
    if (!autoScroll || activeIndex === null || Date.now() - lastUserScroll.current < 4000) return;
    const element = container.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const margin = window.innerHeight * 0.2;
    if (rect.top < margin || rect.bottom > window.innerHeight - margin * 1.6) {
      const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      element.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    }
  }, [activeIndex, autoScroll]);

  useEffect(() => {
    if (requestedSentence === undefined || requestedSentence === null) return;
    const target = container.current?.querySelector<HTMLElement>(
      '[data-index="' + requestedSentence + '"]',
    );
    target?.scrollIntoView?.({ block: 'center' });
  }, [requestedSentence, segments]);

  useEffect(() => {
    if (!navigationTarget) return undefined;
    const target = container.current?.querySelector<HTMLElement>(
      '[data-index="' + navigationTarget.index + '"]',
    );
    if (!target) return undefined;
    target.dataset.destination = 'true';
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'center' });
    const clear = () => {
      delete target.dataset.destination;
    };
    const timer = setTimeout(clear, 2400);
    return () => {
      clearTimeout(timer);
      clear();
    };
  }, [navigationTarget]);

  // The text is one tab stop: the sentence being spoken, or the first one in this section.
  const activeGroup = activeIndex === null ? undefined : groupByIndex.get(activeIndex);
  const tabStop = activeGroup ? activeIndex : (segments[0]?.index ?? null);
  const tabGroup = tabStop === null ? undefined : groupByIndex.get(tabStop);
  const focusNeighbour = useCallback(
    (index: number, step: number) => {
      const target = segments[segments.findIndex((segment) => segment.index === index) + step];
      if (!target) return;
      container.current?.querySelector<HTMLElement>(`[data-index="${target.index}"]`)?.focus();
    },
    [segments],
  );

  return (
    <div
      ref={container}
      className="reader-text document-prose mx-auto"
      style={readingTextStyle(readingText)}
      data-typeface={readingText.typeface}
      data-heading-style={readingText.headings}
    >
      <span id={bookmarkLabel} hidden>
        Bookmarked
      </span>
      <span id={ignoredLabel} hidden>
        Contains text ignored in narration.
      </span>
      {ignored ? (
        <span id={selectionHint} hidden>
          Use Shift and a left or right arrow key to select text, then Tab to the selection
          controls.
        </span>
      ) : null}
      {blocks.map((block) => {
        const indented =
          block.indentation == null ? indentParagraphs : block.indentation === 'indent';
        const content = block.groups.map((group) => (
          <SentenceGroup
            key={group.segments[0]!.index}
            group={group}
            presentation={presentation}
            activeIndex={group === activeGroup ? activeIndex : null}
            tabStop={group === tabGroup ? tabStop : null}
            word={group === activeGroup ? word : undefined}
            onSelect={onSelect}
            onMove={focusNeighbour}
          />
        ));
        return block.kind === 'heading' ? (
          <h2 key={block.key} className="reader-heading">
            {content}
          </h2>
        ) : (
          <p
            key={block.key}
            // A source return ends a sentence wrapper with <br>. Keep its pause and paragraph ID.
            className={indented ? 'indent-[1.5em] [&>span:has(>br)+span]:ps-[1.5em]' : undefined}
          >
            {content}
          </p>
        );
      })}
    </div>
  );
}

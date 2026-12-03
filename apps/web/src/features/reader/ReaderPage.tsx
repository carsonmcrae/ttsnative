// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The reading view for one document.
 * Scope: Loads the document into the player at the saved position (without auto-playing), follows
 *   the spoken section while playing, offers the contents and bookmarks panel (sidebar on desktop,
 *   dialog on phones), search, the "adjust this section" correction, the document's voices and
 *   effects (per sentence from a text selection, and a dialogue voice) and the Sounds panel, jumps
 *   to any sentence from them, hands the player the sentences to skip, marks the sentences that
 *   carry a sound effect, and composes the header, warnings (the cleanup's notice as its review
 *   note), section text and section pager.
 * Does NOT belong: Player controls (PlayerBar) or text rendering details (DocumentText).
 */
import { ListTree, PenLine } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ApiError, describeError } from '@/api/client';
import { useDocument, usePreferences, useVoices } from '@/api/queries';
import { useBookmarks } from '@/api/readingQueries';
import { useDocumentStyles } from '@/api/stylingQueries';
import type { DocumentDetail, SectionOut } from '@/api/types';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, Skeleton, StatusRegion } from '@/components/ui/Feedback';
import { usePageTitle } from '@/components/ui/Layout';
import { DefaultVoicesBanner } from '@/features/engines/EngineSetup';
import { AgentReader } from '@/features/agent/AgentReader';
import { useFailedAgentRead } from '@/features/agent/useAgentRead';
import type { PlayerDocument } from '@/features/player/controller';
import { usePlayer } from '@/features/player/PlayerProvider';
import { useEffectLabels } from '@/features/sfx/useEffectLabels';
import { readingWord } from '@/lib/wordTiming';
import { AdjustSectionDialog } from './AdjustSectionDialog';
import { CastButton } from './CastDialog';
import { DocumentNotices } from './CleanupNote';
import { NarrationRules } from './NarrationRules';
import { ReaderDocumentTools } from './ReaderDocumentTools';
import { ReaderPanels } from './ReaderPanels';
import { ReaderHeader, SectionBody, SectionPager } from './ReaderParts';
import { readDeviceSetting, saveDeviceSetting } from '@/lib/deviceSettings';
import { ReadingExperience } from './ReadingExperience';
import { SearchDialog } from './SearchDialog';
import { SelectionStyler } from './SentenceStyling';
import { describeStyle } from './stylingLabels';
import { DocumentToolButtons, useDocumentTools } from './useDocumentTools';
import { usePassageSpeaker } from './usePassageSpeaker';

function toPlayerDocument(doc: DocumentDetail, skipped: ReadonlySet<number>): PlayerDocument {
  return {
    id: doc.id,
    title: doc.title,
    segmentCount: doc.segmentCount,
    estimatedSeconds: doc.estimatedSeconds,
    sections: doc.sections,
    skipped,
  };
}

function sectionOf(doc: Pick<DocumentDetail, 'sections'>, segment: number): number {
  return (
    doc.sections.find((s) => segment >= s.startSegment && segment < s.startSegment + s.segmentCount)
      ?.index ?? 0
  );
}

/** Narration is under way: playing, or fetching the next sentence to play. */
const isNarrating = (status: string) => status === 'playing' || status === 'loading';

function useReaderPosition(doc: DocumentDetail, requestedSentence: number | null) {
  const { controller, state } = usePlayer();
  const isLoaded = state.document?.id === doc.id;
  const activeIndex = isLoaded ? state.segmentIndex : null;
  const speaking = isLoaded ? (controller.sectionAt(state.segmentIndex)?.index ?? null) : null;
  const [viewed, setViewed] = useState(() =>
    sectionOf(doc, requestedSentence ?? doc.progress?.segmentIndex ?? 0),
  );
  const [followed, setFollowed] = useState(speaking);
  const styling = useDocumentStyles(doc.id);
  const styleByIndex = useMemo(
    () => new Map((styling.data?.segments ?? []).map((style) => [style.index, style])),
    [styling.data],
  );
  const skipped = useMemo(
    () => new Set([...styleByIndex.values()].filter((style) => style.skip).map((s) => s.index)),
    [styleByIndex],
  );
  const playerDoc = useMemo(() => toPlayerDocument(doc, skipped), [doc, skipped]);

  // Follow the narration at a section boundary, including while the next sentence loads.
  if (speaking !== followed) {
    setFollowed(speaking);
    if (speaking !== null && isNarrating(state.status)) setViewed(speaking);
  }

  useEffect(() => {
    if (requestedSentence !== null || state.document?.id !== doc.id)
      void controller.load(playerDoc, requestedSentence ?? doc.progress?.segmentIndex ?? 0, false);
    // Only when the document changes; the player owns the position afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id, requestedSentence]);

  // A corrected section changes the document; the player keeps following the new boundaries.
  useEffect(() => controller.refresh(playerDoc), [controller, playerDoc]);

  const jumpTo = (segmentIndex: number, sectionIndex: number) => {
    setViewed(sectionIndex);
    if (isLoaded) void controller.seek(segmentIndex);
    else void controller.load(playerDoc, segmentIndex, false);
  };
  const playFrom = (index: number) => {
    if (isLoaded && index === state.segmentIndex && state.status !== 'playing')
      void controller.play();
    else void controller.load(playerDoc, index, true);
  };
  const resumeAt = isLoaded ? state.segmentIndex : (doc.progress?.segmentIndex ?? 0);
  const stylingChanged = () => {
    if (controller.getState().document?.id === doc.id) void controller.refreshAudio();
  };
  const playingThis = isLoaded && isNarrating(state.status);
  return {
    controller,
    state,
    activeIndex,
    speaking,
    viewed,
    setViewed,
    styling,
    styleByIndex,
    skipped,
    playerDoc,
    jumpTo,
    playFrom,
    resumeAt,
    stylingChanged,
    playingThis,
    isLoaded,
  };
}

function useReaderMarks(
  documentId: string,
  styleByIndex: ReturnType<typeof useReaderPosition>['styleByIndex'],
) {
  const bookmarks = useBookmarks(documentId);
  const bookmarked = useMemo(
    () => new Set((bookmarks.data ?? []).map((bookmark) => bookmark.segmentIndex)),
    [bookmarks.data],
  );
  const voices = useVoices();
  const styled = useMemo(() => {
    const name = (id: string) =>
      voices.data?.find((voice) => voice.id === id)?.name ?? 'another voice';
    return new Map([...styleByIndex].map(([index, style]) => [index, describeStyle(style, name)]));
  }, [styleByIndex, voices.data]);
  const effectLabels = useEffectLabels(documentId);
  return { bookmarked, styled, effectLabels };
}

function useParagraphIndent(documentId: string) {
  const key = `ttsnative.reader.indent-paragraphs.${documentId}`;
  const [enabled, setEnabled] = useState(() => readDeviceSetting(key) === true);
  const change = (indent: boolean) => {
    setEnabled(indent);
    saveDeviceSetting(key, indent);
  };
  return [enabled, change] as const;
}

function ReaderSettings({
  doc,
  playback,
  styled,
  indentParagraphs,
  onIndentParagraphs,
  onJump,
}: Readonly<{
  doc: DocumentDetail;
  playback: ReturnType<typeof useReaderPosition>;
  styled: ReadonlyMap<number, string>;
  indentParagraphs: boolean;
  onIndentParagraphs: (enabled: boolean) => void;
  onJump: (index: number, section: number) => void;
}>) {
  const section = doc.sections[playback.viewed];
  // A PDF chapter's opening page is not a precise location for the rest of that chapter.
  const singlePdfPage = doc.fileType === 'pdf' && doc.pageCount === 1 && doc.sections.length === 1;
  return (
    <>
      <DefaultVoicesBanner />
      <DocumentNotices
        documentId={doc.id}
        warnings={doc.warnings}
        onJump={onJump}
        onChanged={playback.stylingChanged}
      />
      {section ? (
        <ReadingExperience
          documentId={doc.id}
          bundledWorkId={doc.bundledWorkId}
          displaySettings={
            <>
              <label className="mb-3 flex min-h-11 cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={indentParagraphs}
                  onChange={(event) => onIndentParagraphs(event.target.checked)}
                />
                Indent paragraphs
              </label>
              <NarrationRules
                documentId={doc.id}
                voiceId={playback.state.voiceId}
                pace={playback.state.pace}
                onChanged={playback.stylingChanged}
                onPreview={() => playback.controller.pause()}
              />
            </>
          }
          section={section}
          originalPage={singlePdfPage ? (section.page ?? undefined) : undefined}
          playerHasDocument={playback.isLoaded}
          narratorId={playback.state.voiceId}
          dialogueVoiceId={playback.styling.data?.dialogueVoiceId}
          styled={styled}
          skipped={playback.skipped}
          onJump={(index) => onJump(index, section.index)}
          onChanged={playback.stylingChanged}
          onVoice={(voiceId) => void playback.controller.setVoice(voiceId)}
        />
      ) : null}
    </>
  );
}

interface ReaderProps {
  doc: DocumentDetail;
  requestedSentence: number | null;
  character: string | null;
  requestedComment: string | null;
  onClearComment: () => void;
}

function Reader({
  doc,
  requestedSentence,
  character,
  requestedComment,
  onClearComment,
}: Readonly<ReaderProps>) {
  usePageTitle(doc.title);
  const playback = useReaderPosition(doc, requestedSentence);
  const { activeIndex, state, viewed } = playback;
  const preferences = usePreferences();
  const [indentParagraphs, setIndentParagraphs] = useParagraphIndent(doc.id);
  const [tocOpen, setTocOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [commentJump, setCommentJump] = useState<number | null>(null);
  const [navigationTarget, setNavigationTarget] = useState<{
    index: number;
    section: number;
  } | null>(null);
  const [adjusting, setAdjusting] = useState<SectionOut | undefined>();
  const textRoot = useRef<HTMLDivElement>(null);
  const speakerCorrection = usePassageSpeaker(doc.id, textRoot, playback.stylingChanged);
  const { activeTool: tool, ...tools } = useDocumentTools({
    documentId: doc.id,
    viewed,
    textRoot,
    requested: requestedComment,
    onClearRequest: onClearComment,
    onBeforeOpen: () => setTocOpen(false),
  });
  const { bookmarked, styled, effectLabels } = useReaderMarks(doc.id, playback.styleByIndex);

  /** Show a sentence and move the playback position to it (from contents, bookmarks or search). */
  const jumpTo = (segmentIndex: number, sectionIndex: number) => {
    setCommentJump(null);
    setNavigationTarget(null);
    setTocOpen(false);
    setSearchOpen(false);
    playback.jumpTo(segmentIndex, sectionIndex);
  };
  const panels = (
    <ReaderPanels
      doc={doc}
      speaking={playback.speaking}
      viewedSection={viewed}
      activeIndex={activeIndex}
      onJump={jumpTo}
      comments={tools.contentComments}
    />
  );
  const multiSection = doc.sections.length > 1;

  return (
    <div className="mx-auto flex max-w-6xl gap-8 px-4 py-6 sm:px-8 sm:py-8">
      <aside
        className="sticky top-6 hidden max-h-[calc(100dvh-12rem)] w-64 shrink-0 scrollbar-thin self-start overflow-y-auto lg:block"
        aria-label="Document contents"
      >
        {panels}
      </aside>
      <article className="min-w-0 flex-1">
        <AgentReader
          document={playback.playerDoc}
          progress={doc.progress}
          stylesReady={playback.styling.isSuccess}
          stylesFailed={playback.styling.isError}
        />
        <ReaderHeader
          doc={doc}
          onContents={() => setTocOpen(true)}
          onSearch={() => setSearchOpen(true)}
          onPlay={() =>
            playback.playingThis
              ? playback.controller.pause()
              : playback.playFrom(playback.resumeAt)
          }
          playing={playback.playingThis}
        />
        <ReaderSettings
          doc={doc}
          playback={playback}
          styled={styled}
          indentParagraphs={indentParagraphs}
          onIndentParagraphs={setIndentParagraphs}
          onJump={(index, section) => {
            jumpTo(index, section);
            setNavigationTarget({ index, section });
          }}
        />
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] font-medium text-muted">
            {multiSection
              ? `Section ${viewed + 1} of ${doc.sections.length} · ${doc.sections[viewed]?.title}`
              : null}
          </p>
          <div className="flex flex-wrap gap-1">
            <CastButton
              character={character}
              documentId={doc.id}
              styling={playback.styling.data}
              activeIndex={activeIndex}
              voiceId={state.voiceId}
              pace={state.pace}
              sections={doc.sections}
              onChanged={playback.stylingChanged}
              onPreview={() => playback.controller.pause()}
              onJump={jumpTo}
              onCorrectSpeaker={speakerCorrection.open}
            />
            {multiSection ? (
              <Button
                variant="ghost"
                size="sm"
                icon={<PenLine size={14} />}
                onClick={() => setAdjusting(doc.sections[viewed])}
              >
                Adjust this section
              </Button>
            ) : null}
            {tools.local ? <DocumentToolButtons sectionIndex={viewed} onOpen={tools.open} /> : null}
          </div>
        </div>
        <div ref={textRoot}>
          <SectionBody
            requestedSentence={commentJump ?? requestedSentence}
            navigationTarget={navigationTarget?.section === viewed ? navigationTarget : null}
            documentId={doc.id}
            sectionIndex={viewed}
            indentParagraphs={indentParagraphs}
            activeIndex={activeIndex}
            word={playback.isLoaded ? readingWord(state.wordTimes, state.currentTime) : undefined}
            bookmarked={bookmarked}
            styled={styled}
            skipped={playback.skipped}
            effects={effectLabels}
            commentIndicators={tools.indicators}
            onOpenComment={tools.openComments}
            autoScroll={preferences.data?.autoScroll ?? true}
            onSelect={playback.playFrom}
          />
        </div>
        <SelectionStyler
          documentId={doc.id}
          root={textRoot}
          styles={playback.styleByIndex}
          voiceId={state.voiceId}
          onChanged={playback.stylingChanged}
          onCorrectSpeaker={speakerCorrection.open}
          {...(tools.local ? { renderSelectionActions: tools.selectionActions } : {})}
        />
        <SectionPager
          previous={doc.sections[viewed - 1]}
          next={doc.sections[viewed + 1]}
          onSelect={(section) => {
            playback.setViewed(section.index);
            setCommentJump(null);
            setNavigationTarget(null);
          }}
        />
      </article>
      <Dialog open={tocOpen} onOpenChange={setTocOpen} title="Contents">
        {panels}
      </Dialog>
      <SearchDialog
        documentId={doc.id}
        sections={doc.sections}
        open={searchOpen}
        onOpenChange={setSearchOpen}
        onJump={jumpTo}
      />
      {adjusting ? (
        <AdjustSectionDialog
          key={adjusting.index}
          documentId={doc.id}
          section={adjusting}
          onClose={() => setAdjusting(undefined)}
        />
      ) : null}
      {speakerCorrection.dialog}
      {tools.local && tool ? (
        <ReaderDocumentTools
          key={tool.mode === 'comments' ? 'comment:' + (tool.requested ?? '') : tool.mode}
          doc={doc}
          tool={tool}
          comments={tools.comments}
          showIndicators={tools.showIndicators}
          onShowIndicators={tools.setShowIndicators}
          onCommentJump={(segment, section) => {
            jumpTo(segment, section);
            setCommentJump(segment);
            textRoot.current
              ?.querySelector('[data-index="' + segment + '"]')
              ?.scrollIntoView?.({ block: 'center' });
          }}
          onClose={tools.close}
        />
      ) : null}
    </div>
  );
}

export default function ReaderPage() {
  const { documentId } = useParams();
  const [params, setParams] = useSearchParams();
  const document = useDocument(documentId);
  useFailedAgentRead(documentId, document.isError);
  if (document.isPending) {
    return (
      <StatusRegion label="Loading document" className="mx-auto max-w-3xl px-6 py-10">
        <Skeleton className="mb-4 h-8 w-2/3" />
        <Skeleton className="mb-10 h-5 w-1/3" />
        {[0, 1, 2, 3, 4].map((key) => (
          <Skeleton key={key} className="mb-3 h-5" />
        ))}
      </StatusRegion>
    );
  }
  if (document.isError) {
    const missing = document.error instanceof ApiError && document.error.status === 404;
    return (
      <EmptyState
        icon={<ListTree size={26} />}
        title={
          missing
            ? 'This document is no longer in your library'
            : "This document couldn't be opened"
        }
        actions={
          <Link to="/library" className={buttonClasses('primary')}>
            Back to library
          </Link>
        }
      >
        {missing ? 'It may have been deleted.' : describeError(document.error)}
      </EmptyState>
    );
  }
  const sentence = params.get('sentence');
  const index = sentence && /^\d+$/.test(sentence) ? Number(sentence) : null;
  const requested = index !== null && index < document.data.segmentCount ? index : null;
  const character = params.get('character')?.slice(0, 60) ?? null;
  const comment = params.get('comment')?.slice(0, 80) || null;
  return (
    <Reader
      key={JSON.stringify([document.data.id, requested, character])}
      doc={document.data}
      requestedSentence={requested}
      character={character}
      requestedComment={comment}
      onClearComment={() => {
        if (!comment) return;
        const next = new URLSearchParams(params);
        next.delete('comment');
        setParams(next, { replace: true });
      }}
    />
  );
}

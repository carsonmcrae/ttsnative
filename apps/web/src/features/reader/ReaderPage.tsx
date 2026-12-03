// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The reading view for one document.
 * Scope: Player document, section navigation, reading settings, tools, and the viewed section.
 * Does NOT belong: Playback internals or sentence rendering.
 */
import { ListTree, PenLine } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ApiError, describeError } from '@/api/client';
import { useDocument, usePreferences, useVoices } from '@/api/queries';
import { useBookmarks } from '@/api/readingQueries';
import type { DocumentDetail, SectionOut } from '@/api/types';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, Skeleton, StatusRegion } from '@/components/ui/Feedback';
import { usePageTitle } from '@/components/ui/Layout';
import { DefaultVoicesBanner } from '@/features/engines/EngineSetup';
import { AgentReader } from '@/features/agent/AgentReader';
import { useFailedAgentRead } from '@/features/agent/useAgentRead';
import { useEffectLabels } from '@/features/sfx/useEffectLabels';
import { AdjustSectionDialog } from './AdjustSectionDialog';
import { CastButton } from './CastDialog';
import { DocumentNotices } from './CleanupNote';
import { NarrationRules } from './NarrationRules';
import { ReaderDocumentTools } from './ReaderDocumentTools';
import { ReaderPanels } from './ReaderPanels';
import { ReaderNarrationText } from './ReaderNarrationText';
import { ReaderHeader, SectionPager } from './ReaderParts';
import { readDeviceSetting, saveDeviceSetting } from '@/lib/deviceSettings';
import { ReadingExperience } from './ReadingExperience';
import { SearchDialog } from './SearchDialog';
import { describeStyle } from './stylingLabels';
import { DocumentToolButtons, useDocumentTools } from './useDocumentTools';
import { usePassageSpeaker } from './usePassageSpeaker';
import { useReaderPosition } from './useReaderPosition';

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
  const closeContents = useCallback(() => setTocOpen(false), []);
  const { activeTool: tool, ...tools } = useDocumentTools({
    documentId: doc.id,
    viewed,
    textRoot,
    requested: requestedComment,
    onClearRequest: onClearComment,
    onBeforeOpen: closeContents,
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
        <ReaderNarrationText
          key={viewed}
          textRoot={textRoot}
          requestedSentence={commentJump ?? requestedSentence}
          navigationTarget={navigationTarget?.section === viewed ? navigationTarget : null}
          documentId={doc.id}
          sectionIndex={viewed}
          indentParagraphs={indentParagraphs}
          activeIndex={activeIndex}
          word={playback.word}
          bookmarked={bookmarked}
          styled={styled}
          skipped={playback.skipped}
          effects={effectLabels}
          commentIndicators={tools.indicators}
          onOpenComment={tools.openComments}
          autoScroll={preferences.data?.autoScroll ?? true}
          onSelect={playback.playFrom}
          onNarrationChanged={playback.narrationChanged}
          controls={{
            styles: playback.styleByIndex,
            voiceId: state.voiceId,
            onChanged: playback.stylingChanged,
            onCorrectSpeaker: speakerCorrection.open,
            ...(tools.local ? { renderSelectionActions: tools.selectionActions } : {}),
          }}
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
      <Dialog open={tocOpen} onOpenChange={setTocOpen} title="Contents" size="lg">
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
          defaultIndent={indentParagraphs}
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

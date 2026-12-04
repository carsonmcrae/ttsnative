// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The Reader's document header, settings, and advanced document controls.
 * Scope: Keeps the ordinary Reader controls mounted when immersive reading hides them.
 * Does NOT belong: Rendering book text, playback state, or immersive controls.
 */
import { PenLine } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import type { DocumentDetail } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { DefaultVoicesBanner } from '@/features/engines/EngineSetup';
import { BookAppearanceSettings, ParagraphIndentation } from './BookAppearanceSettings';
import { CastButton } from './CastDialog';
import { DocumentNotices } from './CleanupNote';
import { NarrationRules } from './NarrationRules';
import { PageCleanup } from './PageCleanup';
import { ReaderHeader } from './ReaderParts';
import { ReadingExperience } from './ReadingExperience';
import type { useReaderPosition } from './useReaderPosition';
import type { ReaderAppearance } from './useReaderAppearance';

function ReaderSettings({
  doc,
  playback,
  styled,
  appearance,
  onJump,
}: Readonly<{
  doc: DocumentDetail;
  playback: ReturnType<typeof useReaderPosition>;
  styled: ReadonlyMap<number, string>;
  appearance: ReaderAppearance;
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
              <BookAppearanceSettings
                defaults={appearance.deviceText}
                layout={appearance.bookLayout}
                onChange={appearance.setBookLayout}
              />
              <ParagraphIndentation
                indentation={appearance.indentation}
                label="Indent paragraphs"
              />
              <PageCleanup
                key={doc.id}
                documentId={doc.id}
                pdf={doc.fileType === 'pdf'}
                onChanged={playback.narrationChanged}
              />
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

export function ReaderChrome({
  doc,
  playback,
  styled,
  appearance,
  onContents,
  onSearch,
  onPlay,
  onImmersive,
  immersiveEntry,
  hidden,
  onWarningJump,
  onJump,
  character,
  onCorrectSpeaker,
  onAdjust,
  documentTools,
}: Readonly<
  Omit<ComponentProps<typeof ReaderHeader>, 'playing'> &
    Omit<ComponentProps<typeof ReaderSettings>, 'onJump'> & {
      onWarningJump: (index: number, section: number) => void;
      onJump: ComponentProps<typeof CastButton>['onJump'];
      character: string | null;
      hidden: boolean;
      onCorrectSpeaker: ComponentProps<typeof CastButton>['onCorrectSpeaker'];
      onAdjust: () => void;
      documentTools: ReactNode;
    }
>) {
  const { activeIndex, state, viewed } = playback;
  const multiSection = doc.sections.length > 1;
  return (
    <div hidden={hidden}>
      <ReaderHeader
        doc={doc}
        onContents={onContents}
        onSearch={onSearch}
        onPlay={onPlay}
        playing={playback.playingThis}
        onImmersive={onImmersive}
        immersiveEntry={immersiveEntry}
      />
      <ReaderSettings
        doc={doc}
        playback={playback}
        styled={styled}
        appearance={appearance}
        onJump={onWarningJump}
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
            onJump={onJump}
            onCorrectSpeaker={onCorrectSpeaker}
          />
          {multiSection ? (
            <Button variant="ghost" size="sm" icon={<PenLine size={14} />} onClick={onAdjust}>
              Adjust this section
            </Button>
          ) : null}
          {documentTools}
        </div>
      </div>
    </div>
  );
}

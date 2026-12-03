// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep manuscript actions and workspace controls together above the editor.
 * Scope: Writing Desk and Composer title, display modes and shared commands.
 * Does NOT belong: Chapter editing or saving the draft.
 */
import { ArrowLeft, Maximize2, Minimize2, Search } from 'lucide-react';
import { Link } from 'react-router';
import { Button, buttonClasses } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { manuscriptDate, type Manuscript, type ManuscriptChapter } from './manuscriptData';
import { ComposerNarration } from './ComposerNarration';
import { DraftCommands } from './ManuscriptDraftCommands';
import type { useManuscriptDraft } from './useManuscriptDraft';

export interface WorkspaceLayout {
  expanded: boolean;
  focus: boolean;
  outline: boolean;
  details: boolean;
}

function ManuscriptFacts({
  saved,
  chapterCount,
}: Readonly<{ saved: Manuscript; chapterCount: number }>) {
  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
      <div>
        <dt>{saved.createdAtInferred ? 'First known save' : 'Created'}</dt>
        <dd>{manuscriptDate(saved.createdAt)}</dd>
      </div>
      <div>
        <dt>Last edited</dt>
        <dd>{manuscriptDate(saved.updatedAt)}</dd>
      </div>
      <div>
        <dt>Saved version</dt>
        <dd>{saved.revision.toLocaleString()}</dd>
      </div>
      <div>
        <dt>Chapters</dt>
        <dd>{chapterCount.toLocaleString()}</dd>
      </div>
      <div>
        <dt>Saved words</dt>
        <dd>{saved.wordCount.toLocaleString()}</dd>
      </div>
    </dl>
  );
}

export function ManuscriptWorkspaceHeader({
  layout,
  chapter,
  editor,
  onLayoutChange,
  onFind,
}: Readonly<{
  layout: WorkspaceLayout;
  chapter: ManuscriptChapter;
  editor: ReturnType<typeof useManuscriptDraft>;
  onLayoutChange: (layout: WorkspaceLayout) => void;
  onFind: () => void;
}>) {
  const { expanded, focus, outline, details } = layout;
  const { draft, dirty, busy } = editor;

  return (
    <header className={cn('flex flex-col items-start', expanded ? 'gap-2' : 'gap-3')}>
      <div className="flex w-full flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <Link to="/write" className={buttonClasses('ghost', 'sm', '-ml-2')}>
          <ArrowLeft size={15} /> All manuscripts
        </Link>
        <Button
          size="sm"
          variant={expanded ? 'ghost' : 'secondary'}
          icon={expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            onLayoutChange({ ...layout, expanded: !expanded, focus: false });
          }}
        >
          {expanded ? 'Return to Writing Desk' : 'Open Book Composer'}
        </Button>
      </div>
      <div className="min-w-0">
        {expanded ? <p className="mb-1 text-sm font-medium text-muted">Book Composer</p> : null}
        <h1 className="max-w-full text-2xl font-semibold tracking-tight wrap-anywhere sm:text-3xl">
          {draft.title.trim() || 'Untitled manuscript'}
        </h1>
      </div>
      {expanded ? null : (
        <ManuscriptFacts saved={editor.saved} chapterCount={draft.chapters.length} />
      )}
      <DraftCommands editor={editor} />
      <div hidden={!expanded} className="flex w-full flex-wrap items-start gap-x-4 gap-y-1">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Composer workspace">
          <Button size="sm" variant="ghost" icon={<Search size={15} />} onClick={onFind}>
            Find and replace
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={!focus && outline}
            disabled={focus}
            onClick={() => onLayoutChange({ ...layout, outline: !outline })}
          >
            Outline
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={!focus && details}
            disabled={focus}
            onClick={() => onLayoutChange({ ...layout, details: !details })}
          >
            Details
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={focus}
            onClick={() => onLayoutChange({ ...layout, focus: !focus })}
          >
            Focus mode
          </Button>
        </div>
        <ComposerNarration saved={editor.saved} chapter={chapter} dirty={dirty} busy={busy} />
      </div>
    </header>
  );
}

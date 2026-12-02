// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The library — the app's home screen.
 * Scope: Upload/paste/web page entry points, drag-and-drop anywhere on the page, the rail of views,
 *   collections and folders (a select on phones), a "continue listening" card for the most recent
 *   document, the view's document list, a one-click sample, the tab to the included books, and
 *   loading/empty/error states.
 * Does NOT belong: Reading view (ReaderPage) or the list's filters and actions (LibraryList).
 */
import { BookMarked, BookOpen, Folders, PenLine, PlayCircle, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { FoundCast } from '@/features/discovery/FoundCast';
import { useIncludedBooks } from '@/api/catalogQueries';
import { describeError } from '@/api/client';
import { useCollections, useFolders } from '@/api/libraryQueries';
import { useDocuments, usePasteText } from '@/api/queries';
import type { DocumentSummary } from '@/api/types';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Banner, EmptyState, ProgressBar, Skeleton, StatusRegion } from '@/components/ui/Feedback';
import { PageHeader } from '@/components/ui/Layout';
import { DefaultVoicesBanner } from '@/features/engines/EngineSetup';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { DocumentCover, documentFacts } from './DocumentCard';
import { LibraryList } from './LibraryList';
import { LibraryRail, RailSelect } from './LibraryRail';
import { LibraryTabs } from './LibraryTabs';
import { MarkdownReviewDialog } from './MarkdownReviewDialog';
import { PdfReviewDialog } from './PdfReviewDialog';
import { SAMPLE_TEXT, SAMPLE_TITLE } from './sample';
import {
  DropTarget,
  PasteTextDialog,
  UploadButtons,
  UploadStatus,
  useDocumentIntake,
} from './UploadArea';
import { isResumable, parseView, selectDocuments } from './views';
import { WebPageDialog } from './WebPageDialog';

function ContinueCard({ doc, percent }: Readonly<{ doc: DocumentSummary; percent: number }>) {
  const listened = Math.round(percent);
  return (
    <section
      aria-label="Continue listening"
      className="mb-5 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 rounded-[var(--radius-lg)] border border-line bg-surface px-4 py-3 @min-[34rem]:grid-cols-[auto_minmax(0,1fr)_auto]"
    >
      <DocumentCover doc={doc} />
      <div className="min-w-0">
        <p className="text-xs font-medium text-accent-text">Continue listening</p>
        <h2 className="mt-0.5 line-clamp-2 text-base font-semibold tracking-tight wrap-anywhere">
          {doc.title}
        </h2>
        <p className="mt-0.5 text-xs leading-relaxed text-muted">
          {documentFacts(doc).join(' · ')}
        </p>
        <div className="mt-2 flex max-w-xs items-center gap-2.5">
          <ProgressBar value={percent / 100} label={`${listened}% listened`} />
          <span className="text-xs text-muted tabular-nums">{listened}%</span>
        </div>
      </div>
      <Link
        to={`/read/${doc.id}`}
        className={buttonClasses(
          'primary',
          'md',
          'col-span-2 justify-center @min-[34rem]:col-span-1',
        )}
      >
        <PlayCircle size={18} aria-hidden="true" /> Resume
      </Link>
    </section>
  );
}

function LibraryContent({
  documents,
  emptyActions,
  showBooks,
}: Readonly<{
  documents: ReturnType<typeof useDocuments>;
  emptyActions: ReactNode;
  showBooks: boolean;
}>) {
  const [params] = useSearchParams();
  const view = parseView(params);
  const tag = params.get('tag');
  const folders = useFolders();
  const collections = useCollections();
  const [organizing, setOrganizing] = useState(false);
  const organizeButton = useRef<HTMLButtonElement>(null);
  if (documents.isPending) {
    return (
      <StatusRegion label="Loading documents" className="flex flex-col gap-3">
        {[0, 1, 2].map((key) => (
          <Skeleton key={key} className="h-24" />
        ))}
      </StatusRegion>
    );
  }
  if (documents.isError) {
    return (
      <Banner
        tone="error"
        title="Couldn't load your library"
        action={
          <Button size="sm" onClick={() => void documents.refetch()}>
            Retry
          </Button>
        }
      >
        {describeError(documents.error)}
      </Banner>
    );
  }
  const list: DocumentSummary[] = documents.data;
  if (list.length === 0) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-dashed border-line-strong bg-surface">
        <EmptyState
          icon={<BookOpen size={26} />}
          title="Drop a document here to start listening"
          actions={emptyActions}
        >
          PDF, Word (DOCX), EPUB, Kindle (MOBI), FB2, HTML, Markdown and plain text, up to 25 MB
          each, or a web page by its address. Scanned PDFs use optional text recognition on the
          computer running TTSNative.{' '}
          {showBooks ? 'Or start with one of the included books.' : null}
        </EmptyState>
      </div>
    );
  }
  const recent = view.kind === 'all' ? list.find(isResumable) : undefined;
  const folderList = folders.data ?? [];
  const collectionList = collections.data ?? [];
  const rail = (
    <LibraryRail view={view} documents={list} folders={folderList} collections={collectionList} />
  );
  return (
    <>
      {recent && !tag ? <ContinueCard doc={recent} percent={recent.progress.percent} /> : null}
      <div className="grid gap-5 @min-[54rem]:grid-cols-[15.25rem_minmax(0,1fr)] @min-[54rem]:items-start">
        <aside className="hidden @min-[54rem]:block">{rail}</aside>
        <div className="min-w-0">
          <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 @min-[54rem]:hidden">
            <RailSelect view={view} folders={folderList} collections={collectionList} />
            <Button
              ref={organizeButton}
              aria-label="Organize library"
              icon={<Folders size={16} aria-hidden="true" />}
              onClick={() => setOrganizing(true)}
            >
              Organize
            </Button>
          </div>
          <Dialog
            open={organizing}
            onOpenChange={setOrganizing}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              organizeButton.current?.focus();
            }}
            title="Organize library"
            size="sm"
          >
            {rail}
          </Dialog>
          {tag ? (
            <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="min-w-0 wrap-anywhere">Tagged {tag}</span>
              <Link to="/library" className={buttonClasses('secondary', 'sm')}>
                Clear tag
              </Link>
            </div>
          ) : null}
          <LibraryList
            documents={selectDocuments(list, view).filter(
              (doc) => !tag || doc.shelf.tags.includes(tag),
            )}
            view={view}
            folders={folderList}
            collections={collectionList}
            total={list.length}
          />
        </div>
      </div>
    </>
  );
}

export default function LibraryPage() {
  const [params, setParams] = useSearchParams();
  const entry = params.get('add');
  const savedCast = params.get('cast');
  const clearEntry = () =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('add');
        return next;
      },
      { replace: true },
    );
  const documents = useDocuments();
  const showBooks = useIncludedBooks().data?.enabled ?? false;
  const intake = useDocumentIntake();
  const paste = usePasteText();
  const navigate = useNavigate();
  const [pasteOpen, setPasteOpen] = useState(false);
  const [webOpen, setWebOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const uploading = intake.state?.kind === 'uploading';

  const trySample = () =>
    paste.mutate(
      { text: SAMPLE_TEXT, title: SAMPLE_TITLE },
      { onSuccess: (doc) => void navigate(`/read/${doc.id}`) },
    );

  return (
    <DropTarget
      onFiles={intake.submit}
      busy={uploading}
      className="@container mx-auto min-h-full max-w-7xl px-4 py-6 sm:px-8 sm:py-8"
    >
      <PageHeader
        title="Library"
        description="Documents stay on your computer."
        actions={
          <>
            {onThisComputer() ? (
              <Link to="/write" className={buttonClasses('ghost')}>
                <PenLine size={16} aria-hidden="true" /> Writing desk
              </Link>
            ) : null}
            <UploadButtons
              onFiles={intake.submit}
              onPaste={() => setPasteOpen(true)}
              onWebPage={() => setWebOpen(true)}
              onReviewPdf={() => setReviewOpen(true)}
              busy={uploading}
            />
          </>
        }
      />
      <LibraryTabs current="library" />
      <DefaultVoicesBanner />
      {savedCast ? <FoundCast presetId={savedCast} /> : null}
      <UploadStatus state={intake.state} onDismiss={intake.dismiss} />
      {paste.isError ? (
        <Banner tone="error" className="mb-6">
          {describeError(paste.error)}
        </Banner>
      ) : null}
      <LibraryContent
        documents={documents}
        showBooks={showBooks}
        emptyActions={
          <>
            {showBooks ? (
              <Link to="/explore" className={buttonClasses('secondary')}>
                <BookMarked size={16} /> Browse the included books
              </Link>
            ) : null}
            <Button
              variant="ghost"
              icon={<Sparkles size={16} />}
              onClick={trySample}
              loading={paste.isPending}
              disabled={uploading}
            >
              Try a sample
            </Button>
          </>
        }
      />
      <PasteTextDialog
        open={pasteOpen || entry === 'paste'}
        onOpenChange={(open) => {
          setPasteOpen(open);
          if (!open && entry === 'paste') clearEntry();
        }}
      />
      <WebPageDialog
        open={webOpen || entry === 'web'}
        onOpenChange={(open) => {
          setWebOpen(open);
          if (!open && entry === 'web') clearEntry();
        }}
      />
      {reviewOpen || entry === 'pdf' ? (
        <PdfReviewDialog
          close={() => {
            setReviewOpen(false);
            if (entry === 'pdf') clearEntry();
          }}
        />
      ) : null}
      {intake.markdownFile ? (
        <MarkdownReviewDialog source={{ file: intake.markdownFile }} close={intake.closeMarkdown} />
      ) : null}
    </DropTarget>
  );
}

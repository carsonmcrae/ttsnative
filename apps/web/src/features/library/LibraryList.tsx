// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The documents of a library view, with search, filters, sorting, selection and bulk actions.
 * Scope: The view's title and count, the filter bar once there is more than one document, a Select
 *   mode with checkboxes and a bar of actions for the chosen documents (move, collections, details,
 *   favorite, export, delete), the cards, and what an empty view or an empty search says.
 * Does NOT belong: Choosing the view (LibraryRail), uploading (UploadArea) or a card (DocumentCard).
 */
import { CheckSquare, Star, X } from 'lucide-react';
import { useCallback, useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { useBundledWorks, useIncludedBooks } from '@/api/catalogQueries';
import { useThisDevice } from '@/api/lanQueries';
import { useOrganize } from '@/api/libraryQueries';
import type { BundledWork, Collection, DocumentSummary, Folder } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { EmptyState, StatusRegion } from '@/components/ui/Feedback';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { cn } from '@/lib/cn';
import { createRelativeDateFormatter, pluralize } from '@/lib/format';
import { BatchExportDialog } from './BatchExportDialog';
import { BookDownloadDialog, type BookDownloadAction } from './BookDownloadDialog';
import { DocumentCard, type DocumentAction } from './DocumentCard';
import type { Filters } from './LibraryFilters';
import { applyFilters, defaultFilters, hasNarrowing, LibraryFilterBar } from './LibraryFilters';
import type { OrganizeAction } from './OrganizeDialogs';
import { OrganizeDialog } from './OrganizeDialogs';
import type { LibraryView } from './views';
import { emptyCopy, viewTitle } from './views';

interface ListProps {
  documents: readonly DocumentSummary[]; // the view's documents
  view: LibraryView;
  folders: readonly Folder[];
  collections: readonly Collection[];
  total: number; // every document in the library
  rail?: ReactNode;
  viewContext?: ReactNode;
}

function SelectionButtons({
  selecting,
  shown,
  chosen,
  pending,
  onChange,
  onToggle,
}: Readonly<{
  selecting: boolean;
  shown: readonly DocumentSummary[];
  chosen: number;
  pending: boolean;
  onChange: (ids: ReadonlySet<string>) => void;
  onToggle: () => void;
}>) {
  const allSelected = shown.length > 0 && chosen === shown.length;
  return (
    <div className="ml-auto flex gap-2">
      {selecting ? (
        <Button
          size="sm"
          className="max-sm:h-11"
          disabled={!shown.length || pending}
          onClick={() => onChange(new Set(allSelected ? [] : shown.map((doc) => doc.id)))}
        >
          {allSelected ? 'Clear selection' : 'Select all'}
        </Button>
      ) : null}
      <Button
        size="sm"
        variant={selecting ? 'subtle' : 'secondary'}
        icon={<CheckSquare size={14} aria-hidden="true" />}
        className="max-sm:h-11"
        aria-pressed={selecting}
        onClick={onToggle}
      >
        Select
      </Button>
    </div>
  );
}

function BulkBar({
  chosen,
  downloads,
  canRedownload,
  canDelete,
  onBookAction,
  onAction,
  onExport,
  onDone,
}: Readonly<{
  chosen: readonly DocumentSummary[];
  downloads: readonly BundledWork[];
  canRedownload: boolean;
  canDelete: boolean;
  onBookAction: (action: BookDownloadAction, works: readonly BundledWork[]) => void;
  onAction: (action: OrganizeAction) => void;
  onExport: () => void;
  onDone: () => void;
}>) {
  const organize = useOrganize();
  const allFavorite = chosen.length > 0 && chosen.every((doc) => doc.shelf.favorite);
  const here = onThisComputer();
  const cached = downloads.filter((work) => work.downloaded);
  const available = downloads.filter((work) => work.downloadRequired);
  return (
    <div
      role="toolbar"
      aria-label="Selected documents"
      className="mb-4 flex flex-wrap items-center gap-2 rounded-[var(--radius-lg)] border border-accent/40 bg-accent-soft/60 p-2 pl-3"
    >
      <output className="mr-auto text-sm font-medium">{chosen.length} selected</output>
      {organize.error ? <FailureBanner error={organize.error} /> : null}
      <Button size="sm" onClick={onExport} disabled={!chosen.length}>
        Export audio…
      </Button>
      <Button size="sm" onClick={() => onAction('move')} disabled={!chosen.length}>
        Move to folder…
      </Button>
      <Button size="sm" onClick={() => onAction('collect')} disabled={!chosen.length}>
        Collections…
      </Button>
      <Button size="sm" onClick={() => onAction('edit')} disabled={!chosen.length}>
        Edit details…
      </Button>
      <Button
        size="sm"
        icon={<Star size={14} />}
        disabled={!chosen.length}
        loading={organize.isPending}
        onClick={() =>
          organize.mutate({ documentIds: chosen.map((doc) => doc.id), favorite: !allFavorite })
        }
      >
        {allFavorite ? 'Remove favorite' : 'Favorite'}
      </Button>
      {here && cached.length ? (
        <Button size="sm" onClick={() => onBookAction('remove-download', cached)}>
          Remove downloads…
        </Button>
      ) : null}
      {here && canRedownload && available.length ? (
        <Button size="sm" onClick={() => onBookAction('download-again', available)}>
          Download again…
        </Button>
      ) : null}
      {canDelete ? (
        <Button
          size="sm"
          variant="danger"
          onClick={() => onAction('delete')}
          disabled={!chosen.length}
        >
          {chosen.some((doc) => doc.bundledWorkId) ? 'Remove from library…' : 'Delete…'}
        </Button>
      ) : null}
      <Button size="sm" variant="ghost" icon={<X size={14} />} onClick={onDone}>
        Done
      </Button>
    </div>
  );
}

/** What a view says when its search or filters leave nothing to show, with a way back. */
function NoMatches({ filters, onClear }: Readonly<{ filters: Filters; onClear: () => void }>) {
  const query = filters.query.trim();
  return (
    <div className="flex flex-col items-center gap-3 rounded-[var(--radius-lg)] border border-dashed border-line-strong p-8 text-center text-sm text-muted">
      <p className="[overflow-wrap:anywhere]">
        {query ? `No documents match “${query}”.` : 'No documents match these filters.'}
      </p>
      <Button size="sm" onClick={onClear}>
        Clear {hasNarrowing(filters) ? 'filters' : 'search'}
      </Button>
    </div>
  );
}

function documentCount(shown: number, documents: number, total: number) {
  if (shown < documents) return `${shown} of ${documents}`;
  if (documents !== total) return `${documents} of ${total}`;
  return pluralize(total, 'document');
}
export function LibraryList({
  documents,
  view,
  folders,
  collections,
  total,
  rail,
  viewContext,
}: Readonly<ListProps>) {
  const here = onThisComputer();
  const device = useThisDevice(!here);
  const canDeleteImported = device.data?.paired === false;
  const hasBooks = documents.some((doc) => doc.bundledWorkId);
  const catalog = useBundledWorks(hasBooks);
  const { data: included } = useIncludedBooks(hasBooks);
  const canRedownload = included?.enabled === true;
  const workById = useMemo(
    () => new Map(catalog.data?.map((work) => [work.workId, work])),
    [catalog.data],
  );
  const [filters, setFilters] = useState(defaultFilters);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<{
    action: OrganizeAction;
    documents: DocumentSummary[];
  } | null>(null);
  const [exporting, setExporting] = useState<readonly DocumentSummary[] | null>(null);
  const [bookDialog, setBookDialog] = useState<{
    action: BookDownloadAction;
    works: readonly BundledWork[];
  } | null>(null);
  const openCardAction = useCallback((action: DocumentAction, document: DocumentSummary) => {
    if (typeof action === 'string') setDialog({ action, documents: [document] });
    else setBookDialog({ action: action.kind, works: [action.work] });
  }, []);
  const filterView = useDeferredValue(filters);
  const shown = useMemo(() => applyFilters(documents, filterView), [documents, filterView]);
  const formatActivityDate = createRelativeDateFormatter();
  // Bulk actions only apply to visible matches, even if a filter changed after selection.
  const chosen = shown.filter((doc) => selected.has(doc.id));
  const selectedBooks = chosen.flatMap((doc) => {
    const work = workById.get(doc.bundledWorkId ?? '');
    return work ? [work] : [];
  });
  const nothingMatches = documents.length > 0 && shown.length === 0; // searched or filtered away
  const tools = total > 1;
  const title = viewTitle(view, folders, collections);
  const count = documentCount(shown.length, documents.length, total);
  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };
  const select = (id: string, on: boolean) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <div
      className={cn(
        'grid min-w-0 grid-cols-1 items-start gap-x-5',
        rail && '@min-[54rem]:grid-cols-[15.25rem_minmax(0,1fr)]',
      )}
    >
      <div className="col-end-[-1] row-start-1 min-w-0">
        {viewContext}
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight wrap-anywhere">{title}</h2>
            <StatusRegion className="mt-0.5 text-[13px] text-muted">{count}</StatusRegion>
          </div>
          {tools ? (
            <SelectionButtons
              selecting={selecting}
              shown={shown}
              chosen={chosen.length}
              pending={filters !== filterView}
              onToggle={() => (selecting ? stopSelecting() : setSelecting(true))}
              onChange={setSelected}
            />
          ) : null}
        </div>
      </div>
      {rail && <aside className="col-start-1 row-start-2 hidden @min-[54rem]:block">{rail}</aside>}
      <div className="@container col-end-[-1] row-start-2 min-w-0">
        {tools ? <LibraryFilterBar filters={filters} onChange={setFilters} /> : null}
        {selecting && filters === filterView ? (
          <BulkBar
            chosen={chosen}
            downloads={selectedBooks}
            canRedownload={canRedownload}
            canDelete={here || (canDeleteImported && chosen.every((doc) => !doc.bundledWorkId))}
            onBookAction={(action, works) => setBookDialog({ action, works })}
            onAction={(action) => setDialog({ action, documents: chosen })}
            onExport={() => setExporting(chosen)}
            onDone={stopSelecting}
          />
        ) : null}
        {documents.length === 0 ? (
          <EmptyState icon={<CheckSquare size={24} />} title={emptyCopy(view).title}>
            {emptyCopy(view).hint}
          </EmptyState>
        ) : null}
        {nothingMatches ? (
          <NoMatches
            filters={filterView}
            onClear={() => setFilters({ ...defaultFilters(), sort: filters.sort })}
          />
        ) : null}
        {shown.length > 0 ? (
          <ul
            aria-busy={filters !== filterView}
            className="grid grid-cols-1 gap-3 @min-[41rem]:grid-cols-2"
          >
            {shown.map((doc) => {
              const activity = doc.progress?.updatedAt ?? doc.createdAt;
              const work = workById.get(doc.bundledWorkId ?? '');
              return (
                <DocumentCard
                  key={doc.id}
                  canDelete={here || (canDeleteImported && !doc.bundledWorkId)}
                  doc={doc}
                  work={work}
                  canRedownload={canRedownload && work?.downloadRequired === true}
                  activity={activity}
                  activityLabel={formatActivityDate(activity)}
                  selectable={selecting}
                  selected={selected.has(doc.id)}
                  onSelectChange={selecting ? (on) => select(doc.id, on) : undefined}
                  onAction={openCardAction}
                />
              );
            })}
          </ul>
        ) : null}
        {exporting ? (
          <BatchExportDialog documents={exporting} onClose={() => setExporting(null)} />
        ) : null}
        {bookDialog ? (
          <BookDownloadDialog {...bookDialog} onClose={() => setBookDialog(null)} />
        ) : null}
        {dialog ? (
          <OrganizeDialog
            action={dialog.action}
            documents={dialog.documents}
            folders={folders}
            collections={collections}
            onClose={() => {
              setDialog(null);
              if (dialog.action === 'delete') stopSelecting();
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

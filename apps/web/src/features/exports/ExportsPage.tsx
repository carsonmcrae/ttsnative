// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Find and manage audio exports and document downloads.
 * Scope: Export navigation, live audio queue, recoverable exports and searchable audio history.
 * Does NOT belong: Starting an export or changing a job's state (the dialog and ExportStatus).
 */
import { BookHeadphones, CircleHelp, Search } from 'lucide-react';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { Link, useSearchParams } from 'react-router';
import { type ExportQueue, useExportQueue, useExports } from '@/api/exportQueries';
import { isJobActive } from '@/api/queries';
import type { ExportOut } from '@/api/types';
import { buttonClasses } from '@/components/ui/Button';
import { Badge, EmptyState, Skeleton } from '@/components/ui/Feedback';
import { Field, Input } from '@/components/ui/Field';
import { PageHeader } from '@/components/ui/Layout';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { cn } from '@/lib/cn';
import { formatBytes, formatRelativeDate } from '@/lib/format';
import { DocumentDownloads } from './DocumentDownloads';
import { ExportPagination } from './ExportPagination';
import { ExportStatus } from './ExportStatus';
import {
  exportTitle,
  FORMATS,
  matchesExport,
  RESUMABLE,
  savedText,
  STATUS,
  TOUCH,
} from './exportText';
import { placeText, QueueNotice } from './QueueNotice';
import { useExportHistory } from './useExportHistory';

function ExportCard({
  item,
  timing,
}: Readonly<{ item: ExportOut; timing: ExportQueue['timing'] }>) {
  const { job } = item;
  const title = exportTitle(item);
  const status = STATUS[job.status];
  const finished = job.status === 'succeeded';
  const stopped = RESUMABLE.has(job.status); // their status says what is saved
  const facts = [
    FORMATS[item.format].name,
    formatRelativeDate(job.createdAt),
    item.queuePosition ? placeText(item.queuePosition) : null,
    isJobActive(job) ? savedText(item.savedSentences, item.sentences) : null,
    `${formatBytes(item.workingBytes)} on disk`,
  ].filter(Boolean);
  return (
    <li className="rounded-[var(--radius-lg)] border border-line bg-surface p-4 shadow-soft">
      <article aria-label={title}>
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 font-medium break-words">{title}</h3>
          <Badge tone={status.tone} className="mt-0.5">
            {status.label}
          </Badge>
        </div>
        <p className="mt-0.5 text-[13px] text-muted">{facts.join(' · ')}</p>
        {stopped && item.stale ? (
          <p className="mt-2 text-sm text-muted">
            Not resumed since {formatRelativeDate(job.updatedAt)}. Its saved sentences take{' '}
            {formatBytes(item.workingBytes)} on this computer: resume it to finish, or cancel it
            {onThisComputer() ? '' : ' on the computer'} to free the space.
          </p>
        ) : null}
        <div className="mt-3">
          <ExportStatus
            job={job}
            timing={timing}
            saved={stopped ? item : undefined}
            deletable
            removed={finished && item.workingBytes === 0}
          />
        </div>
      </article>
    </li>
  );
}

function Group({
  id,
  title,
  description,
  items,
  timing,
}: Readonly<{
  id: string;
  title: string;
  description?: string | undefined;
  items: readonly ExportOut[];
  timing?: ExportQueue['timing'];
}>) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
      <div>
        <h2 id={`${id}-title`} className="text-base font-semibold tracking-tight">
          {title}
        </h2>
        {description ? <p className="mt-0.5 text-sm text-muted">{description}</p> : null}
      </div>
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <ExportCard
            key={item.job.id}
            item={item}
            timing={item.job.status === 'running' ? timing : null}
          />
        ))}
      </ul>
    </section>
  );
}

/** The export being made first, then those waiting, in the order they will start. */
function inLine(item: ExportOut): number {
  return item.job.status === 'running' ? 0 : (item.queuePosition ?? Number.MAX_SAFE_INTEGER);
}

function ExportEmpty({ matching }: Readonly<{ matching: boolean }>) {
  if (matching) {
    return (
      <EmptyState icon={<Search size={24} />} title="No matching exports">
        Try a different title, file name, format, or status.
      </EmptyState>
    );
  }
  return (
    <section
      aria-labelledby="empty-exports-heading"
      className="grid gap-5 rounded-[var(--radius-lg)] border border-line bg-surface p-4 shadow-soft sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-[var(--radius-md)] bg-accent-soft text-accent-text">
          <BookHeadphones size={22} aria-hidden="true" />
        </span>
        <div>
          <h2 id="empty-exports-heading" className="text-lg font-semibold tracking-tight">
            No audio exports yet
          </h2>
          <p className="mt-1 text-sm text-muted">
            Open a document from your library and choose Export audio in the player. Your exports
            will appear here.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link to="/library" className={buttonClasses('primary', 'md', TOUCH)}>
          Go to your library
        </Link>
        <Link to="/help/audiobook-exports" className={buttonClasses('secondary', 'md', TOUCH)}>
          <CircleHelp size={16} aria-hidden="true" />
          Export guide
        </Link>
      </div>
      <dl className="grid gap-2 rounded-[var(--radius-md)] bg-surface-2 p-3 sm:grid-cols-2 sm:gap-x-5 sm:gap-y-3">
        {Object.values(FORMATS).map(({ name, hint }) => (
          <div key={name}>
            <dt className="text-sm font-medium">{name}</dt>
            <dd className="text-[13px] leading-snug text-muted">{hint}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function AudioExports() {
  const recent = useExports();
  const running = (recent.data ?? [])
    .filter((item) => isJobActive(item.job))
    .sort((a, b) => inLine(a) - inLine(b));
  const queue = useExportQueue(running.length > 0);
  const activeIds = running
    .map(({ job }) => job.id)
    .sort((first, second) => first.localeCompare(second))
    .join(',');
  const history = useExportHistory(activeIds);
  const terms = history.query.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean);
  const activeMatches = running.filter((item) => matchesExport(item, terms));
  const problem = recent.error ?? history.error;
  const loading = recent.isPending || history.loading;
  const empty = !loading && !problem && history.items.length === 0 && activeMatches.length === 0;
  const showSearch =
    history.search.length > 0 || history.total > 0 || (recent.data?.length ?? 0) > 0;
  const slower = running.length > 0 && queue.data?.voiceJobRunning;
  return (
    <>
      {problem ? <FailureBanner error={problem} /> : null}
      <QueueNotice queue={queue.data} />
      {showSearch ? (
        <Field className="mb-6 max-w-md" label="Search exports">
          {({ id }) => (
            <Input
              id={id}
              type="search"
              maxLength={160}
              className="max-sm:h-11"
              placeholder="Search by title, file name, format, or status"
              value={history.search}
              onChange={(event) => history.updateSearch(event.target.value)}
            />
          )}
        </Field>
      ) : null}
      {empty ? <ExportEmpty matching={Boolean(history.query)} /> : null}
      <div className="flex min-h-32 flex-col gap-8 empty:hidden" aria-busy={loading}>
        {loading ? <Skeleton className="h-32" /> : null}
        <Group
          id="stopped"
          title="Ready to resume"
          description="Continue a paused, interrupted, or failed export from the sentences already saved."
          items={history.items.filter(({ job }) => RESUMABLE.has(job.status))}
        />
        <Group
          id="running"
          title="In progress"
          description={
            slower
              ? 'Voice Studio or Voice Designer is running a job. Exports may take longer until it finishes.'
              : undefined
          }
          items={activeMatches}
          timing={queue.data?.timing}
        />
        <Group
          id="earlier"
          title="Earlier"
          items={history.items.filter(({ job }) => !RESUMABLE.has(job.status))}
        />
      </div>
      {history.pages > 1 ? (
        <ExportPagination
          label="Export history pages"
          page={history.current}
          total={history.pages}
          changePage={history.setPage}
        />
      ) : null}
    </>
  );
}

const TABS = [
  { id: 'audio', to: '/exports', label: 'Audiobooks' },
  { id: 'documents', to: '/exports?view=documents', label: 'Documents' },
] as const;

export default function ExportsPage() {
  const [params] = useSearchParams();
  const view = params.get('view') === 'documents' ? 'documents' : 'audio';
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-8 sm:py-10">
      <PageHeader
        title="Exports"
        description="Find audiobooks, read-along exports, and document downloads."
      />
      <nav aria-label="Export sections" className="mb-6 flex gap-1 border-b border-line">
        {TABS.map(({ id, to, label }) => (
          <Link
            key={id}
            to={to}
            aria-current={id === view ? 'page' : undefined}
            className={cn(
              '-mb-px border-b-2 px-3 py-2.5 text-sm font-medium transition-colors max-sm:min-h-11',
              id === view
                ? 'border-accent text-accent-text'
                : 'border-transparent text-muted hover:text-text',
            )}
          >
            {label}
          </Link>
        ))}
      </nav>
      {view === 'audio' ? <AudioExports /> : <DocumentDownloads onHost={onThisComputer()} />}
    </div>
  );
}

// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Find documents TTSNative prepared for download on this computer.
 * Scope: Recent metadata, search and paging, and the link back to the current document.
 * Does NOT belong: Preparing files, recording downloads, or opening the system print dialog.
 */
import { useQuery } from '@tanstack/react-query';
import { FileText, Printer, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, describeError } from '@/api/client';
import { exportKeys } from '@/api/exportQueries';
import type { DocumentExportEntry } from '@/api/types';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Badge, Banner, EmptyState, Skeleton } from '@/components/ui/Feedback';
import { Field, Input } from '@/components/ui/Field';
import { ExportPagination } from './ExportPagination';
import { TOUCH } from './exportText';

const FORMATS = {
  original: 'Original file',
  docx: 'Word (.docx)',
  txt: 'Plain text (.txt)',
  markdown: 'Markdown (.md)',
  html: 'HTML (.html)',
} satisfies Record<DocumentExportEntry['format'], string>;

const PAGE_SIZE = 10;

function DocumentDownloadRow({ entry }: Readonly<{ entry: DocumentExportEntry }>) {
  return (
    <li>
      <article
        aria-label={entry.title}
        className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
      >
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-md)] bg-accent-soft text-accent-text"
        >
          <FileText size={17} />
        </span>
        <div className="min-w-0 flex-[1_1_55%]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-sm font-semibold wrap-anywhere">{entry.title}</h3>
            <Badge>{FORMATS[entry.format]}</Badge>
          </div>
          <p className="mt-1 text-[13px] leading-snug wrap-anywhere text-muted">
            {entry.fileName} ·{' '}
            <time dateTime={entry.createdAt}>
              {new Date(entry.createdAt).toLocaleString(undefined, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </time>
          </p>
        </div>
        <Link to={`/read/${entry.documentId}`} className={buttonClasses('secondary', 'sm', TOUCH)}>
          Open document
        </Link>
      </article>
    </li>
  );
}

function NoDocumentDownloads({ searching }: Readonly<{ searching: boolean }>) {
  if (searching) {
    return (
      <EmptyState icon={<Search size={24} aria-hidden="true" />} title="No matching downloads">
        Try a different title, file name, or format.
      </EmptyState>
    );
  }
  return (
    <EmptyState
      icon={<FileText size={24} aria-hidden="true" />}
      title="No document downloads yet"
      className="rounded-[var(--radius-lg)] border border-line bg-surface"
      actions={
        <Link to="/library" className={buttonClasses('primary', 'md', TOUCH)}>
          Go to your library
        </Link>
      }
    >
      Open a document in your library and choose Export document to download Word, plain text,
      Markdown, HTML, or the original imported file when available.
    </EmptyState>
  );
}

function DownloadHistory() {
  const history = useQuery({
    queryKey: exportKeys.documentHistory,
    queryFn: ({ signal }) =>
      api<DocumentExportEntry[]>('/api/exports/document-history', { signal }),
  });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const terms = search.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean);
  const entries = history.data ?? [];
  const matches = entries.filter((entry) => {
    const text = `${entry.title} ${entry.fileName} ${FORMATS[entry.format]}`
      .normalize('NFC')
      .toLowerCase();
    return terms.every((term) => text.includes(term));
  });
  const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  if (current !== page) setPage(current);

  if (history.isPending) return <Skeleton className="h-32" />;
  if (history.isError) {
    return (
      <Banner tone="error" action={<Button onClick={() => void history.refetch()}>Retry</Button>}>
        {describeError(history.error)}
      </Banner>
    );
  }

  return (
    <>
      {entries.length || search ? (
        <Field className="mb-4 max-w-md" label="Search document downloads">
          {({ id }) => (
            <Input
              id={id}
              type="search"
              maxLength={160}
              className="max-sm:h-11"
              placeholder="Search by title, file name, or format"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
              }}
            />
          )}
        </Field>
      ) : null}
      {matches.length ? (
        <ul className="divide-y divide-line rounded-[var(--radius-lg)] border border-line bg-surface shadow-soft">
          {matches.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map((entry) => (
            <DocumentDownloadRow key={entry.id} entry={entry} />
          ))}
        </ul>
      ) : (
        <NoDocumentDownloads searching={terms.length > 0} />
      )}
      {pages > 1 ? (
        <ExportPagination
          label="Document download pages"
          page={current}
          total={pages}
          changePage={setPage}
        />
      ) : null}
    </>
  );
}

export function DocumentDownloads({ onHost }: Readonly<{ onHost: boolean }>) {
  return (
    <section aria-labelledby="document-downloads-heading">
      <h2 id="document-downloads-heading" className="text-base font-semibold tracking-tight">
        Document downloads
      </h2>
      {onHost ? (
        <>
          <p className="mt-1 mb-5 text-sm text-muted">
            Find files TTSNative recently prepared for download. Open a document to export it again.
          </p>
          <DownloadHistory />
          <p className="mt-5 flex items-start gap-2 text-sm text-muted">
            <Printer size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span>
              To make a PDF, choose <strong>PDF through print</strong> when exporting a document.
              Your system print dialog handles saving and choosing its location.
            </span>
          </p>
        </>
      ) : (
        <Banner className="mt-3">
          Open TTSNative on the host computer to export documents and view their download history.
        </Banner>
      )}
    </section>
  );
}

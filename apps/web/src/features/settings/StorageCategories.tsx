// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Group local storage by what users can inspect or manage.
 * Scope: Category navigation, paginated usage and row-level action selection.
 * Does NOT belong: Confirmation, sending mutations or computing disk usage.
 */
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { api, describeError } from '@/api/client';
import type { StorageCategory, StorageItem, StorageOverview, StoragePage } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Select } from '@/components/ui/Field';
import { formatBytes, pluralize } from '@/lib/format';
import { storageUrl, type StorageAction } from './StorageActions';
import { StorageBackupCopies, StorageMedia } from './StorageManagedItems';

const PAGE_SIZE = 30;
const groups: ReadonlyArray<{ name: string; categories: readonly StorageCategory[] }> = [
  { name: 'Your library', categories: ['originals', 'reading_text', 'edits', 'books'] },
  { name: 'Audio and exports', categories: ['audio', 'exports', 'temporary', 'media'] },
  { name: 'Voices and models', categories: ['models', 'engines', 'recordings', 'voices'] },
  { name: 'Application data', categories: ['backups', 'other'] },
];

const labels: Record<StorageCategory, [string, string, string?]> = {
  originals: [
    'Original imported files',
    'Source files retained in the library database, including EPUB originals.',
  ],
  reading_text: [
    'Extracted reading text',
    'Text stored in the library database for reading, searching and narration.',
  ],
  edits: [
    'Edit history',
    'Saved revisions stay with their document. Open a document to review its history.',
  ],
  audio: [
    'Audio cache',
    'Generated narration across the library. Clips can be recreated during playback.',
  ],
  exports: ['Completed exports', 'Finished files saved by TTSNative.', '/exports'],
  temporary: [
    'Incomplete exports',
    'Saved sentences are kept for resuming. You can remove abandoned scratch files.',
    '/exports',
  ],
  models: ['Voice models', 'Installed voice packs and models.', '/settings#engines'],
  engines: [
    'Optional engine dependencies',
    'Local engine runtimes and dependencies.',
    '/settings#engines',
  ],
  recordings: ['Voice Studio recordings', 'Original takes and voice references.', '/studio'],
  voices: ['Custom voices', 'Saved voice profiles, expression styles and tuning files.', '/voices'],
  books: [
    'On-demand book downloads',
    'Removable cached EPUBs. Some installations come with these book files. Retained library EPUBs appear under Original imported files.',
    '/settings#included-books',
  ],
  media: [
    'Imported music and sound effects',
    'Managed copies and recent upload activity.',
    '/settings#music-effects',
  ],
  backups: ['Portable backup copies', 'Local library backup ZIPs.'],
  other: [
    'Other application data',
    'Reading progress, bookmarks and other personalization, database indexes, reusable database space and other local files.',
  ],
};

type Actions = Readonly<{ request: (action: StorageAction) => void; busy: boolean }>;
type GroupRow = StorageOverview['categories'][number];

function Disclosure({
  name,
  summary,
  expanded,
  toggle,
  children,
}: Readonly<{
  name: string;
  summary: string;
  expanded: boolean;
  toggle: () => void;
  children: ReactNode;
}>) {
  return (
    <li>
      <button
        className="group flex min-h-12 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[var(--radius-md)] px-3 py-2 text-left hover:bg-surface-2 focus-visible:outline-2"
        aria-expanded={expanded}
        onClick={toggle}
      >
        <span className="flex items-center gap-2 font-medium">
          <ChevronRight
            size={15}
            aria-hidden="true"
            className="shrink-0 text-muted group-aria-expanded:rotate-90"
          />
          {name}
        </span>
        <span className="pl-5 text-xs text-muted tabular-nums sm:pl-0">{summary}</span>
      </button>
      {expanded ? (
        <div className="grid gap-3 border-t border-line px-3 pt-3 pb-4">{children}</div>
      ) : null}
    </li>
  );
}

function ItemRow({
  item,
  category,
  request,
  busy,
}: Actions & Readonly<{ item: StorageItem; category: StorageCategory }>) {
  const document = category === 'originals' || category === 'edits' || category === 'reading_text';
  const deletionLabel = item.bundledWorkId ? 'Remove from library' : 'Delete document';
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0 [overflow-wrap:anywhere]">
        {document ? (
          <Link className="font-medium text-accent-text underline" to={'/read/' + item.id}>
            {item.name}
          </Link>
        ) : (
          <span className="font-medium">{item.name}</span>
        )}
        <div className="text-xs text-muted">
          {formatBytes(item.bytes)}
          {item.touched ? ' · ' + new Date(item.touched).toLocaleString() : ''}
        </div>
      </div>
      {item.removable ? (
        <Button
          size="sm"
          disabled={busy}
          aria-label={`Remove ${item.name}`}
          onClick={() => request({ kind: 'item', category, item })}
        >
          Remove
        </Button>
      ) : null}
      {category === 'originals' ? (
        <Button
          size="sm"
          disabled={busy}
          aria-label={
            item.bundledWorkId ? `Remove ${item.name} from library` : `Delete ${item.name}`
          }
          onClick={() => request({ kind: 'document', item })}
        >
          {deletionLabel}
        </Button>
      ) : null}
    </li>
  );
}

function ItemList({ category, request, busy }: Actions & Readonly<{ category: StorageCategory }>) {
  const [offset, setOffset] = useState(0);
  const [sort, setSort] = useState('size');
  const query = useQuery({
    queryKey: ['storage', category, sort, offset],
    queryFn: ({ signal }) =>
      api<StoragePage>(`${storageUrl}/${category}/items`, {
        query: { sort, offset, limit: PAGE_SIZE },
        signal,
      }),
  });
  const data = query.data;
  return (
    <>
      <Field label="Sort items" className="w-full sm:max-w-64">
        {({ id }) => (
          <Select
            id={id}
            value={sort}
            onChange={(event) => {
              setSort(event.target.value);
              setOffset(0);
            }}
          >
            <option value="size">Largest first</option>
            <option value="recent">Most recently used or modified</option>
          </Select>
        )}
      </Field>
      {query.isPending ? <StatusRegion>Loading items…</StatusRegion> : null}
      {query.isError ? (
        <Banner tone="error" action={<Button onClick={() => void query.refetch()}>Retry</Button>}>
          {describeError(query.error)}
        </Banner>
      ) : null}
      {data ? (
        <>
          <ul className="max-h-72 divide-y divide-line overflow-auto">
            {data.items.map((item) => (
              <ItemRow
                key={item.id}
                item={item}
                category={category}
                request={request}
                busy={busy}
              />
            ))}
          </ul>
          {data.items.length === 0 ? <p className="text-muted">No items on this page.</p> : null}
          {offset > 0 || data.total > PAGE_SIZE ? (
            <div className="flex items-center gap-2">
              <Button disabled={!offset} onClick={() => setOffset(offset - PAGE_SIZE)}>
                Previous
              </Button>
              <Button
                disabled={offset + PAGE_SIZE >= data.total}
                onClick={() => setOffset(offset + PAGE_SIZE)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </>
  );
}

function CategoryItems({ row, request, busy }: Actions & Readonly<{ row: GroupRow }>) {
  const { category, count, bytes } = row;
  if (category === 'backups') return <StorageBackupCopies request={request} busy={busy} />;
  const [label, description, manage] = labels[category];
  return (
    <section aria-label={label + ' details'} className="grid gap-2">
      <p className="text-muted">{description}</p>
      {manage ? (
        <Link className="w-fit text-accent-text underline" to={manage}>
          {category === 'media' ? 'Open Music & sound effects' : `Manage ${label.toLowerCase()}`}
        </Link>
      ) : null}
      {category === 'books' && count ? (
        <Button
          className="justify-self-start"
          size="sm"
          disabled={busy}
          onClick={() => request({ kind: 'books', bytes })}
        >
          Remove book downloads
        </Button>
      ) : null}
      {category === 'media' ? (
        <StorageMedia request={request} busy={busy} />
      ) : (
        <ItemList category={category} request={request} busy={busy} />
      )}
    </section>
  );
}

export function StorageCategories({
  data,
  request,
  busy,
}: Actions & Readonly<{ data: StorageOverview }>) {
  const [category, setCategory] = useState<StorageCategory | null>(null);
  const toggle = (next: StorageCategory) => setCategory(category === next ? null : next);
  return (
    <div className="grid gap-4">
      <h3 className="font-semibold">Storage by category</h3>
      {data.unreadable ? (
        <Banner tone="warning">Some files could not be measured. Sizes shown are partial.</Banner>
      ) : null}
      {groups.map((group) => {
        const rows = data.categories.filter((row) => group.categories.includes(row.category));
        return rows.length ? (
          <section key={group.name} aria-label={group.name}>
            <h4 className="mb-1 text-xs font-semibold text-muted">{group.name}</h4>
            <ul className="divide-y divide-line rounded-[var(--radius-md)] border border-line">
              {rows.map((row) => (
                <Disclosure
                  key={row.category}
                  name={labels[row.category][0]}
                  summary={`${pluralize(row.count, 'item')} · ${formatBytes(row.bytes)}`}
                  expanded={category === row.category}
                  toggle={() => toggle(row.category)}
                >
                  <CategoryItems row={row} request={request} busy={busy} />
                </Disclosure>
              ))}
            </ul>
          </section>
        ) : null;
      })}
    </div>
  );
}

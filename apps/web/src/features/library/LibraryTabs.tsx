// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: The two faces of the library: your documents, and the books that come with the app.
 * Scope: A pair of links styled as tabs, marking the current one, shown under both pages' headers so
 *   the main navigation keeps its five items.
 * Does NOT belong: The pages themselves (LibraryPage, ExplorePage).
 */
import { Link } from 'react-router';
import { useIncludedBooks } from '@/api/catalogQueries';
import { cn } from '@/lib/cn';

const TABS = [
  { id: 'library', to: '/library', label: 'My library' },
  { id: 'explore', to: '/explore', label: 'Explore included books' },
] as const;

export function LibraryTabs({ current }: Readonly<{ current: 'library' | 'explore' }>) {
  const books = useIncludedBooks();
  if (!books.data?.enabled) return null;
  return (
    <nav aria-label="Library sections" className="mb-5 border-b border-line pb-3">
      <div className="flex w-fit max-w-full flex-wrap gap-1 rounded-[var(--radius-md)] border border-line bg-surface p-1">
        {TABS.map((tab) => (
          <Link
            key={tab.id}
            to={tab.to}
            aria-current={tab.id === current ? 'page' : undefined}
            className={cn(
              'rounded-[var(--radius-sm)] px-2.5 py-2 text-sm font-medium transition-colors sm:px-3',
              tab.id === current
                ? 'bg-accent-soft text-accent-text'
                : 'text-muted hover:bg-surface-2 hover:text-text',
            )}
          >
            {tab.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Table of contents for chapters, sections or pages.
 * Scope: Lists sections with the one being viewed and the one being spoken marked, and filters
 *   long contents lists by title. Jumping to a section moves the playback position there.
 * Does NOT belong: Section text (DocumentText).
 */
import { Volume2 } from 'lucide-react';
import { useState } from 'react';
import type { SectionOut } from '@/api/types';
import { StatusRegion } from '@/components/ui/Feedback';
import { Input } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import { pluralize } from '@/lib/format';

const FILTER_MIN_SECTIONS = 20;

interface SectionNavProps {
  sections: readonly SectionOut[];
  viewed: number;
  speaking: number | null;
  onSelect: (section: SectionOut) => void;
}

export function SectionNav({ sections, viewed, speaking, onSelect }: Readonly<SectionNavProps>) {
  const [filter, setFilter] = useState('');
  const query = filter.trim().replace(/\s+/g, ' ').toLowerCase();
  const matches = query
    ? sections.filter(({ title }) => title.toLowerCase().includes(query))
    : sections;
  const ordinalWidth = `max(1.25rem, ${String(sections.length).length}ch)`;
  return (
    <nav aria-label="Contents">
      {sections.length >= FILTER_MIN_SECTIONS ? (
        <div className="sticky top-0 z-10 rounded-[var(--radius-md)] bg-panel pb-1">
          <Input
            type="search"
            aria-label="Filter sections"
            placeholder="Filter sections"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
          <StatusRegion className={cn(query && 'px-2.5 pt-1 text-xs text-muted')}>
            {query && `${pluralize(matches.length, 'matching section')}`}
          </StatusRegion>
        </div>
      ) : null}
      <ol className="flex flex-col gap-0.5">
        {matches.map((section) => (
          <li key={section.index}>
            <button
              type="button"
              onClick={() => onSelect(section)}
              aria-current={section.index === viewed ? 'location' : undefined}
              className={cn(
                'flex w-full items-start gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-left text-[13px] leading-snug transition-colors',
                section.index === viewed
                  ? 'bg-accent-soft font-medium text-accent-text'
                  : 'text-muted hover:bg-surface-2 hover:text-text',
              )}
            >
              <span
                className="shrink-0 text-right text-xs whitespace-nowrap tabular-nums opacity-70"
                style={{ minWidth: ordinalWidth }}
              >
                {section.index + 1}
              </span>
              <span className="line-clamp-2 flex-1">{section.title}</span>
              {section.index === speaking ? (
                <Volume2
                  size={14}
                  className="mt-0.5 shrink-0 text-accent-text"
                  aria-label="Now playing"
                />
              ) : null}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

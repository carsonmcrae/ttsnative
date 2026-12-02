// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Page navigation for export history lists.
 * Scope: Previous and next controls and an accessible page announcement.
 * Does NOT belong: Filtering, querying or rendering the history rows.
 */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { StatusRegion } from '@/components/ui/Feedback';
import { TOUCH } from './exportText';

export function ExportPagination({
  label,
  page,
  total,
  changePage,
}: Readonly<{
  label: string;
  page: number;
  total: number;
  changePage: (page: number) => void;
}>) {
  return (
    <nav aria-label={label} className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <StatusRegion className="text-sm text-muted">
        Page {page + 1} of {total}
      </StatusRegion>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          className={TOUCH}
          icon={<ChevronLeft size={15} />}
          disabled={page === 0}
          onClick={() => changePage(page - 1)}
        >
          Previous page
        </Button>
        <Button
          size="sm"
          className={TOUCH}
          disabled={page === total - 1}
          onClick={() => changePage(page + 1)}
        >
          Next page <ChevronRight size={15} />
        </Button>
      </div>
    </nav>
  );
}

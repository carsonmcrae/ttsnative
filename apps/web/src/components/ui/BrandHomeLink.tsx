// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Link the TTSNative brand mark to the library home.
 * Scope: Sidebar wordmark and compact icon-only presentation.
 * Does NOT belong: Layout state or navigation side effects owned by callers.
 */
import type { MouseEventHandler } from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/cn';

export function BrandHomeLink({
  iconOnly = false,
  className,
  onClick,
}: Readonly<{
  iconOnly?: boolean;
  className?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
}>) {
  return (
    <Link
      to="/library"
      aria-label="TTSNative Home"
      title="Library home"
      className={cn(
        'rounded-md focus-visible:outline-2 focus-visible:outline-accent',
        iconOnly
          ? 'grid size-[44px] shrink-0 place-items-center hover:bg-surface-2'
          : 'flex min-w-0 items-center gap-2.5',
        className,
      )}
      onClick={onClick}
    >
      <img src="/favicon.svg" alt="" className={iconOnly ? 'size-6 shrink-0' : 'size-8 shrink-0'} />
      {iconOnly ? null : (
        <span className="truncate text-[15px] font-bold tracking-tight group-data-[collapsed=true]:sr-only">
          TTS<span className="text-accent-text">Native</span>
        </span>
      )}
    </Link>
  );
}

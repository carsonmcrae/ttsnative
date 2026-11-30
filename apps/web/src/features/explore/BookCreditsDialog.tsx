// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Show the text, image and copyright credits for the books included with TTSNative.
 * Scope: The overview and one expandable section per book, with the edition's source and
 *   transcription links, contributors, cover credits, and rights.
 * Does NOT belong: Catalog generation (scripts/library/build_catalog.py) or opening a book.
 */
import { useCatalogCredits } from '@/api/catalogQueries';
import { describeError } from '@/api/client';
import { Dialog } from '@/components/ui/Dialog';
import { Banner, Skeleton } from '@/components/ui/Feedback';
import { WebLink } from '@/components/ui/WebLink';

/** The generated catalog puts a single source URL on a credit line. Keep it clickable. */
function CreditText({ text }: Readonly<{ text: string }>) {
  const link = /https?:\/\/\S+/.exec(text);
  if (!link) return text;
  const [url] = link;
  return (
    <>
      {text.slice(0, link.index)}
      <WebLink href={url} className="break-all">
        {url}
      </WebLink>
      {text.slice(link.index + url.length)}
    </>
  );
}

function BookCredits({ section }: Readonly<{ section: string }>) {
  const heading = section.split(/\r?\n/, 1).join('');
  const facts = Array.from(section.matchAll(/^- ([^:\r\n]+): ([^\r\n]+)/gm), (match) => ({
    label: match[1] as string,
    value: match[2] as string,
  }));
  return (
    <details className="rounded-[var(--radius-lg)] border border-line bg-surface">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold marker:text-accent-text">
        {heading}
      </summary>
      <dl className="grid gap-3 border-t border-line px-4 py-3 text-[13px] leading-relaxed">
        {facts.map(({ label, value }) => (
          <div
            key={`${label}: ${value}`}
            className="grid gap-x-4 gap-y-1 sm:grid-cols-[7rem_minmax(0,1fr)]"
          >
            <dt className="font-medium">{label}</dt>
            <dd className="text-muted">
              <CreditText text={value} />
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

export function BookCreditsDialog({
  open,
  onOpenChange,
}: Readonly<{ open: boolean; onOpenChange: (open: boolean) => void }>) {
  const credits = useCatalogCredits(open);
  const [overview = '', ...books] = credits.data?.split(/^## /m) ?? [];
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Where these books come from"
      description="Edition, cover and copyright information for the books included with TTSNative."
      size="xl"
    >
      {credits.isPending ? <Skeleton className="h-40" /> : null}
      {credits.isError ? <Banner tone="error">{describeError(credits.error)}</Banner> : null}
      {credits.data ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-muted">
            {overview.replace(/^# [^\r\n]+\r?\n/, '').trim()}
          </p>
          <section className="grid gap-2" aria-label="Book credits">
            {books.map((section) => (
              <BookCredits key={section} section={section} />
            ))}
          </section>
        </div>
      ) : null}
    </Dialog>
  );
}

// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Present TTSNative’s offline Help & Tutorials.
 * Scope: Search results, article routes, related guides and the walkthrough restart link.
 * Does NOT belong: Search indexing and guide overlays.
 */
import { ArrowLeft, ArrowRight, BookOpen, Focus } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { buttonClasses } from '@/components/ui/Button';
import { StatusRegion } from '@/components/ui/Feedback';
import { Field, Input } from '@/components/ui/Field';
import { PageHeader } from '@/components/ui/Layout';
import { appVersion } from '@/lib/version';
import { baseVersion } from '@/lib/releaseHistory';
import { pluralize } from '@/lib/format';
import {
  GUIDE_TARGETS,
  guidePath,
  HELP_ARTICLES,
  HELP_REVISION,
  helpArticlePath,
  searchHelpArticles,
} from './articles';
import { GuideMedia } from './GuideMedia';
import { RestartWalkthrough } from './WalkthroughCard';

interface ArticleLinkProps {
  id: string;
  children: string;
}

function ArticleLink({ id, children }: Readonly<ArticleLinkProps>) {
  return (
    <Link
      className="font-medium text-accent-text underline-offset-4 hover:underline"
      to={helpArticlePath(id)}
    >
      {children}
    </Link>
  );
}

function HelpIndex() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const articles = searchHelpArticles(query);
  return (
    <>
      <PageHeader
        title="Help & Tutorials"
        description="Find an answer or follow a guide inside TTSNative. Help is available offline."
        actions={<RestartWalkthrough />}
      />
      <div className="max-w-xl">
        <Field label="Search help">
          {({ id }) => (
            <Input
              id={id}
              type="search"
              placeholder="Try dialogue tags, scanned PDF, or export"
              value={query}
              maxLength={160}
              onChange={(event) => {
                const value = event.target.value;
                setParams(value ? { q: value } : {}, { replace: true });
              }}
            />
          )}
        </Field>
      </div>
      <StatusRegion className="mt-4 text-sm text-muted">
        {articles.length === 0
          ? 'No guides match this search.'
          : pluralize(articles.length, 'guide')}
      </StatusRegion>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {articles.map(({ id, title, summary }) => (
          <li key={id} className="rounded-[var(--radius-lg)] border border-line bg-surface">
            <Link
              className="group flex h-full gap-3 rounded-[var(--radius-lg)] p-4 hover:bg-surface-2"
              to={{ pathname: helpArticlePath(id), search: params.toString() }}
            >
              <BookOpen className="mt-0.5 shrink-0 text-accent-text" size={18} aria-hidden="true" />
              <div className="flex-1">
                <h2 className="font-semibold">{title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">{summary}</p>
              </div>
              <ArrowRight
                className="shrink-0 text-muted group-hover:text-accent-text"
                size={17}
                aria-hidden="true"
              />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
function HelpDetail({ articleId }: Readonly<{ articleId: string }>) {
  const [params] = useSearchParams();
  const article = HELP_ARTICLES.find(({ id }) => id === articleId);
  return (
    <>
      <Link
        className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-accent-text hover:underline"
        to={{ pathname: '/help', search: params.toString() }}
      >
        <ArrowLeft size={17} aria-hidden="true" /> All guides
      </Link>
      {article ? (
        <article className="max-w-3xl">
          <PageHeader title={article.title} description={article.summary} />
          <GuideMedia media={article.media} />
          <ol className="list-decimal space-y-4 pl-6 text-sm leading-relaxed marker:font-semibold marker:text-accent-text">
            {article.steps.map((step) => (
              <li className="pl-2" key={step}>
                {step}
              </li>
            ))}
          </ol>
          {article.example && (
            <section
              aria-label="Example"
              className="mt-6 rounded-[var(--radius-lg)] border border-line bg-surface p-4"
            >
              <h2 className="font-semibold">Example</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">{article.example}</p>
            </section>
          )}
          <section aria-label="Troubleshooting" className="mt-6 space-y-2">
            <h2 className="font-semibold">Troubleshooting</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
              {article.troubleshooting.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </section>
          <Link className={buttonClasses('secondary', 'md', 'mt-6')} to={guidePath(article.target)}>
            <Focus size={17} aria-hidden="true" /> Show me in the app
          </Link>
          <p className="mt-2 text-sm text-muted">
            Highlights {GUIDE_TARGETS[article.target].label}.
          </p>
          <section aria-label="Related guides" className="mt-6 space-y-2 border-t border-line pt-4">
            <h2 className="font-semibold">Related guides</h2>
            <ul className="space-y-2 text-sm">
              {HELP_ARTICLES.filter(({ id }) => article.related.includes(id)).map(
                ({ id, title }) => (
                  <li key={id}>
                    <ArticleLink id={id}>{title}</ArticleLink>
                  </li>
                ),
              )}
            </ul>
          </section>
        </article>
      ) : (
        <PageHeader
          title="Guide not found"
          description="Browse all guides to find what you need."
        />
      )}
    </>
  );
}

export default function HelpPage() {
  const { articleId } = useParams();
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    content.current?.focus({ preventScroll: true });
    content.current?.scrollIntoView({ block: 'start' });
  }, [articleId]);
  return (
    <div
      ref={content}
      role="region"
      aria-label="Help content"
      tabIndex={-1}
      className="mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-10"
    >
      {articleId ? <HelpDetail articleId={articleId} /> : <HelpIndex />}
      <p className="mt-8 border-t border-line pt-4 text-xs text-muted">
        Help for TTSNative {baseVersion(appVersion())} · Revision {HELP_REVISION}
      </p>
    </div>
  );
}

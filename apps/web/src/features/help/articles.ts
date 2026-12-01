// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Versioned, offline help for the reader and its most common workflows.
 * Scope: Stable article IDs, searchable terms, original examples, and the controls used by live guides.
 * Does NOT belong: Navigation side effects, model installation, or tutorial progress.
 */

import content from './article-content.json' with { type: 'json' };

export const HELP_REVISION = 2;
export interface GuideTarget {
  route: string;
  selector: string;
  label: string;
}

export const GUIDE_TARGETS = {
  uploads: { route: '/library', selector: 'button', label: 'Upload documents' },
  ocr: { route: '/library', selector: 'button', label: 'Review a scanned PDF' },
  voices: { route: '/voices', selector: 'label', label: 'Search voices' },
  studio: { route: '/studio', selector: 'h1', label: 'Voice Studio' },
  dialogue: {
    route: '/settings#dialogue',
    selector: 'fieldset',
    label: 'Dialogue recognition settings',
  },
  pronunciation: {
    route: '/settings#pronunciation',
    selector: 'fieldset',
    label: 'Pronunciation settings',
  },
  appearance: { route: '/settings#appearance', selector: 'fieldset', label: 'Appearance settings' },
  playback: { route: '/settings#playback', selector: 'fieldset', label: 'Playback settings' },
  exports: { route: '/exports', selector: 'h1', label: 'Exports' },
  books: {
    route: '/settings#included-books',
    selector: 'fieldset',
    label: 'Included books settings',
  },
  phones: { route: '/settings#lan', selector: 'fieldset', label: 'Phones & tablets settings' },
  storage: { route: '/settings#storage', selector: 'fieldset', label: 'Storage settings' },
  backup: {
    route: '/settings#backup-recovery',
    selector: 'fieldset',
    label: 'Backup & recovery settings',
  },
  about: { route: '/settings#about', selector: 'fieldset', label: 'About settings' },
} as const satisfies Record<string, GuideTarget>;

export type GuideId = keyof typeof GUIDE_TARGETS;

export interface HelpMedia {
  id: string;
  alt: string;
  caption: string;
  transcript: readonly string[];
}

interface HelpArticle {
  id: string;
  title: string;
  summary: string;
  terms: string;
  steps: readonly string[];
  target: GuideId;
  example?: string;
  media: HelpMedia;
  troubleshooting: readonly string[];
  related: readonly string[];
}

export const HELP_ARTICLES = content.articles as readonly HelpArticle[];

export function helpArticlePath(id: string): string {
  return '/help/' + encodeURIComponent(id);
}

export function searchHelpArticles(query: string): readonly HelpArticle[] {
  const words = query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  if (!words.length) return HELP_ARTICLES;
  return HELP_ARTICLES.map((article) => {
    const title = article.title.toLowerCase();
    const content = [article.summary, article.terms, article.example, ...article.steps]
      .join(' ')
      .toLowerCase();
    const scores = words.map((word) => (title.includes(word) ? 3 : Number(content.includes(word))));
    return {
      article,
      score: scores.every(Boolean) ? scores.reduce((sum, score) => sum + score, 0) : 0,
    };
  })
    .filter(({ score }) => score > 0)
    .sort((first, second) => second.score - first.score)
    .map(({ article }) => article);
}

export function guidePath(id: GuideId): string {
  const [page, section] = GUIDE_TARGETS[id].route.split('#');
  return page + '?guide=' + id + (section ? '#' + section : '');
}

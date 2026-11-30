// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Show a nonmodal welcome and guided tour.
 * Scope: Step navigation, local help links and the action to restart the tutorial.
 * Does NOT belong: Storing tutorial state or drawing spotlight outlines.
 */
import { BookOpen, CircleHelp } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { Button, buttonClasses } from '@/components/ui/Button';
import { GUIDE_TARGETS, guidePath, helpArticlePath } from './articles';
import { LESSONS, useWalkthrough } from './WalkthroughProvider';

const LESSON_PAGES = new Set(['/library', '/voices', '/studio', '/settings', '/exports']);

export function WalkthroughCard() {
  const { pathname } = useLocation();
  const { index, lesson, started, status, go, skip, finish } = useWalkthrough();
  const onTourPage = pathname === '/library' || (started && LESSON_PAGES.has(pathname));
  if (status !== 'active' || !onTourPage) return null;
  const last = index === LESSONS.length - 1;
  return (
    <section
      aria-label="Getting started"
      className="mx-auto mt-4 w-[calc(100%-2rem)] max-w-5xl rounded-[var(--radius-lg)] border border-line bg-surface p-4 sm:flex sm:items-center sm:justify-between sm:gap-5"
    >
      <div className="min-w-0">
        <div aria-live="polite" className="space-y-1">
          <p className="flex items-center gap-2 text-xs font-medium text-accent-text">
            <CircleHelp size={15} aria-hidden="true" /> Step {index + 1} of {LESSONS.length}
          </p>
          <h2 className="font-semibold">{lesson.title}</h2>
          <p className="text-sm leading-relaxed text-muted">{lesson.description}</p>
        </div>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-accent-text">
          {lesson.guide && (
            <Link className="underline underline-offset-2" to={guidePath(lesson.guide)}>
              Show {GUIDE_TARGETS[lesson.guide].label}
            </Link>
          )}
          {lesson.article && (
            <Link
              className="inline-flex items-center gap-1 underline underline-offset-2"
              to={helpArticlePath(lesson.article)}
            >
              <BookOpen size={14} aria-hidden="true" /> Read guide
            </Link>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-0">
        <Button size="sm" variant="ghost" onClick={skip}>
          Skip
        </Button>
        <Button size="sm" disabled={index === 0} onClick={() => go(-1)}>
          Back
        </Button>
        <Button size="sm" variant="primary" onClick={last ? finish : () => go(1)}>
          {last ? 'Finish' : 'Next'}
        </Button>
      </div>
    </section>
  );
}

export function RestartWalkthrough() {
  const { restart } = useWalkthrough();
  return (
    <Link to="/library" className={buttonClasses('secondary')} onClick={restart}>
      Restart walkthrough
    </Link>
  );
}

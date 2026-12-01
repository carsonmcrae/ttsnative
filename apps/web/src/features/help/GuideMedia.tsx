// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Show an illustrated, captioned walkthrough inside local Help.
 * Scope: Static screenshot and video assets served from this app, with a written transcript.
 * Does NOT belong: Feature instructions or live guide navigation.
 */
import type { HelpMedia } from './articles';

export function GuideMedia({ media }: Readonly<{ media: HelpMedia }>) {
  const base = import.meta.env.BASE_URL + 'tutorials/' + media.id;
  return (
    <section aria-label="Feature demonstration" className="mb-6 space-y-3">
      <h2 className="font-semibold">Watch the walkthrough</h2>
      <figure className="space-y-2">
        <video
          controls
          preload="none"
          poster={base + '.webp'}
          className="aspect-video w-full rounded-lg bg-black"
        >
          <source src={base + '.mp4'} type="video/mp4" />
          <track kind="captions" src={base + '.vtt'} srcLang="en" label="English" default />
        </video>
        <figcaption className="text-sm text-muted">{media.caption}</figcaption>
      </figure>
      <details className="rounded-lg border border-line px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium">Transcript and screenshot</summary>
        <img
          src={base + '.webp'}
          alt={media.alt}
          loading="lazy"
          className="mt-3 w-full rounded-md border border-line"
        />
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-muted">
          {media.transcript.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </details>
    </section>
  );
}

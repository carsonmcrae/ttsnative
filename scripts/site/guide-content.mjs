// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Load the versioned copy for public TTSNative guides.
 * Scope: Published-version text, related guide links, and references to in-app Help.
 * Does NOT belong: Page templates, metadata generation or deployments.
 */
import content from './guide-content.json' with { type: 'json' };

/** @typedef {{ label: string, href: string }} GuideLink */
/**
 * @typedef {{slug: string, title: string, description: string, audience: string, steps: string[],
 *   detail: {heading: string, text: string, source?: GuideLink, since?: string}[], related: string[],
 *   links: GuideLink[], help?: string[], later?: string,
 *   image?: {file: string, alt: string, caption: string}}} PublicGuide
 */

/** @type {PublicGuide[]} */
export const guides = content.articles;

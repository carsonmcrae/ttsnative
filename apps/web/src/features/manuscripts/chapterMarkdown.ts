// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Admit only Markdown that the visual chapter editor can safely represent.
 * Scope: The local Tiptap schema and conservative Markdown conversion before visual editing.
 * Does NOT belong: Changing a chapter's original source when switching views.
 */
import type { JSONContent, MarkdownToken } from '@tiptap/core';
import { Markdown, MarkdownManager } from '@tiptap/markdown';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { StarterKit } from '@tiptap/starter-kit';

const markdownOptions = { gfm: true, breaks: true };
const prose = StarterKit.configure({
  link: false,
  strike: false,
  underline: false,
  trailingNode: false,
});
export const chapterExtensions = [prose, Markdown.configure({ markedOptions: markdownOptions })];
const markdown = new MarkdownManager({ extensions: [prose], markedOptions: markdownOptions });
const safeTokens = new Set([
  'blockquote',
  'br',
  'code',
  'codespan',
  'em',
  'escape',
  'heading',
  'hr',
  'list',
  'list_item',
  'paragraph',
  'space',
  'strong',
  'text',
]);
const serialized = new WeakMap<ProseMirrorNode, string>();

export function visualMarkdown(doc: ProseMirrorNode): string {
  const cached = serialized.get(doc);
  if (cached !== undefined) return cached;
  const source = markdown.serialize(doc.toJSON() as JSONContent);
  serialized.set(doc, source);
  return source;
}

function supportsToken(token: MarkdownToken): boolean {
  return Boolean(
    token.type &&
    safeTokens.has(token.type) &&
    !token.task &&
    token.tokens?.every(supportsToken) !== false &&
    token.items?.every(supportsToken) !== false,
  );
}

export function prepareVisualChapter(source: string): JSONContent | null {
  // Front matter or HTML must never enter a renderer that can reinterpret it as editor markup.
  if (/^\uFEFF?---[ \t]*\r?\n(?:[^\r\n]*\r?\n)*?---[ \t]*(?:\r?\n|$)/u.test(source)) return null;
  try {
    if (!markdown.instance.lexer(source, markdownOptions).every(supportsToken)) return null;
    const parsed = markdown.parse(source);
    const rendered = markdown.serialize(parsed);
    return JSON.stringify(markdown.parse(rendered)) === JSON.stringify(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

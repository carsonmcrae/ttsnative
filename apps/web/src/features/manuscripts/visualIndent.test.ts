// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify visual chapter indentation in real editor transactions.
 * Scope: Hard line breaks, selected prose, formatting marks and list nesting.
 * Does NOT belong: Saving and reopening chapters.
 */
import { Editor } from '@tiptap/core';
import { AllSelection } from '@tiptap/pm/state';
import { afterEach, expect, it } from 'vitest';
import { PROSE_INDENT as tab } from '@/lib/markdownIndent';
import { chapterExtensions } from './chapterMarkdown';
import { indentVisualChapter } from './visualIndent';

const editors: Editor[] = [];
function editor(content: string) {
  const instance = new Editor({ extensions: chapterExtensions, content });
  editors.push(instance);
  return instance;
}
afterEach(() => editors.splice(0).forEach((instance) => instance.destroy()));

it('indents selected prose across blocks and hard breaks, then outdents it', () => {
  const instance = editor('<p>alpha<br>bravo</p><p></p><p>charlie</p>');
  instance.commands.setTextSelection({ from: 3, to: instance.state.doc.content.size - 1 });
  indentVisualChapter(instance, false);
  expect(instance.getHTML()).toBe(`<p>${tab}alpha<br>${tab}bravo</p><p></p><p>${tab}charlie</p>`);
  instance.commands.setTextSelection({ from: 3, to: instance.state.doc.content.size - 1 });
  indentVisualChapter(instance, true);
  expect(instance.getHTML()).toBe('<p>alpha<br>bravo</p><p></p><p>charlie</p>');
});

it('outdents the current hard line without changing its neighbor', () => {
  const instance = editor(`<p>alpha<br>${tab}bravo</p>`);
  instance.commands.setTextSelection(8);
  indentVisualChapter(instance, true);
  expect(instance.getHTML()).toBe('<p>alpha<br>bravo</p>');
  indentVisualChapter(instance, true);
  expect(instance.getHTML()).toBe('<p>alpha<br>bravo</p>');
});

it('indents only the selected hard lines inside a block quote', () => {
  const instance = editor('<blockquote><p>old<br>first<br>last<br>next</p></blockquote>');
  instance.commands.setTextSelection({ from: 7, to: 15 });
  indentVisualChapter(instance, false);
  expect(instance.getHTML()).toBe(
    `<blockquote><p>old<br>${tab}first<br>${tab}last<br>next</p></blockquote>`,
  );
});

it('leaves trailing indentation outside the final bold word', () => {
  const instance = editor('<p><strong>last</strong></p>');
  instance.commands.setTextSelection(5);
  indentVisualChapter(instance, false);
  expect(instance.getHTML()).toBe(`<p><strong>last</strong>${tab}</p>`);
});

it('does not extend a leading bold word onto new indentation', () => {
  const instance = editor('<p><strong>first</strong> rest</p>');
  instance.commands.setTextSelection(1);
  indentVisualChapter(instance, false);
  expect(instance.getHTML()).toBe(`<p>${tab}<strong>first</strong> rest</p>`);
});

it('removes the tab immediately before the caret and preserves leading indentation', () => {
  const instance = editor(`<p>${tab}alpha${tab}bravo</p>`);
  instance.commands.setTextSelection(8);
  indentVisualChapter(instance, true);
  expect(instance.getHTML()).toBe(`<p>${tab}alphabravo</p>`);
});

it('keeps a mark within a run but does not extend it past its edge', () => {
  const instance = editor('<p><strong>bold</strong> plain</p>');
  instance.commands.setTextSelection(2);
  indentVisualChapter(instance, false);
  expect(instance.getHTML()).toBe(`<p><strong>b${tab}old</strong> plain</p>`);
  instance.commands.setTextSelection(6);
  indentVisualChapter(instance, false);
  expect(instance.getHTML()).toBe(`<p><strong>b${tab}old</strong>${tab} plain</p>`);
});

it('nests list items when possible, and leaves an entire-document selection unchanged', () => {
  const instance = editor('<ul><li><p>First</p></li><li><p>Second</p></li></ul>');
  instance.commands.setTextSelection(12);
  indentVisualChapter(instance, false);
  expect(instance.state.doc.firstChild?.firstChild?.lastChild?.type.name).toBe('bulletList');
  indentVisualChapter(instance, true);
  expect(instance.state.doc.firstChild?.childCount).toBe(2);
  instance.view.dispatch(instance.state.tr.setSelection(new AllSelection(instance.state.doc)));
  const original = instance.getJSON();
  indentVisualChapter(instance, false);
  expect(instance.getJSON()).toEqual(original);
});

it('indents prose in the first list item when the list cannot nest it', () => {
  const instance = editor('<ul><li><p>First</p></li><li><p>Second</p></li></ul>');
  instance.commands.setTextSelection(3);
  indentVisualChapter(instance, false);
  expect(instance.getHTML()).toBe(`<ul><li><p>${tab}First</p></li><li><p>Second</p></li></ul>`);
});

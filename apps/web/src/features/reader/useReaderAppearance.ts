// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Resolve the open book's device-local appearance for both Reader modes.
 * Scope: Per-book typography overrides and compatibility with each book's saved indentation.
 * Does NOT belong: Rendering or writing to the source document.
 */
import { saveAppearanceSetting, useAppearanceSetting } from '@/lib/appearanceSetting';
import { useBookReadingLayout, useReadingText } from '@/lib/readingText';

function savedIndentation(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function useParagraphIndent(documentId: string, defaultIndent: boolean) {
  const key = 'ttsnative.reader.indent-paragraphs.' + documentId;
  const override = useAppearanceSetting(key, savedIndentation);
  return {
    enabled: override ?? defaultIndent,
    change: (indent: boolean) => saveAppearanceSetting(key, indent),
    reset: override === undefined ? undefined : () => saveAppearanceSetting(key, null),
  };
}

export function useReaderAppearance(documentId: string) {
  const [deviceText, setDeviceText] = useReadingText();
  const [bookLayout, setBookLayout] = useBookReadingLayout(documentId);
  const readingText = bookLayout ? { ...bookLayout, highlight: deviceText.highlight } : deviceText;
  const indentation = useParagraphIndent(documentId, readingText.indent === 'first-line');
  return { deviceText, setDeviceText, bookLayout, setBookLayout, readingText, indentation };
}

export type ReaderAppearance = ReturnType<typeof useReaderAppearance>;

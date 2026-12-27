// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Read small structured imports without buffering file padding.
 * Scope: Bounded UTF-8 reads, JSON whitespace, and parse errors safe to show to the user.
 * Does NOT belong: Validation of the imported settings or pronunciation rules.
 */

const CHUNK_BYTES = 128 * 1024;
const JSON_WHITESPACE = new Set([' ', '\t', '\n', '\r']);

function jsonCompactor() {
  let quoted = false;
  let escaped = false;
  let pendingSpace = false;

  return (text: string, chars: number) => {
    let chunk = '';
    for (const char of text) {
      if (!quoted && JSON_WHITESPACE.has(char)) {
        pendingSpace = chars > 0 || chunk.length > 0;
        continue;
      }
      if (pendingSpace) {
        chunk += ' ';
        pendingSpace = false;
      }
      chunk += char;
      if (escaped) escaped = false;
      else if (quoted && char === '\\') escaped = true;
      else if (char === '"') quoted = !quoted;
    }

    return chunk;
  };
}

export async function readImportJson(
  file: Blob,
  maxContentChars: number,
  messages: { unreadable: string; tooComplex: string },
): Promise<unknown> {
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  let chars = 0;
  const compact = jsonCompactor();

  for (let offset = 0; offset < file.size; offset += CHUNK_BYTES) {
    const end = Math.min(offset + CHUNK_BYTES, file.size);
    const bytes = await file
      .slice(offset, end)
      .arrayBuffer()
      .catch(() => {
        throw new Error(messages.unreadable);
      });
    const text = decoder.decode(bytes, { stream: end < file.size });
    const chunk = compact(text, chars);
    chars += chunk.length;
    if (chars > maxContentChars) throw new Error(messages.tooComplex);
    if (chunk) chunks.push(chunk);
  }

  try {
    return JSON.parse(chunks.join('')) as unknown;
  } catch {
    throw new Error(messages.unreadable);
  }
}

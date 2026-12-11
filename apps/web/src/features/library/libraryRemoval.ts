// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep permanent-removal warnings consistent in the library and Storage.
 * Scope: Shared copy describing deleted personalization and database space reuse.
 * Does NOT belong: Confirmation handling or deletion requests.
 */

export const PERSONALIZATION_REMOVED =
  'Bookmarks, edits, notes, favorites, tags, collection memberships and other personalization are permanently deleted.';

export const DATABASE_SPACE_REUSE =
  'The library database can reuse deleted space. Its file may stay the same size.';

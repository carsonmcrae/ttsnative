// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep books on this device.
 * Scope: Atomic IndexedDB operations in the application sandbox.
 * Does NOT belong: Cloud sync or desktop manuscript formats.
 */

import type { Book } from './reader';
function openBooks(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('ttsnative.reader', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('books', { keyPath: 'id' });
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(Error('Storage unavailable'));
    req.onsuccess = () => resolve(req.result);
  });
}
async function transaction<T>(op: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openBooks();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('books', 'readwrite');
      tx.onabort = () => reject(tx.error);
      const req = op(tx.objectStore('books'));
      tx.oncomplete = () => resolve(req.result);
    });
  } finally {
    db.close();
  }
}
export const allBooks = () => transaction<Book[]>((store) => store.getAll());
export const putBook = (book: Book) => transaction((store) => store.put(book));
export const removeBook = (id: string) => transaction((store) => store.delete(id));

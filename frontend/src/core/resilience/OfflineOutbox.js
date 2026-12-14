/**
 * Persistent Offline Outbox Queue (Command Queue Pattern)
 *
 * Buffers unsent messages keyed by `clientMessageId` when the client is offline
 * or the CircuitBreaker is OPEN, then flushes them in strict FIFO order upon recovery
 * without dropping or reordering messages.
 */

import { appStorage, STORAGE_KEYS } from '../storage/storageAdapter.js';

export class OfflineOutbox {
  /**
   * @param {ReturnType<import('../storage/storageAdapter').createStorageAdapter>} [storage=appStorage]
   */
  constructor(storage = appStorage) {
    this.storage = storage;
    /** @type {Set<(items: Array<object>) => void>} */
    this.listeners = new Set();
    this.flushing = false;
  }

  /**
   * Reads current queued outbox items from storage.
   * @returns {Array<object>}
   */
  getAll() {
    const items = this.storage.getJson(STORAGE_KEYS.OUTBOX, []);
    return Array.isArray(items) ? items : [];
  }

  /**
   * Returns current number of queued messages.
   * @returns {number}
   */
  size() {
    return this.getAll().length;
  }

  /**
   * Enqueues a message command if its `clientMessageId` is not already queued (idempotent).
   *
   * @param {object} entry - Queued message payload containing `clientMessageId`.
   * @returns {Array<object>} Updated outbox array.
   */
  enqueue(entry) {
    if (!entry?.clientMessageId) return this.getAll();
    const current = this.getAll();
    if (current.some((item) => item.clientMessageId === entry.clientMessageId)) {
      return current;
    }
    const next = [...current, { ...entry, queuedAt: new Date().toISOString() }];
    this.storage.setJson(STORAGE_KEYS.OUTBOX, next);
    this.#notify(next);
    return next;
  }

  /**
   * Removes a single queued message by its `clientMessageId`.
   *
   * @param {string} clientMessageId
   * @returns {Array<object>} Updated outbox array.
   */
  dequeue(clientMessageId) {
    const next = this.getAll().filter(
      (item) => item.clientMessageId !== clientMessageId
    );
    this.storage.setJson(STORAGE_KEYS.OUTBOX, next);
    this.#notify(next);
    return next;
  }

  /**
   * Clears all queued outbox items.
   * @returns {void}
   */
  clear() {
    this.storage.remove(STORAGE_KEYS.OUTBOX);
    this.#notify([]);
  }

  /**
   * Flushes queued messages sequentially in FIFO order using `sendFn`.
   * Stops immediately on the first error so remaining messages stay ordered for the next retry.
   *
   * @param {(entry: object) => Promise<any>} sendFn - Async sender returning persisted message.
   * @returns {Promise<{ sentCount: number, remainingCount: number }>}
   */
  async flush(sendFn) {
    if (this.flushing) {
      return { sentCount: 0, remainingCount: this.size() };
    }
    this.flushing = true;
    let sentCount = 0;

    try {
      const snapshot = this.getAll();
      for (const entry of snapshot) {
        try {
          await sendFn(entry);
          this.dequeue(entry.clientMessageId);
          sentCount += 1;
        } catch {
          // Stop on first transient outage to preserve FIFO delivery order
          break;
        }
      }
      return { sentCount, remainingCount: this.size() };
    } finally {
      this.flushing = false;
    }
  }

  /**
   * Subscribes a listener to outbox queue updates.
   * @param {(items: Array<object>) => void} listener
   * @returns {() => void} Unsubscribe callback.
   */
  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  #notify(items) {
    this.listeners.forEach((fn) => fn(items));
  }
}

/** Singleton persistent message outbox. */
export const messageOutbox = new OfflineOutbox();

/**
 * Storage Adapter (Dependency Inversion & Liskov Substitution Principles)
 *
 * Abstracts persistence away from raw `window.localStorage` so stores, auth,
 * and the offline outbox work identically in restricted browser contexts (private mode)
 * and Node.js unit tests via automatic in-memory fallback.
 */

export const STORAGE_KEYS = {
  TOKEN: 'token',
  THEME: 'pulsemesh-theme',
  COMPACT_MODE: 'pulsemesh-compact-mode',
  OUTBOX: 'pulsemesh-offline-outbox',
};

/**
 * Creates a safe key/value storage adapter with JSON helpers and memory fallback.
 *
 * @param {Storage | null} [backend] - Optional Web Storage backend (defaults to window.localStorage when available).
 * @returns {{
 *   get: (key: string) => string | null,
 *   set: (key: string, value: string) => void,
 *   remove: (key: string) => void,
 *   getJson: <T>(key: string, fallback: T) => T,
 *   setJson: (key: string, value: any) => void,
 * }}
 */
export function createStorageAdapter(backend) {
  /** @type {Map<string, string>} */
  const memoryFallback = new Map();

  const resolveBackend = () => {
    if (backend !== undefined) return backend;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage;
      }
    } catch {
      return null;
    }
    return null;
  };

  return {
    get(key) {
      const store = resolveBackend();
      if (store) {
        try {
          return store.getItem(key);
        } catch {
          // Fall through to memory fallback
        }
      }
      return memoryFallback.has(key) ? memoryFallback.get(key) : null;
    },

    set(key, value) {
      const str = String(value);
      const store = resolveBackend();
      if (store) {
        try {
          store.setItem(key, str);
          return;
        } catch {
          // Quota or security restriction -> fall back to memory
        }
      }
      memoryFallback.set(key, str);
    },

    remove(key) {
      const store = resolveBackend();
      if (store) {
        try {
          store.removeItem(key);
        } catch {
          // Ignore backend error
        }
      }
      memoryFallback.delete(key);
    },

    getJson(key, fallback) {
      const raw = this.get(key);
      if (!raw) return fallback;
      try {
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    },

    setJson(key, value) {
      try {
        this.set(key, JSON.stringify(value));
      } catch {
        // Ignore unserializable values
      }
    },
  };
}

/** Singleton application storage adapter. */
export const appStorage = createStorageAdapter();

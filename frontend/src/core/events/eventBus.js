/**
 * Application Event Bus (Mediator / Pub-Sub Pattern)
 *
 * Eliminates fragile global `window.dispatchEvent` / `window.addEventListener` coupling
 * between transport adapters (Axios), contexts (AuthContext), and UI components.
 * Works identically in browser and Node unit-test environments.
 */

export const APP_EVENTS = {
  AUTH_UNAUTHORIZED: 'auth:unauthorized',
  MESSAGE_RETRY: 'message:retry',
  OUTBOX_FLUSHED: 'outbox:flushed',
};

class EventBus {
  constructor() {
    /** @type {Map<string, Set<(payload: any) => void>>} */
    this.channels = new Map();
  }

  /**
   * Subscribes a handler to a named application event.
   *
   * @param {string} event - Event identifier from APP_EVENTS.
   * @param {(payload?: any) => void} handler - Callback invoked on emit.
   * @returns {() => void} Unsubscribe cleanup callback.
   */
  on(event, handler) {
    let listeners = this.channels.get(event);
    if (!listeners) {
      listeners = new Set();
      this.channels.set(event, listeners);
    }
    listeners.add(handler);
    return () => this.off(event, handler);
  }

  /**
   * Removes a previously registered event handler.
   *
   * @param {string} event
   * @param {(payload?: any) => void} handler
   * @returns {void}
   */
  off(event, handler) {
    const listeners = this.channels.get(event);
    if (!listeners) return;
    listeners.delete(handler);
    if (listeners.size === 0) {
      this.channels.delete(event);
    }
  }

  /**
   * Publishes an event payload to all current subscribers.
   *
   * @param {string} event
   * @param {any} [payload]
   * @returns {void}
   */
  emit(event, payload) {
    const listeners = this.channels.get(event);
    if (!listeners) return;
    listeners.forEach((handler) => {
      try {
        handler(payload);
      } catch (err) {
        console.error(`[EventBus] Listener failed for "${event}":`, err);
      }
    });
  }

  /**
   * Clears all subscriptions (primarily for test isolation).
   * @returns {void}
   */
  clear() {
    this.channels.clear();
  }
}

/** Singleton application event bus. */
export const eventBus = new EventBus();

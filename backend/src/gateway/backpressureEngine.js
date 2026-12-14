// Hot-Room Backpressure Engine
// Protects the Node.js event loop and WebSocket fan-out pipeline during burst traffic via:
// 1) Coalescing Frame Batching (grouping rapid room broadcasts in 100ms windows), and
// 2) Graceful Load Shedding (dropping ephemeral/low events under lag, never critical messages).

import { SOCKET_EVENTS } from "../config/constants.js";
import { getCurrentEventLoopLagMs } from "../infra/metrics.js";

/** @type {Record<string, "NORMAL" | "ELEVATED" | "CRITICAL">} */
export const LOAD_TIERS = {
  NORMAL: "NORMAL",
  ELEVATED: "ELEVATED",
  CRITICAL: "CRITICAL",
};

const ELEVATED_LAG_MS = 40;
const CRITICAL_LAG_MS = 80;

/** @type {{ batchesFlushed: number, eventsBuffered: number, eventsSaved: number, shedEphemeral: number, shedLow: number }} */
const backpressureStats = {
  batchesFlushed: 0,
  eventsBuffered: 0,
  eventsSaved: 0,
  shedEphemeral: 0,
  shedLow: 0,
};

/**
 * Resolves the current server Load Tier from Node.js p95 event-loop lag.
 *
 * @param {number} [lagMsOverride] - Optional override for deterministic unit testing.
 * @returns {"NORMAL" | "ELEVATED" | "CRITICAL"}
 */
export const getLoadTier = (lagMsOverride) => {
  const lag =
    typeof lagMsOverride === "number"
      ? lagMsOverride
      : getCurrentEventLoopLagMs();

  if (lag >= CRITICAL_LAG_MS) return LOAD_TIERS.CRITICAL;
  if (lag >= ELEVATED_LAG_MS) return LOAD_TIERS.ELEVATED;
  return LOAD_TIERS.NORMAL;
};

/**
 * Evaluates whether a real-time event should be gracefully shed based on priority and lag:
 * - `"critical"` (DM & channel messages): NEVER shed.
 * - `"low"` (reactions, read receipts): shed only when event-loop lag is CRITICAL (>= 80ms).
 * - `"ephemeral"` (typing indicators): shed when lag is ELEVATED (>= 40ms) or CRITICAL.
 *
 * @param {"critical" | "low" | "ephemeral"} priority - Event importance tier.
 * @param {number} [lagMsOverride] - Optional lag value in milliseconds (for testing).
 * @returns {boolean} True if the caller should drop the event to protect the event loop.
 */
export const shouldShedEvent = (priority, lagMsOverride) => {
  if (priority === "critical") {
    return false;
  }

  const tier = getLoadTier(lagMsOverride);

  if (priority === "ephemeral" && tier !== LOAD_TIERS.NORMAL) {
    backpressureStats.shedEphemeral += 1;
    return true;
  }

  if (priority === "low" && tier === LOAD_TIERS.CRITICAL) {
    backpressureStats.shedLow += 1;
    return true;
  }

  return false;
};

/**
 * Coalesces bursts of events per room into bounded 100ms frame batches so live-stream
 * chat rooms with hundreds of viewers avoid per-message serialization & syscall storms.
 */
export class RoomCoalescer {
  /**
   * @param {object} [options]
   * @param {number} [options.windowMs=100] - Batch flush window in milliseconds.
   * @param {number} [options.maxBatchSize=50] - Immediate flush threshold to cap per-frame payload size.
   * @param {(roomKey: string, eventName: string, payload: any) => void} [options.emitter] - Room emit adapter.
   */
  constructor({ windowMs = 100, maxBatchSize = 50, emitter = null } = {}) {
    this.windowMs = windowMs;
    this.maxBatchSize = maxBatchSize;
    this.emitter = emitter;

    /** @type {Map<string, { items: any[], singleEvent: string, batchEvent: string, timer: ReturnType<typeof setTimeout> | null }>} */
    this.buffers = new Map();
  }

  /**
   * Attaches or replaces the transport emitter (e.g., Socket.IO `io.to(roomKey).emit(...)`).
   *
   * @param {(roomKey: string, eventName: string, payload: any) => void} emitterFn
   * @returns {void}
   */
  setEmitter(emitterFn) {
    this.emitter = emitterFn;
  }

  /**
   * Enqueues a broadcast item for `roomKey`. If `items.length` reaches `maxBatchSize`,
   * flushes synchronously to prevent unbounded memory growth during extreme bursts.
   *
   * @param {object} params
   * @param {string} params.roomKey - Socket.IO room key (e.g. `"channel:abc"`).
   * @param {any} params.item - Serializable event payload.
   * @param {string} [params.singleEvent=SOCKET_EVENTS.CHANNEL_MESSAGE] - Event name when batch size is 1.
   * @param {string} [params.batchEvent=SOCKET_EVENTS.CHANNEL_MESSAGE_BATCH] - Event name when batch size > 1.
   * @returns {void}
   */
  enqueue({
    roomKey,
    item,
    singleEvent = SOCKET_EVENTS.CHANNEL_MESSAGE,
    batchEvent = SOCKET_EVENTS.CHANNEL_MESSAGE_BATCH,
  }) {
    if (!roomKey) return;

    backpressureStats.eventsBuffered += 1;

    let entry = this.buffers.get(roomKey);
    if (!entry) {
      entry = {
        items: [],
        singleEvent,
        batchEvent,
        timer: setTimeout(() => {
          this.flushRoom(roomKey);
        }, this.windowMs),
      };
      if (typeof entry.timer?.unref === "function") {
        entry.timer.unref();
      }
      this.buffers.set(roomKey, entry);
    }

    entry.items.push(item);

    if (entry.items.length >= this.maxBatchSize) {
      this.flushRoom(roomKey);
    }
  }

  /**
   * Flushes all buffered items for a single room immediately.
   * Emits `singleEvent` for 1-item windows (backward compatibility) or `batchEvent` for >1 items.
   *
   * @param {string} roomKey
   * @returns {number} Number of flushed items.
   */
  flushRoom(roomKey) {
    const entry = this.buffers.get(roomKey);
    if (!entry) return 0;

    if (entry.timer) {
      clearTimeout(entry.timer);
    }
    this.buffers.delete(roomKey);

    const { items, singleEvent, batchEvent } = entry;
    if (items.length === 0 || !this.emitter) {
      return items.length;
    }

    if (items.length === 1) {
      this.emitter(roomKey, singleEvent, items[0]);
    } else {
      backpressureStats.batchesFlushed += 1;
      backpressureStats.eventsSaved += items.length - 1;
      this.emitter(roomKey, batchEvent, {
        roomKey,
        batchSize: items.length,
        items,
        flushedAt: new Date().toISOString(),
      });
    }

    return items.length;
  }

  /**
   * Flushes every pending room buffer (used during graceful server shutdown).
   * @returns {void}
   */
  flushAll() {
    for (const roomKey of Array.from(this.buffers.keys())) {
      this.flushRoom(roomKey);
    }
  }
}

/** Factory helper for isolated unit tests. */
export const createRoomCoalescer = (opts) => new RoomCoalescer(opts);

/** Singleton hot-room coalescer wired into Socket.IO gateway. */
export const roomCoalescer = new RoomCoalescer({
  windowMs: 100,
  maxBatchSize: 50,
});

/**
 * Flushes all buffered coalescer frames cleanly.
 * @returns {void}
 */
export const flushAllCoalescers = () => roomCoalescer.flushAll();

/**
 * Returns live Backpressure Engine counters and current event-loop load tier.
 *
 * @returns {{ loadTier: string, eventLoopLagP95Ms: number, batchesFlushed: number, eventsBuffered: number, eventsSaved: number, shedEphemeral: number, shedLow: number }}
 */
export const getBackpressureMetrics = () => {
  const lag = getCurrentEventLoopLagMs();
  return {
    loadTier: getLoadTier(lag),
    eventLoopLagP95Ms: lag,
    ...backpressureStats,
  };
};

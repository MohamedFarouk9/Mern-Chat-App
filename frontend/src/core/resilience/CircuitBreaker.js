/**
 * Client-Side Circuit Breaker (State Machine + Observer Pattern)
 *
 * Prevents cascading retry storms when the backend experiences 5xx outages or network failures.
 * Transitions across:
 * - CLOSED: Normal operation; consecutive server/network failures increment `failureCount`.
 * - OPEN: Short-circuits requests immediately for `resetTimeoutMs` without hitting the network.
 * - HALF_OPEN: Allows limited probe requests (`halfOpenMaxProbes`); success closes the circuit,
 *   while failure immediately re-opens it.
 */

export const BREAKER_STATES = {
  CLOSED: 'CLOSED',
  OPEN: 'OPEN',
  HALF_OPEN: 'HALF_OPEN',
};

/**
 * Typed error thrown when a request is rejected locally because the circuit is OPEN.
 */
export class CircuitOpenError extends Error {
  /**
   * @param {number} retryAfterMs - Milliseconds remaining until HALF_OPEN probe window.
   */
  constructor(retryAfterMs) {
    const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
    super(`Service temporarily paused for protection. Retrying in ${seconds}s.`);
    this.name = 'CircuitOpenError';
    this.isCircuitOpen = true;
    this.retryAfterMs = retryAfterMs;
  }
}

export class CircuitBreaker {
  /**
   * @param {object} [options]
   * @param {string} [options.name='api'] - Identifier used in diagnostics.
   * @param {number} [options.failureThreshold=5] - Consecutive 5xx/network failures before opening.
   * @param {number} [options.resetTimeoutMs=15000] - Cooldown duration in OPEN state.
   * @param {number} [options.halfOpenMaxProbes=1] - Concurrent probe requests permitted in HALF_OPEN.
   */
  constructor({
    name = 'api',
    failureThreshold = 5,
    resetTimeoutMs = 15000,
    halfOpenMaxProbes = 1,
  } = {}) {
    this.name = name;
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
    this.halfOpenMaxProbes = halfOpenMaxProbes;

    this.state = BREAKER_STATES.CLOSED;
    this.failureCount = 0;
    this.lastFailureReason = null;
    this.openedAt = null;
    this.halfOpenProbes = 0;
    this.totalTrips = 0;
    /** @type {Set<(snapshot: ReturnType<CircuitBreaker['getSnapshot']>) => void>} */
    this.listeners = new Set();
  }

  /**
   * Evaluates whether a request is allowed to proceed right now.
   * Automatically advances OPEN -> HALF_OPEN once `resetTimeoutMs` elapses.
   *
   * @returns {{ allowed: boolean, retryAfterMs: number }}
   */
  canExecute() {
    if (this.state === BREAKER_STATES.CLOSED) {
      return { allowed: true, retryAfterMs: 0 };
    }

    if (this.state === BREAKER_STATES.OPEN) {
      const elapsed = Date.now() - (this.openedAt || 0);
      if (elapsed >= this.resetTimeoutMs) {
        this.state = BREAKER_STATES.HALF_OPEN;
        this.halfOpenProbes = 1;
        this.#notify();
        return { allowed: true, retryAfterMs: 0 };
      }
      return {
        allowed: false,
        retryAfterMs: Math.max(0, this.resetTimeoutMs - elapsed),
      };
    }

    // HALF_OPEN: permit bounded probe concurrency
    if (this.halfOpenProbes < this.halfOpenMaxProbes) {
      this.halfOpenProbes += 1;
      return { allowed: true, retryAfterMs: 0 };
    }

    return { allowed: false, retryAfterMs: 1000 };
  }

  /**
   * Records a successful response (2xx–4xx) and resets failure state back to CLOSED.
   * Note: 4xx client validation/auth errors do not indicate backend outage and keep the circuit healthy.
   *
   * @returns {void}
   */
  recordSuccess() {
    const changed =
      this.state !== BREAKER_STATES.CLOSED ||
      this.failureCount !== 0 ||
      this.halfOpenProbes !== 0;

    this.state = BREAKER_STATES.CLOSED;
    this.failureCount = 0;
    this.lastFailureReason = null;
    this.openedAt = null;
    this.halfOpenProbes = 0;

    if (changed) {
      this.#notify();
    }
  }

  /**
   * Records a server/network failure and trips the circuit to OPEN once threshold is reached.
   *
   * @param {string} [reason='Server or network failure'] - Failure diagnostic summary.
   * @returns {boolean} True if this failure transitioned the breaker into OPEN state.
   */
  recordFailure(reason = 'Server or network failure') {
    this.lastFailureReason = reason;

    if (this.state === BREAKER_STATES.HALF_OPEN) {
      this.state = BREAKER_STATES.OPEN;
      this.openedAt = Date.now();
      this.halfOpenProbes = 0;
      this.totalTrips += 1;
      this.#notify();
      return true;
    }

    this.failureCount += 1;
    if (this.failureCount >= this.failureThreshold) {
      const wasClosed = this.state !== BREAKER_STATES.OPEN;
      this.state = BREAKER_STATES.OPEN;
      this.openedAt = Date.now();
      this.halfOpenProbes = 0;
      if (wasClosed) this.totalTrips += 1;
      this.#notify();
      return wasClosed;
    }

    this.#notify();
    return false;
  }

  /**
   * Manually resets the circuit breaker back to CLOSED (used from UI retry / diagnostics).
   *
   * @returns {void}
   */
  reset() {
    this.state = BREAKER_STATES.CLOSED;
    this.failureCount = 0;
    this.lastFailureReason = null;
    this.openedAt = null;
    this.halfOpenProbes = 0;
    this.#notify();
  }

  /**
   * Returns an immutable diagnostic snapshot of the circuit breaker state.
   *
   * @returns {{
   *   name: string,
   *   state: string,
   *   failureCount: number,
   *   failureThreshold: number,
   *   resetTimeoutMs: number,
   *   openedAt: number | null,
   *   retryAfterMs: number,
   *   lastFailureReason: string | null,
   *   totalTrips: number
   * }}
   */
  getSnapshot() {
    const retryAfterMs =
      this.state === BREAKER_STATES.OPEN && this.openedAt
        ? Math.max(0, this.resetTimeoutMs - (Date.now() - this.openedAt))
        : 0;

    return {
      name: this.name,
      state: this.state,
      failureCount: this.failureCount,
      failureThreshold: this.failureThreshold,
      resetTimeoutMs: this.resetTimeoutMs,
      openedAt: this.openedAt,
      retryAfterMs,
      lastFailureReason: this.lastFailureReason,
      totalTrips: this.totalTrips,
    };
  }

  /**
   * Subscribes a listener to state changes (Observer Pattern).
   *
   * @param {(snapshot: ReturnType<CircuitBreaker['getSnapshot']>) => void} listener
   * @returns {() => void} Unsubscribe cleanup function.
   */
  subscribe(listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  #notify() {
    const snapshot = this.getSnapshot();
    this.listeners.forEach((listener) => listener(snapshot));
  }
}

/** Singleton circuit breaker protecting PulseMesh REST API traffic. */
export const apiCircuitBreaker = new CircuitBreaker({
  name: 'pulsemesh-rest-api',
  failureThreshold: 5,
  resetTimeoutMs: 15000,
  halfOpenMaxProbes: 1,
});

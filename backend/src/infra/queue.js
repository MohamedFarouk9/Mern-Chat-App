// Async Job Queue & Dead-Letter Queue (BullMQ + In-Memory Worker Fallback)
// Offloads slow I/O (transactional emails, media cleanup) off HTTP request paths
// using exponential backoff retries and automatic Dead-Letter Queue (DLQ) capture.

import { Queue, Worker } from "bullmq";
import { createBullMqConnection, isRedisReady } from "./redis.js";
import {
  sendNotificationEmail,
  sendResetEmail,
  sendVerificationEmail,
} from "./email.js";
import logger from "./logger.js";

/** @type {Record<string, string>} */
export const QUEUE_JOBS = {
  EMAIL_VERIFICATION: "email:verification",
  EMAIL_PASSWORD_RESET: "email:password-reset",
  EMAIL_NOTIFICATION: "email:notification",
};

const MAX_DLQ_HISTORY = 100;

/**
 * Liskov-substitutable queue manager that runs on BullMQ + Redis in production
 * or falls back cleanly to non-blocking in-memory async retries + DLQ when Redis is offline.
 */
export class JobQueueManager {
  /**
   * @param {object} [options]
   * @param {string} [options.queueName="pulsemesh-jobs"]
   * @param {string} [options.dlqName="pulsemesh-dlq"]
   * @param {number} [options.defaultAttempts=3]
   * @param {number} [options.backoffMs=500]
   */
  constructor({
    queueName = "pulsemesh-jobs",
    dlqName = "pulsemesh-dlq",
    defaultAttempts = 3,
    backoffMs = 500,
  } = {}) {
    this.queueName = queueName;
    this.dlqName = dlqName;
    this.defaultAttempts = defaultAttempts;
    this.backoffMs = backoffMs;

    /** @type {Map<string, (data: any) => Promise<any>>} */
    this.handlers = new Map();
    /** @type {Array<{ id: string, jobName: string, data: any, attempts: number, reason: string, failedAt: string }>} */
    this.dlqEntries = [];
    this.metrics = {
      driver: "memory",
      enqueued: 0,
      completed: 0,
      retried: 0,
      failed: 0,
    };

    /** @type {Queue | null} */
    this.bullQueue = null;
    /** @type {Queue | null} */
    this.bullDlq = null;
    /** @type {Worker | null} */
    this.bullWorker = null;
  }

  /**
   * Registers an async processor for `jobName`.
   *
   * @param {string} jobName - Identifier from QUEUE_JOBS or custom job key.
   * @param {(data: any) => Promise<any>} handler - Async worker function.
   * @returns {void}
   */
  registerHandler(jobName, handler) {
    this.handlers.set(jobName, handler);
  }

  /**
   * Initializes BullMQ Redis Queue & Worker if Redis is connected; otherwise keeps memory mode.
   *
   * @returns {Promise<"bullmq" | "memory">} Active queue driver.
   */
  async init() {
    if (!isRedisReady()) {
      this.metrics.driver = "memory";
      logger.info("Async job queue running in non-blocking memory fallback mode");
      return "memory";
    }

    try {
      const queueConn = await createBullMqConnection();
      const workerConn = await createBullMqConnection();
      const dlqConn = await createBullMqConnection();
      if (!queueConn || !workerConn || !dlqConn) {
        this.metrics.driver = "memory";
        return "memory";
      }

      this.bullQueue = new Queue(this.queueName, { connection: queueConn });
      this.bullDlq = new Queue(this.dlqName, { connection: dlqConn });

      this.bullWorker = new Worker(
        this.queueName,
        async (job) => {
          const handler = this.handlers.get(job.name);
          if (!handler) {
            throw new Error(`No handler registered for job: ${job.name}`);
          }
          return handler(job.data);
        },
        {
          connection: workerConn,
          concurrency: 5,
        }
      );

      this.bullWorker.on("completed", () => {
        this.metrics.completed += 1;
      });

      this.bullWorker.on("failed", async (job, err) => {
        if (!job) return;
        const maxAttempts = job.opts?.attempts || this.defaultAttempts;
        if (job.attemptsMade < maxAttempts) {
          this.metrics.retried += 1;
          return;
        }
        await this.#recordDeadLetter({
          id: String(job.id),
          jobName: job.name,
          data: job.data,
          attempts: job.attemptsMade,
          reason: err?.message || "Unknown failure",
        });
      });

      this.metrics.driver = "bullmq";
      logger.info("✅ BullMQ Worker & Dead-Letter Queue attached to Redis");
      return "bullmq";
    } catch (error) {
      logger.warn("BullMQ initialization failed — using memory queue fallback", {
        message: error.message,
      });
      this.metrics.driver = "memory";
      return "memory";
    }
  }

  /**
   * Enqueues a job for asynchronous background execution with exponential backoff retries.
   *
   * @param {string} jobName - Registered job name.
   * @param {Record<string, any>} data - Serializable payload.
   * @param {{ attempts?: number, backoffMs?: number, waitForMemoryCompletion?: boolean }} [opts]
   * @returns {Promise<{ jobId: string, driver: string }>}
   */
  async enqueue(jobName, data, opts = {}) {
    const attempts = opts.attempts ?? this.defaultAttempts;
    const backoffMs = opts.backoffMs ?? this.backoffMs;
    this.metrics.enqueued += 1;

    if (this.bullQueue && this.metrics.driver === "bullmq") {
      const job = await this.bullQueue.add(jobName, data, {
        attempts,
        backoff: { type: "exponential", delay: backoffMs },
        removeOnComplete: 500,
        removeOnFail: 200,
      });
      return { jobId: String(job.id), driver: "bullmq" };
    }

    const jobId = `mem-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;
    const runner = this.#executeMemoryJobWithRetry(jobId, jobName, data, attempts, backoffMs);

    if (opts.waitForMemoryCompletion) {
      await runner;
    } else {
      runner.catch(() => {});
    }

    return { jobId, driver: "memory" };
  }

  /**
   * Executes a fallback in-memory job asynchronously with exponential retry and DLQ capture.
   *
   * @param {string} jobId
   * @param {string} jobName
   * @param {any} data
   * @param {number} maxAttempts
   * @param {number} backoffMs
   * @returns {Promise<void>}
   */
  async #executeMemoryJobWithRetry(jobId, jobName, data, maxAttempts, backoffMs) {
    await new Promise((resolve) => setImmediate(resolve));

    const handler = this.handlers.get(jobName);
    if (!handler) {
      await this.#recordDeadLetter({
        id: jobId,
        jobName,
        data,
        attempts: 1,
        reason: `No handler registered for job: ${jobName}`,
      });
      return;
    }

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        await handler(data);
        this.metrics.completed += 1;
        return;
      } catch (error) {
        if (attempt < maxAttempts) {
          this.metrics.retried += 1;
          const waitMs = backoffMs * Math.pow(2, attempt - 1);
          await new Promise((resolve) => setTimeout(resolve, waitMs));
        } else {
          await this.#recordDeadLetter({
            id: jobId,
            jobName,
            data,
            attempts: attempt,
            reason: error?.message || "Job exhausted retries",
          });
        }
      }
    }
  }

  /**
   * Records an exhausted job inside the bounded DLQ snapshot and BullMQ DLQ when available.
   *
   * @param {{ id: string, jobName: string, data: any, attempts: number, reason: string }} entry
   * @returns {Promise<void>}
   */
  async #recordDeadLetter(entry) {
    this.metrics.failed += 1;
    const record = {
      ...entry,
      failedAt: new Date().toISOString(),
    };
    this.dlqEntries = [record, ...this.dlqEntries].slice(0, MAX_DLQ_HISTORY);

    if (this.bullDlq) {
      try {
        await this.bullDlq.add(`dlq:${entry.jobName}`, record, {
          removeOnComplete: false,
        });
      } catch (err) {
        logger.warn("Failed to mirror dead job into BullMQ DLQ", {
          message: err.message,
        });
      }
    }

    logger.error("Job moved to Dead-Letter Queue (DLQ)", {
      jobId: entry.id,
      jobName: entry.jobName,
      attempts: entry.attempts,
      reason: entry.reason,
    });
  }

  /**
   * Returns current queue telemetry for `/api/metrics` and `/metrics`.
   *
   * @returns {{ driver: string, enqueued: number, completed: number, retried: number, failed: number, dlqSize: number }}
   */
  getMetrics() {
    return {
      ...this.metrics,
      dlqSize: this.dlqEntries.length,
    };
  }

  /**
   * Returns a shallow copy of recent Dead-Letter Queue records.
   *
   * @returns {Array<{ id: string, jobName: string, data: any, attempts: number, reason: string, failedAt: string }>}
   */
  getDeadLetterJobs() {
    return [...this.dlqEntries];
  }

  /**
   * Gracefully shuts down BullMQ worker and queue instances.
   *
   * @returns {Promise<void>}
   */
  async close() {
    await Promise.all([
      this.bullWorker?.close().catch(() => {}),
      this.bullQueue?.close().catch(() => {}),
      this.bullDlq?.close().catch(() => {}),
    ]);
    this.bullWorker = null;
    this.bullQueue = null;
    this.bullDlq = null;
  }
}

/** Singleton application queue manager. */
const defaultQueueManager = new JobQueueManager();

// Wire standard PulseMesh domain workers
defaultQueueManager.registerHandler(
  QUEUE_JOBS.EMAIL_VERIFICATION,
  async ({ email, token }) => sendVerificationEmail(email, token)
);
defaultQueueManager.registerHandler(
  QUEUE_JOBS.EMAIL_PASSWORD_RESET,
  async ({ email, token }) => sendResetEmail(email, token)
);
defaultQueueManager.registerHandler(
  QUEUE_JOBS.EMAIL_NOTIFICATION,
  async ({ email, notifications }) => sendNotificationEmail(email, notifications)
);

/**
 * Registers a handler on the singleton queue manager.
 * @param {string} jobName
 * @param {(data: any) => Promise<any>} handler
 * @returns {void}
 */
export const registerJobHandler = (jobName, handler) => {
  defaultQueueManager.registerHandler(jobName, handler);
};

/**
 * Initializes the singleton async job queue & BullMQ workers.
 * @returns {Promise<"bullmq" | "memory">}
 */
export const initQueues = () => defaultQueueManager.init();

/**
 * Dispatches an asynchronous background job cleanly off the request thread.
 *
 * @param {string} jobName
 * @param {Record<string, any>} data
 * @param {{ attempts?: number, backoffMs?: number, waitForMemoryCompletion?: boolean }} [opts]
 * @returns {Promise<{ jobId: string, driver: string }>}
 */
export const enqueueJob = (jobName, data, opts) =>
  defaultQueueManager.enqueue(jobName, data, opts);

/**
 * Returns live async queue metrics.
 * @returns {ReturnType<JobQueueManager['getMetrics']>}
 */
export const getQueueMetrics = () => defaultQueueManager.getMetrics();

/**
 * Returns recent Dead-Letter Queue jobs.
 * @returns {ReturnType<JobQueueManager['getDeadLetterJobs']>}
 */
export const getDeadLetterJobs = () => defaultQueueManager.getDeadLetterJobs();

/**
 * Closes BullMQ queues/workers cleanly during server shutdown.
 * @returns {Promise<void>}
 */
export const closeQueues = () => defaultQueueManager.close();

/**
 * PulseMesh HTTP Concurrency Load Tester (Zero external dependencies)
 * Spawns N concurrent async worker loops hammering a target HTTP endpoint for D seconds,
 * capturing exact per-request latencies to report RPS and p50/p95/p99 percentiles.
 */

import { performance } from "perf_hooks";

/**
 * Computes a nearest-rank percentile from a sorted numeric array.
 *
 * @param {number[]} sorted - Ascending latency values in ms.
 * @param {number} p - Percentile in [0, 100].
 * @returns {number}
 */
function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return Number(sorted[idx].toFixed(2));
}

/**
 * Executes the HTTP concurrency benchmark based on environment variables:
 * BASE_URL, TARGET_PATH, CONCURRENCY, DURATION_SEC, AUTH_TOKEN.
 *
 * @returns {Promise<void>}
 */
export async function runHttpLoadTest() {
  const baseUrl = (process.env.BASE_URL || "http://127.0.0.1:5000").replace(/\/$/, "");
  const targetPath = process.env.TARGET_PATH || "/api/health";
  const concurrency = Math.max(1, parseInt(process.env.CONCURRENCY || "50", 10));
  const durationSec = Math.max(1, parseInt(process.env.DURATION_SEC || "10", 10));
  const authToken = process.env.AUTH_TOKEN || "";

  const url = `${baseUrl}${targetPath}`;
  const headers = authToken ? { Authorization: `Bearer ${authToken}` } : {};

  /** @type {number[]} */
  const latencies = [];
  /** @type {Record<string, number>} */
  const statusCounts = {};
  let successCount = 0;
  let errorCount = 0;

  const startMs = performance.now();
  const stopAtMs = startMs + durationSec * 1000;

  /**
   * Single virtual worker loop firing sequential requests until `stopAtMs`.
   * @returns {Promise<void>}
   */
  async function worker() {
    while (performance.now() < stopAtMs) {
      const reqStart = performance.now();
      try {
        const res = await fetch(url, { headers });
        await res.arrayBuffer();
        const elapsed = performance.now() - reqStart;
        latencies.push(elapsed);

        const codeKey = String(res.status);
        statusCounts[codeKey] = (statusCounts[codeKey] || 0) + 1;

        if (res.ok) {
          successCount += 1;
        } else {
          errorCount += 1;
        }
      } catch {
        const elapsed = performance.now() - reqStart;
        latencies.push(elapsed);
        statusCounts.NETWORK_ERR = (statusCounts.NETWORK_ERR || 0) + 1;
        errorCount += 1;
      }
    }
  }

  console.log(`\n🚀 Starting PulseMesh HTTP Load Test`);
  console.log(`   Target      : ${url}`);
  console.log(`   Concurrency : ${concurrency} workers`);
  console.log(`   Duration    : ${durationSec}s\n`);

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const totalDurationSec = (performance.now() - startMs) / 1000;
  const totalRequests = successCount + errorCount;
  const rps = totalDurationSec > 0 ? Number((totalRequests / totalDurationSec).toFixed(2)) : 0;
  const errorRatePct =
    totalRequests > 0 ? Number(((errorCount / totalRequests) * 100).toFixed(2)) : 0;

  const sorted = [...latencies].sort((a, b) => a - b);
  const avg =
    sorted.length > 0
      ? Number((sorted.reduce((a, b) => a + b, 0) / sorted.length).toFixed(2))
      : 0;

  const summary = {
    url,
    concurrency,
    durationSec: Number(totalDurationSec.toFixed(2)),
    totalRequests,
    rps,
    successCount,
    errorCount,
    errorRatePct,
    statusCounts,
    latencyMs: {
      min: sorted[0] ? Number(sorted[0].toFixed(2)) : 0,
      avg,
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      p99: percentile(sorted, 99),
      max: sorted.length > 0 ? Number(sorted[sorted.length - 1].toFixed(2)) : 0,
    },
  };

  console.log("📊 HTTP Load Test Results:");
  console.log(JSON.stringify(summary, null, 2));

  if (errorRatePct > 5) {
    console.error(`❌ Error rate ${errorRatePct}% exceeded 5% SLO threshold`);
    process.exitCode = 1;
  }
}

runHttpLoadTest();

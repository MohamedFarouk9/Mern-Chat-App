/**
 * PulseMesh Grafana k6 Staged Load & SLO Verification Script
 *
 * Run via Docker:
 *   docker run --rm -i grafana/k6 run - < load-tests/k6-chat-suite.js
 * Or with custom target:
 *   docker run --rm -i -e BASE_URL=http://host.docker.internal:5000 grafana/k6 run - < load-tests/k6-chat-suite.js
 */

import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "10s", target: 15 },  // Warm up
    { duration: "20s", target: 50 },  // Sustained peak load
    { duration: "20s", target: 150 }, // High-concurrency burst
    { duration: "10s", target: 0 },   // Graceful ramp down
  ],
  thresholds: {
    http_req_duration: ["p(95)<200", "p(99)<400"],
    http_req_failed: ["rate<0.01"],
  },
};

const BASE_URL = __ENV.BASE_URL || "http://host.docker.internal:5000";

export default function () {
  const healthRes = http.get(`${BASE_URL}/api/health`);
  check(healthRes, {
    "health status is 200": (r) => r.status === 200,
    "health payload OK": (r) => r.json("status") === "OK",
  });

  const readyRes = http.get(`${BASE_URL}/api/ready`);
  check(readyRes, {
    "ready responds 200 or 503": (r) => r.status === 200 || r.status === 503,
  });

  const metricsRes = http.get(`${BASE_URL}/metrics`);
  check(metricsRes, {
    "prometheus metrics status is 200": (r) => r.status === 200,
    "contains pulsemesh metric": (r) =>
      r.body && r.body.includes("pulsemesh_http_requests_total"),
  });

  sleep(0.2);
}

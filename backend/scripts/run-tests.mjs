// Unified PulseMesh Backend Test Runner (Phase 3 + Phase 4 + Phase 6 + Phase 7)
// Executes all automated backend verification suites strictly sequentially.

await import("./verify-phase3.mjs");
await import("./verify-phase4.mjs");
await import("./verify-phase6.mjs");
await import("./verify-phase7.mjs");

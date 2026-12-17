import assert from "node:assert/strict";
import test from "node:test";
import { pipelineGate, canaryDecision, immutableTag } from "./cicd-capstone/pipeline.mjs";

test("required stage failure blocks deploy", () => {
  const r = pipelineGate([
    { name: "unit", status: "pass", required: true },
    { name: "security-scan", status: "fail", required: true },
    { name: "docs", status: "skipped", required: false },
  ]);
  assert.equal(r.deploy, false);
  assert.deepEqual(r.blockedBy, ["security-scan"]);
});

test("canary promotes healthy, rolls back unhealthy, waits on low data", () => {
  const base = { baselineErrorRate: 0.01, baselineP95Ms: 200, minSamples: 1000, samples: 5000 };
  assert.equal(canaryDecision({ ...base, errorRate: 0.011, p95Ms: 210 }), "promote");
  assert.equal(canaryDecision({ ...base, errorRate: 0.04, p95Ms: 210 }), "rollback");
  assert.equal(canaryDecision({ ...base, errorRate: 0.01, p95Ms: 200, samples: 10 }), "wait-more-data");
});

test("immutable tag includes sha", () => {
  assert.equal(immutableTag({ version: "1.4.0", gitSha: "abcdef123456" }), "1.4.0-abcdef1");
});

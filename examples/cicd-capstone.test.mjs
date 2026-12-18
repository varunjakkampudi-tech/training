import assert from "node:assert/strict";
import test from "node:test";
import { pipelineGate, canaryDecision, immutableTag, REQUIRED_STAGES } from "./cicd-capstone/pipeline.mjs";

const passing = () => REQUIRED_STAGES.map((name) => ({ name, status: "pass" }));

test("required stage failure blocks deploy", () => {
  const r = pipelineGate([
    { name: "unit", status: "pass", required: true },
    { name: "security-scan", status: "fail", required: true },
    { name: "docs", status: "skipped", required: false },
  ]);
  assert.equal(r.deploy, false);
  assert.deepEqual(r.blockedBy, ["security-scan"]);
});

test("all required evidence passing deploys; optional stages do not block", () => {
  assert.deepEqual(pipelineGate([...passing(), { name: "docs", status: "skipped" }]), {
    deploy: true,
    blockedBy: [],
  });
});

test("empty, missing or malformed stage list never deploys", () => {
  for (const stages of [[], undefined, null, "pass", [null], [{}], [{ name: "docs", status: "pass" }]]) {
    const r = pipelineGate(stages);
    assert.equal(r.deploy, false, JSON.stringify(stages));
    assert.deepEqual(r.blockedBy, [...REQUIRED_STAGES]);
  }
});

test("required evidence is policy, not self-declared by stage results", () => {
  // A required stage marked optional, skipped, or omitted still blocks.
  assert.equal(pipelineGate([
    { name: "unit", status: "pass" },
    { name: "security-scan", status: "skipped", required: false },
  ]).deploy, false);
  assert.deepEqual(pipelineGate([{ name: "unit", status: "pass", required: true }]).blockedBy, ["security-scan"]);
  // A duplicate non-passing result for a required stage blocks even with a pass.
  assert.equal(pipelineGate([...passing(), { name: "unit", status: "fail" }]).deploy, false);
  assert.equal(pipelineGate([...passing(), { name: "unit", status: "unknown" }]).deploy, false);
});

const NOW = 1_700_000_000_000;
const healthy = {
  errorRate: 0.011,
  baselineErrorRate: 0.01,
  p95Ms: 210,
  baselineP95Ms: 200,
  minSamples: 1000,
  samples: 5000,
  observedAt: NOW - 60_000,
  now: NOW,
  maxAgeMs: 5 * 60_000,
};

test("canary promotes healthy, rolls back unhealthy, waits on low data", () => {
  assert.equal(canaryDecision(healthy), "promote");
  assert.equal(canaryDecision({ ...healthy, errorRate: 0.04 }), "rollback");
  assert.equal(canaryDecision({ ...healthy, p95Ms: 400 }), "rollback");
  assert.equal(canaryDecision({ ...healthy, samples: 10 }), "wait-more-data");
});

test("missing, NaN or out-of-range metrics never promote", () => {
  for (const key of Object.keys(healthy)) {
    const input = { ...healthy };
    delete input[key];
    // maxAgeMs has a safe default; every other field is required evidence.
    assert.equal(canaryDecision(input), key === "maxAgeMs" ? "promote" : "wait-more-data", `missing ${key}`);
  }
  for (const key of ["errorRate", "baselineErrorRate", "p95Ms", "baselineP95Ms", "samples", "minSamples", "observedAt", "now"]) {
    assert.equal(canaryDecision({ ...healthy, [key]: Number.NaN }), "wait-more-data", `NaN ${key}`);
    assert.equal(canaryDecision({ ...healthy, [key]: null }), "wait-more-data", `null ${key}`);
    assert.equal(canaryDecision({ ...healthy, [key]: "1" }), "wait-more-data", `string ${key}`);
  }
  assert.equal(canaryDecision({ ...healthy, errorRate: -0.1 }), "wait-more-data");
  assert.equal(canaryDecision({ ...healthy, errorRate: 1.5 }), "wait-more-data");
  assert.equal(canaryDecision({ ...healthy, p95Ms: 0 }), "wait-more-data");
  assert.equal(canaryDecision({ ...healthy, minSamples: 0, samples: 0 }), "wait-more-data");
  assert.equal(canaryDecision(), "wait-more-data");
  assert.equal(canaryDecision(null), "wait-more-data");
  assert.equal(canaryDecision({}), "wait-more-data");
});

test("stale or future-dated metrics never promote", () => {
  assert.equal(canaryDecision({ ...healthy, observedAt: NOW - healthy.maxAgeMs - 1 }), "wait-more-data");
  assert.equal(canaryDecision({ ...healthy, observedAt: NOW + 60_000 }), "wait-more-data");
  assert.equal(canaryDecision({ ...healthy, maxAgeMs: Number.NaN }), "wait-more-data");
  assert.equal(canaryDecision({ ...healthy, maxAgeMs: 0 }), "wait-more-data");
  // Exactly at the freshness bound is still usable.
  assert.equal(canaryDecision({ ...healthy, observedAt: NOW - healthy.maxAgeMs }), "promote");
});

test("immutable tag includes sha and rejects missing parts", () => {
  assert.equal(immutableTag({ version: "1.4.0", gitSha: "abcdef123456" }), "1.4.0-abcdef1");
  assert.throws(() => immutableTag({ version: "1.4.0" }));
  assert.throws(() => immutableTag({ gitSha: "abcdef123456" }));
  assert.throws(() => immutableTag());
});

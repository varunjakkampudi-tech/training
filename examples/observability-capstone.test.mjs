import assert from "node:assert/strict";
import test from "node:test";
import { budgetStatus, burnRate, alertDecision } from "./observability-capstone/slo.mjs";

test("99.9% SLO budget math", () => {
  const s = budgetStatus({ slo: 0.999, totalEvents: 1000000, badEvents: 500 });
  assert.equal(s.budget, 1000);
  assert.equal(s.remaining, 500);
  assert.equal(s.consumedPct, 50);
  assert.equal(s.policy, "normal-velocity");
});

test("exhausted budget freezes launches", () => {
  const s = budgetStatus({ slo: 0.99, totalEvents: 10000, badEvents: 150 });
  assert.equal(s.exhausted, true);
  assert.equal(s.policy, "freeze-launches-reliability-work");
});

test("burn rate and multi-window alert", () => {
  assert.ok(Math.abs(burnRate({ slo: 0.999, windowBad: 10, windowTotal: 1000 }) - 10) < 1e-9);
  assert.equal(alertDecision({ fastBurn: 15, slowBurn: 7 }), "page");
  assert.equal(alertDecision({ fastBurn: 1, slowBurn: 3.5 }), "ticket");
  assert.equal(alertDecision({ fastBurn: 0.5, slowBurn: 0.8 }), "none");
});

import assert from "node:assert/strict";
import test from "node:test";
import { errorBudget, budgetStatus, burnRate, alertDecision } from "./observability-capstone/slo.mjs";

const approx = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} !== ${expected}`);

test("99.9% SLO budget math", () => {
  const s = budgetStatus({ slo: 0.999, totalEvents: 1000000, badEvents: 500 });
  assert.equal(s.hasData, true);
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

test("small budget is exact, not floored to zero", () => {
  // 99.9% over 500 events earns a 0.5-event budget. Flooring it to 0 used
  // to report 100% consumed with zero bad events.
  approx(errorBudget({ slo: 0.999, totalEvents: 500 }), 0.5);

  const clean = budgetStatus({ slo: 0.999, totalEvents: 500, badEvents: 0 });
  approx(clean.budget, 0.5);
  approx(clean.remaining, 0.5);
  assert.equal(clean.consumedPct, 0);
  assert.equal(clean.exhausted, false);
  assert.equal(clean.policy, "normal-velocity");

  const oneBad = budgetStatus({ slo: 0.999, totalEvents: 500, badEvents: 1 });
  approx(oneBad.remaining, -0.5);
  approx(oneBad.consumedPct, 200);
  assert.equal(oneBad.exhausted, true);
  assert.equal(oneBad.policy, "freeze-launches-reliability-work");
});

test("consumed percentage is exact, not rounded", () => {
  const s = budgetStatus({ slo: 0.999, totalEvents: 1000000, badEvents: 1 });
  approx(s.consumedPct, 0.1); // rounding used to report 0
  assert.equal(s.exhausted, false);
});

test("exactly consuming the budget counts as exhausted", () => {
  const s = budgetStatus({ slo: 0.99, totalEvents: 10000, badEvents: 100 });
  approx(s.remaining, 0);
  approx(s.consumedPct, 100);
  assert.equal(s.exhausted, true);
  assert.equal(s.policy, "freeze-launches-reliability-work");
});

test("no data is a defined, consistent result everywhere", () => {
  assert.deepEqual(budgetStatus({ slo: 0.999, totalEvents: 0, badEvents: 0 }), {
    hasData: false,
    budget: 0,
    remaining: 0,
    consumedPct: null, // unknown: neither 0% nor 100%
    exhausted: false,
    policy: "no-data",
  });
  assert.equal(burnRate({ slo: 0.999, windowBad: 0, windowTotal: 0 }), null);
  assert.equal(alertDecision({ fastBurn: null, slowBurn: null }), "no-data");
  assert.equal(alertDecision({ fastBurn: 20, slowBurn: null }), "no-data");
  // Observed-but-clean is different from no data.
  assert.equal(burnRate({ slo: 0.999, windowBad: 0, windowTotal: 1000 }), 0);
});

test("invalid inputs are rejected", () => {
  for (const slo of [0, 1, -0.5, 1.5, NaN, Infinity, "0.999"]) {
    assert.throws(() => errorBudget({ slo, totalEvents: 1000 }), RangeError);
    assert.throws(() => burnRate({ slo, windowBad: 0, windowTotal: 1000 }), RangeError);
  }
  assert.throws(() => budgetStatus({ slo: 0.99, totalEvents: -1, badEvents: 0 }), RangeError);
  assert.throws(() => budgetStatus({ slo: 0.99, totalEvents: 100.5, badEvents: 0 }), RangeError);
  assert.throws(() => budgetStatus({ slo: 0.99, totalEvents: 100, badEvents: -1 }), RangeError);
  assert.throws(() => budgetStatus({ slo: 0.99, totalEvents: 100, badEvents: 101 }), RangeError);
  assert.throws(() => budgetStatus({ slo: 0.99, totalEvents: 0, badEvents: 1 }), RangeError);
  assert.throws(() => burnRate({ slo: 0.99, windowBad: 11, windowTotal: 10 }), RangeError);
  assert.throws(() => alertDecision({ fastBurn: NaN, slowBurn: 1 }), RangeError);
  assert.throws(() => alertDecision({ fastBurn: -1, slowBurn: 1 }), RangeError);
});

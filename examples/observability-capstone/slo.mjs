// Observability capstone: SLI/SLO/error-budget/burn-rate core.
//
// Exact math: the error budget is not floored and percentages are not
// rounded. With a 99.9% SLO over 500 events the budget is exactly 0.5
// events; flooring it to 0 would report 100% consumed with zero bad events
// and hide the difference between 0 and 1 bad event. A fractional budget
// is meaningful: it is the allowance the observed volume has earned.
//
// No-data result (defined, consistent across all three functions): zero
// observed events means the SLI is unknown, not perfect and not exhausted.
//   budgetStatus -> { hasData: false, budget: 0, remaining: 0,
//                     consumedPct: null, exhausted: false, policy: "no-data" }
//   burnRate     -> null  (not 0: 0 means "observed, no errors")
//   alertDecision-> "no-data" if either burn rate is null/undefined
// Callers must handle the no-data case explicitly instead of reading a
// fabricated 0% / 100% / "normal" signal from an empty window.

function assertSlo(slo) {
  if (typeof slo !== "number" || !Number.isFinite(slo) || slo <= 0 || slo >= 1) {
    throw new RangeError("slo must be between 0 and 1");
  }
}

function assertCount(name, value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative integer count`);
  }
}

export function errorBudget({ slo, totalEvents }) {
  assertSlo(slo);
  assertCount("totalEvents", totalEvents);
  // Algebraically totalEvents * (1 - slo), written this way because
  // 1 - 0.999 is not exact in binary floating point and the error is
  // amplified by large volumes (1e6 events -> 1000.0000000000009).
  return totalEvents - totalEvents * slo;
}

export function budgetStatus({ slo, totalEvents, badEvents }) {
  assertCount("badEvents", badEvents);
  const budget = errorBudget({ slo, totalEvents }); // validates slo + total
  if (badEvents > totalEvents) {
    throw new RangeError("badEvents must not exceed totalEvents");
  }
  if (totalEvents === 0) {
    return {
      hasData: false,
      budget: 0,
      remaining: 0,
      consumedPct: null,
      exhausted: false,
      policy: "no-data",
    };
  }
  const remaining = budget - badEvents;
  // Exhausted means no allowance is left: fully consumed (remaining === 0)
  // counts, not only overspent. budget > 0 whenever totalEvents > 0.
  const exhausted = remaining <= 0;
  return {
    hasData: true,
    budget,
    remaining,
    consumedPct: (badEvents / budget) * 100,
    exhausted,
    policy: exhausted ? "freeze-launches-reliability-work" : "normal-velocity",
  };
}

export function burnRate({ slo, windowBad, windowTotal }) {
  assertSlo(slo);
  assertCount("windowBad", windowBad);
  assertCount("windowTotal", windowTotal);
  if (windowBad > windowTotal) {
    throw new RangeError("windowBad must not exceed windowTotal");
  }
  if (windowTotal === 0) return null; // no data: unknown, not zero burn
  // Bad events over the budget this window earned; algebraically
  // (windowBad / windowTotal) / (1 - slo). 1 = sustainable pace.
  return windowBad / errorBudget({ slo, totalEvents: windowTotal });
}

export function alertDecision({ fastBurn, slowBurn }) {
  // A missing burn rate means a window had no data; a multi-window decision
  // cannot be made from half the evidence, so say so instead of "none".
  if (fastBurn == null || slowBurn == null) return "no-data";
  for (const [name, value] of [["fastBurn", fastBurn], ["slowBurn", slowBurn]]) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new RangeError(`${name} must be a finite non-negative burn rate or null`);
    }
  }
  if (fastBurn >= 14.4 && slowBurn >= 6) return "page";
  if (slowBurn >= 3) return "ticket";
  return "none";
}

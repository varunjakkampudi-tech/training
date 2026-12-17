// Observability capstone: SLI/SLO/error-budget/burn-rate core.
export function errorBudget({ slo, totalEvents }) {
  if (slo <= 0 || slo >= 1) throw new Error("slo must be between 0 and 1");
  return Math.floor(totalEvents * (1 - slo));
}

export function budgetStatus({ slo, totalEvents, badEvents }) {
  const budget = errorBudget({ slo, totalEvents });
  const remaining = budget - badEvents;
  return {
    budget,
    remaining,
    consumedPct: budget === 0 ? 100 : Math.round((badEvents / budget) * 100),
    exhausted: remaining < 0,
    policy: remaining < 0 ? "freeze-launches-reliability-work" : "normal-velocity",
  };
}

export function burnRate({ slo, windowBad, windowTotal }) {
  if (windowTotal === 0) return 0;
  const errorRate = windowBad / windowTotal;
  return errorRate / (1 - slo); // 1 = budget consumed exactly at sustainable pace
}

export function alertDecision({ fastBurn, slowBurn }) {
  if (fastBurn >= 14.4 && slowBurn >= 6) return "page";
  if (slowBurn >= 3) return "ticket";
  return "none";
}

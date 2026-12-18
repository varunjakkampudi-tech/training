// CI/CD capstone core: pipeline gate + canary promotion decision.
//
// Fail closed throughout: missing, malformed or stale evidence never
// deploys and never promotes.

// Required evidence is defined by policy here, independently of the stage
// results handed to the gate. A stage result cannot declare itself
// optional, and omitting a required stage blocks deployment just like a
// failure does. Extend this list in code review, not from pipeline output.
export const REQUIRED_STAGES = Object.freeze(["unit", "security-scan"]);

export function pipelineGate(stages) {
  const results = Array.isArray(stages) ? stages : [];
  const blockedBy = REQUIRED_STAGES.filter((name) => {
    const entries = results.filter((s) => s && s.name === name);
    // Deploy needs at least one passing result and no non-passing result
    // (fail, skipped, or anything unrecognised) for each required stage.
    return entries.length === 0 || entries.some((s) => s.status !== "pass");
  });
  return { deploy: blockedBy.length === 0, blockedBy };
}

const DEFAULT_MAX_AGE_MS = 5 * 60 * 1000;

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

// Metrics must be present, finite, in range and fresh. Anything else holds
// promotion ("wait-more-data"); only valid, fresh, breaching metrics roll
// back. `observedAt`/`now` are epoch milliseconds; `maxAgeMs` bounds how
// old the observation may be.
export function canaryDecision(input) {
  const {
    errorRate,
    baselineErrorRate,
    p95Ms,
    baselineP95Ms,
    minSamples,
    samples,
    observedAt,
    now,
    maxAgeMs = DEFAULT_MAX_AGE_MS,
  } = input ?? {};

  const valid =
    isFiniteNumber(errorRate) && errorRate >= 0 && errorRate <= 1 &&
    isFiniteNumber(baselineErrorRate) && baselineErrorRate >= 0 && baselineErrorRate <= 1 &&
    isFiniteNumber(p95Ms) && p95Ms > 0 &&
    isFiniteNumber(baselineP95Ms) && baselineP95Ms > 0 &&
    isFiniteNumber(samples) && samples >= 0 &&
    isFiniteNumber(minSamples) && minSamples > 0 &&
    isFiniteNumber(observedAt) && isFiniteNumber(now) &&
    isFiniteNumber(maxAgeMs) && maxAgeMs > 0;
  if (!valid) return "wait-more-data";

  const ageMs = now - observedAt;
  if (ageMs < 0 || ageMs > maxAgeMs) return "wait-more-data"; // stale or future-dated
  if (samples < minSamples) return "wait-more-data";
  if (errorRate > baselineErrorRate * 2 || errorRate > 0.05) return "rollback";
  if (p95Ms > baselineP95Ms * 1.5) return "rollback";
  return "promote";
}

export function immutableTag(input) {
  const { version, gitSha } = input ?? {};
  if (typeof version !== "string" || !version.trim() ||
      typeof gitSha !== "string" || gitSha.trim().length < 7) {
    throw new Error("version and sha required");
  }
  return `${version}-${gitSha.slice(0, 7)}`; // never 'latest'
}

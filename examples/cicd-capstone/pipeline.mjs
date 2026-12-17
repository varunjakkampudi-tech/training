// CI/CD capstone core: pipeline gate + canary promotion decision.
export function pipelineGate(stages) {
  // stages: [{name, status: 'pass'|'fail'|'skipped', required}]
  const failed = stages.filter((s) => s.required && s.status !== "pass");
  return { deploy: failed.length === 0, blockedBy: failed.map((s) => s.name) };
}

export function canaryDecision({ errorRate, baselineErrorRate, p95Ms, baselineP95Ms, minSamples, samples }) {
  if (samples < minSamples) return "wait-more-data";
  if (errorRate > baselineErrorRate * 2 || errorRate > 0.05) return "rollback";
  if (p95Ms > baselineP95Ms * 1.5) return "rollback";
  return "promote";
}

export function immutableTag({ version, gitSha }) {
  if (!version || !gitSha) throw new Error("version and sha required");
  return `${version}-${gitSha.slice(0, 7)}`; // never 'latest'
}

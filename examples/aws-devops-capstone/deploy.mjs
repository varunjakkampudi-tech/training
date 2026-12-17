// AWS DevOps capstone: deployment strategy + rollback decision core.
export function chooseStrategy({ platform, risk, needsInstantRollback }) {
  if (needsInstantRollback || risk === "high") return platform === "lambda" ? "canary-alias-weighted" : "blue-green";
  if (risk === "medium") return "canary";
  return "rolling";
}

export function rollbackDecision({ errorRatePct, baselinePct, alarmFiring, minutesSinceDeploy }) {
  if (alarmFiring && errorRatePct > baselinePct * 2) return { action: "auto-rollback", reason: "alarm + error spike" };
  if (errorRatePct > baselinePct * 5) return { action: "auto-rollback", reason: "error rate 5x baseline" };
  if (minutesSinceDeploy < 5) return { action: "wait", reason: "insufficient data" };
  return { action: "continue", reason: "within baseline" };
}

export function drStrategy({ rtoMinutes, rpoMinutes, budget }) {
  if (rtoMinutes <= 5 && rpoMinutes <= 1) return "active-active";
  if (rtoMinutes <= 60) return budget === "high" ? "warm-standby" : "pilot-light";
  return "backup-restore";
}

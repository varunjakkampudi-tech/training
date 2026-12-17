import assert from "node:assert/strict";
import test from "node:test";
import { chooseStrategy, rollbackDecision, drStrategy } from "./aws-devops-capstone/deploy.mjs";

test("strategy by risk/platform", () => {
  assert.equal(chooseStrategy({ platform: "ecs", risk: "high" }), "blue-green");
  assert.equal(chooseStrategy({ platform: "lambda", risk: "high" }), "canary-alias-weighted");
  assert.equal(chooseStrategy({ platform: "ec2", risk: "low" }), "rolling");
});

test("auto rollback on alarm spike", () => {
  assert.equal(rollbackDecision({ errorRatePct: 6, baselinePct: 1, alarmFiring: true, minutesSinceDeploy: 10 }).action, "auto-rollback");
  assert.equal(rollbackDecision({ errorRatePct: 1.1, baselinePct: 1, alarmFiring: false, minutesSinceDeploy: 30 }).action, "continue");
});

test("DR by RTO/RPO", () => {
  assert.equal(drStrategy({ rtoMinutes: 5, rpoMinutes: 0, budget: "high" }), "active-active");
  assert.equal(drStrategy({ rtoMinutes: 30, rpoMinutes: 15, budget: "low" }), "pilot-light");
  assert.equal(drStrategy({ rtoMinutes: 1440, rpoMinutes: 1440, budget: "low" }), "backup-restore");
});

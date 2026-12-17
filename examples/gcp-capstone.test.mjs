import assert from "node:assert/strict";
import test from "node:test";
import { structuredLog, logQuery, sinkDecision } from "./gcp-capstone/query.mjs";

test("structured log carries trace correlation", () => {
  const e = structuredLog({ severity: "ERROR", message: "db timeout", projectId: "p1", traceId: "abc", spanId: "s1" });
  assert.equal(e["logging.googleapis.com/trace"], "projects/p1/traces/abc");
  assert.equal(e.severity, "ERROR");
});

test("query builder composes filters", () => {
  const q = logQuery({ resourceType: "cloud_run_revision", service: "api", minSeverity: "ERROR", contains: "timeout" });
  assert.match(q, /resource\.type="cloud_run_revision"/);
  assert.match(q, /severity>=ERROR/);
  assert.match(q, /"timeout"/);
});

test("sink routing protects audit, excludes noise", () => {
  assert.equal(sinkDecision({ isAudit: true }), "required-bucket-400d");
  assert.equal(sinkDecision({ isHealthCheck: true }), "exclude-no-ingest-charge");
  assert.equal(sinkDecision({ severity: "INFO" }), "default-bucket");
});

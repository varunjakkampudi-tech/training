import assert from "node:assert/strict";
import test from "node:test";
import { lintManifest } from "./kubernetes-capstone/lint.mjs";

test("production manifest passes", () => {
  const yaml = `apiVersion: apps/v1
kind: Deployment
metadata: { name: api, namespace: prod }
spec:
  template:
    spec:
      containers:
      - name: api
        image: registry/api:1.4.0-abcdef1
        readinessProbe: { httpGet: { path: /health, port: 3000 } }
        livenessProbe: { httpGet: { path: /live, port: 3000 } }
        resources:
          requests: { cpu: 250m, memory: 256Mi }
          limits: { cpu: 500m, memory: 512Mi }
        securityContext: { runAsNonRoot: true }`;
  assert.deepEqual(lintManifest(yaml), { ok: true, issues: [] });
});

test("bad manifest flagged", () => {
  const r = lintManifest("kind: Pod\nspec:\n  hostNetwork: true\n  containers:\n  - image: api:latest\n    securityContext: { privileged: true }");
  assert.equal(r.ok, false);
  assert.ok(r.issues.length >= 5);
});

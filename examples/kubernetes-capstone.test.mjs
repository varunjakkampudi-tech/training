import assert from "node:assert/strict";
import test from "node:test";
import { lintManifest } from "./kubernetes-capstone/lint.mjs";

const DIGEST = `sha256:${"0123456789abcdef".repeat(4)}`;

function manifest({
  image = `registry/api:1.4.0@${DIGEST}`,
  namespace = "prod",
  securityContext = "{ runAsNonRoot: true }",
  extra = "",
} = {}) {
  return `apiVersion: apps/v1
kind: Deployment
metadata: { name: api, namespace: ${namespace} }
spec:
  template:
    spec:
      containers:
      - name: api
        image: ${image}
        readinessProbe: { httpGet: { path: /health, port: 3000 } }
        livenessProbe: { httpGet: { path: /live, port: 3000 } }
        resources:
          requests: { cpu: 250m, memory: 256Mi }
          limits: { cpu: 500m, memory: 512Mi }
        securityContext: ${securityContext}${extra}`;
}

test("production manifest passes", () => {
  assert.deepEqual(lintManifest(manifest()), { ok: true, issues: [] });
});

test("bad manifest flagged", () => {
  const r = lintManifest("kind: Pod\nspec:\n  hostNetwork: true\n  containers:\n  - image: api:latest\n    securityContext: { privileged: true }");
  assert.equal(r.ok, false);
  assert.ok(r.issues.length >= 5);
});

test("comment-only manifest is rejected, however complete the comments look", () => {
  const yaml = `# apiVersion: apps/v1
# kind: Deployment
# metadata: { name: api, namespace: prod }
# image: registry/api@${DIGEST}
# readinessProbe: {} livenessProbe: {} resources: { requests: {}, limits: {} }
# runAsNonRoot: true`;
  const r = lintManifest(yaml);
  assert.equal(r.ok, false);
  assert.match(r.issues[0], /empty or comment-only/);
  assert.equal(lintManifest("").ok, false);
  assert.equal(lintManifest("  \n\n").ok, false);
});

test("keywords in comments do not satisfy checks on a real manifest", () => {
  const yaml = `# readinessProbe: { httpGet: { path: /health, port: 3000 } }
# livenessProbe: { httpGet: { path: /live, port: 3000 } }
# resources: { requests: { cpu: 1 }, limits: { cpu: 2 } }
# namespace: prod
# image: registry/api@${DIGEST}
apiVersion: v1
kind: Pod
metadata: { name: api }
spec:
  containers:
  - name: api
    image: registry/api:1.4.0
    securityContext: { runAsNonRoot: true }`;
  const r = lintManifest(yaml);
  assert.equal(r.ok, false);
  assert.ok(r.issues.some((i) => i.includes("not pinned by digest")), r.issues.join("; "));
  assert.ok(r.issues.some((i) => i.includes("missing readinessProbe")), r.issues.join("; "));
  assert.ok(r.issues.some((i) => i.includes("missing livenessProbe")), r.issues.join("; "));
  assert.ok(r.issues.some((i) => i.includes("missing resource requests")), r.issues.join("; "));
  assert.ok(r.issues.some((i) => i.includes("no namespace")), r.issues.join("; "));
});

test("dangerous words in comments do not fail a valid manifest", () => {
  const yaml = `# hostNetwork: true\n# privileged: true\n# image: api:latest\n${manifest()}`;
  assert.deepEqual(lintManifest(yaml), { ok: true, issues: [] });
});

test("malformed YAML-ish input is rejected, not linted by keyword", () => {
  const cases = [
    "just some words", // no mapping at all
    "kind Deployment\nmetadata: { name: api }", // missing colon
    "kind: Deployment\nmetadata: { name: api, namespace: prod", // unclosed flow mapping
    'kind: Deployment\nmetadata: { name: "api }', // unclosed quote
    "kind: Deployment\n\tmetadata: { name: api }", // tab indentation
    "kind: Deployment\nmetadata:\n    name: api\n  namespace: prod", // inconsistent indentation
    "kind: Deployment\nkind: Pod", // duplicate key
    "kind: Deployment\nmetadata: name: api", // mapping value inside a plain scalar
    "- name: api\n- name: worker", // top level is a list, not a manifest mapping
  ];
  for (const yaml of cases) {
    const r = lintManifest(yaml);
    assert.equal(r.ok, false, yaml);
    assert.match(r.issues[0], /^invalid manifest:/, yaml);
  }
});

test("unsupported YAML constructs are rejected instead of guessed", () => {
  const anchored = manifest().replace("image: registry", "image: &img registry");
  assert.match(lintManifest(anchored).issues[0], /unsupported/);
  const multiDoc = `${manifest()}\n---\nkind: Pod`;
  assert.match(lintManifest(multiDoc).issues[0], /multi-document/);
});

test("only a digest counts as pinned; tags are mutable", () => {
  for (const image of [
    "registry/api:latest",
    "registry/api:1.4.0",
    "registry/api:1.4.0-abcdef1", // version + commit tag is still a tag
    "registry/api",
    "registry/api@sha256:abc123", // truncated digest
    `registry/api@sha256:${"0123456789ABCDEF".repeat(4)}`, // uppercase hex is not a valid digest
    `registry/api@sha512:${"0123456789abcdef".repeat(8)}`, // wrong algorithm label
  ]) {
    const r = lintManifest(manifest({ image }));
    assert.equal(r.ok, false, image);
    assert.ok(r.issues.some((i) => i.includes("not pinned by digest")), image);
  }
  // Tag plus digest is pinned by the digest.
  assert.equal(lintManifest(manifest({ image: `registry/api@${DIGEST}` })).ok, true);
});

test("quoted or YAML-1.1 booleans do not count as runAsNonRoot", () => {
  for (const securityContext of ['{ runAsNonRoot: "true" }', "{ runAsNonRoot: yes }", "{ runAsNonRoot: false }"]) {
    const r = lintManifest(manifest({ securityContext }));
    assert.equal(r.ok, false, securityContext);
    assert.ok(r.issues.some((i) => i.includes("runAsNonRoot")), securityContext);
  }
});

test("default namespace does not count as a namespace", () => {
  const r = lintManifest(manifest({ namespace: "default" }));
  assert.equal(r.ok, false);
  assert.ok(r.issues.some((i) => i.includes("no namespace")));
});

test("pod-level runAsNonRoot applies, container override to false fails", () => {
  const podLevel = manifest({ securityContext: "{}" }).replace(
    "    spec:\n      containers:",
    "    spec:\n      securityContext: { runAsNonRoot: true }\n      containers:",
  );
  assert.deepEqual(lintManifest(podLevel), { ok: true, issues: [] });
  const overridden = podLevel.replace(
    "securityContext: {}",
    "securityContext: { runAsNonRoot: false }",
  );
  const r = lintManifest(overridden);
  assert.equal(r.ok, false);
  assert.ok(r.issues.some((i) => i.includes("runAsNonRoot")));
});

test("every container image must be digest-pinned, including init containers", () => {
  const withInit = manifest().replace(
    "      containers:",
    `      initContainers:
      - name: migrate
        image: registry/migrate:2.0.0
        securityContext: { runAsNonRoot: true }
      containers:`,
  );
  const r = lintManifest(withInit);
  assert.equal(r.ok, false);
  assert.ok(r.issues.some((i) => i.includes('"migrate"') && i.includes("not pinned by digest")), r.issues.join("; "));
});

import assert from "node:assert/strict";
import test from "node:test";
import { auditHtml } from "./seo-capstone/audit.mjs";

const good = `<!doctype html><html lang="en"><head>
<title>Best Gym in Chinnamiram | WildHub</title>
<meta name="description" content="Train with certified coaches.">
<link rel="canonical" href="https://example.com/gym">
<script type="application/ld+json">{"@type":"LocalBusiness"}</script>
</head><body><h1>WildHub Gym</h1><img src="a.webp" alt="Training floor"></body></html>`;

test("clean page passes audit", () => {
  assert.deepEqual(auditHtml(good, "https://example.com/gym"), { ok: true, issues: [] });
});

test("problems are reported specifically", () => {
  const bad = `<html><head><meta name="keywords" content="gym"></head><body><h1>A</h1><h1>B</h1><img src="x.png"></body></html>`;
  const result = auditHtml(bad, "https://example.com/");
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.includes("missing title")));
  assert.ok(result.issues.some((i) => i.includes("meta keywords")));
  assert.ok(result.issues.some((i) => i.includes("missing alt")));
});

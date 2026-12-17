import assert from "node:assert/strict";
import test from "node:test";
import { pickStrategy, withFallback } from "./cross-browser-capstone/features.mjs";

test("baseline decision rule", () => {
  assert.equal(pickStrategy({ baseline: "widely" }), "use-freely");
  assert.equal(pickStrategy({ baseline: "newly", hasFallback: true }), "use-with-fallback");
  assert.equal(pickStrategy({ baseline: "limited", audienceShare: 20 }), "polyfill-or-avoid");
  assert.equal(pickStrategy({ baseline: "limited", audienceShare: 1 }), "feature-detect-optional-enhancement");
});

test("feature detection picks path by capability", () => {
  assert.equal(withFallback({ features: { dialog: true } }, "dialog", () => "native", () => "custom"), "native");
  assert.equal(withFallback({ features: {} }, "dialog", () => "native", () => "custom"), "custom");
});

// Cross-browser capstone: capability-based decisions, never UA sniffing.
export function pickStrategy({ baseline, audienceShare = 0, hasFallback = false }) {
  if (baseline === "widely") return "use-freely";
  if (baseline === "newly") return hasFallback ? "use-with-fallback" : "add-fallback-first";
  // limited availability
  if (audienceShare > 5) return hasFallback ? "feature-detect-with-fallback" : "polyfill-or-avoid";
  return "feature-detect-optional-enhancement";
}

export function supports(env, feature) {
  // env stands in for window/CSS in tests
  return Boolean(env?.features?.[feature]);
}

export function withFallback(env, feature, enhanced, fallback) {
  return supports(env, feature) ? enhanced() : fallback();
}

// Kubernetes capstone: production manifest lint (text-level checks).
export function lintManifest(yaml) {
  const issues = [];
  if (/image:\s*\S+:latest\b/.test(yaml) || /image:\s*[^\s:]+(\s|$)/m.test(yaml)) issues.push("image not pinned to immutable tag/digest");
  if (!/readinessProbe:/.test(yaml)) issues.push("missing readinessProbe");
  if (!/livenessProbe:/.test(yaml)) issues.push("missing livenessProbe");
  if (!/resources:[\s\S]*?requests:/.test(yaml)) issues.push("missing resource requests");
  if (!/resources:[\s\S]*?limits:/.test(yaml)) issues.push("missing resource limits");
  if (!/runAsNonRoot:\s*true/.test(yaml)) issues.push("runAsNonRoot not set");
  if (/privileged:\s*true/.test(yaml)) issues.push("privileged container");
  if (/hostNetwork:\s*true/.test(yaml)) issues.push("hostNetwork enabled");
  if (!/namespace:/.test(yaml)) issues.push("no namespace (default namespace in prod)");
  return { ok: issues.length === 0, issues };
}

// Docker capstone: Dockerfile production lint.
export function lintDockerfile(text) {
  const issues = [];
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const froms = lines.filter((l) => /^FROM /i.test(l));
  if (!froms.length) issues.push("missing FROM");
  for (const f of froms) {
    if (/:latest\b/i.test(f) || !/[:@]/.test(f.split(/\s+/)[1] ?? "")) issues.push(`unpinned base image: ${f}`);
  }
  if (!lines.some((l) => /^USER (?!root\b)/i.test(l))) issues.push("no non-root USER");
  if (!lines.some((l) => /^HEALTHCHECK /i.test(l))) issues.push("no HEALTHCHECK");
  if (lines.some((l) => /^(ENV|ARG) .*?(PASSWORD|SECRET|TOKEN|KEY)=/i.test(l))) issues.push("secret in ENV/ARG leaks into image history");
  if (lines.some((l) => /^COPY \. \./.test(l)) && !lines.some((l) => /package.*json|requirements|go\.mod/i.test(l))) {
    issues.push("COPY . . before dependency layer breaks build cache");
  }
  if (lines.some((l) => /^ADD https?:/i.test(l))) issues.push("ADD remote URL: use curl with checksum instead");
  return { ok: issues.length === 0, issues };
}

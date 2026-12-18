// Docker capstone: Dockerfile production lint.
export function lintDockerfile(text) {
  const issues = [];
  // Join "\" line continuations so one instruction is one line.
  const lines = text.replace(/\\\r?\n/g, " ").split("\n")
    .map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const froms = lines.filter((l) => /^FROM /i.test(l));
  if (!froms.length) issues.push("missing FROM");
  for (const f of froms) {
    if (/:latest\b/i.test(f) || !/[:@]/.test(f.split(/\s+/)[1] ?? "")) issues.push(`unpinned base image: ${f}`);
  }
  if (!lines.some((l) => /^USER (?!root\b)/i.test(l))) issues.push("no non-root USER");
  if (!lines.some((l) => /^HEALTHCHECK /i.test(l))) issues.push("no HEALTHCHECK");
  // ENV/ARG values are inspectable in image history, with or without "=".
  if (lines.some((l) => /^(ENV|ARG)\s+\S*?(^|_)(PASSWORD|SECRET|TOKEN|KEY)($|_|=|\s)/i.test(l))) {
    issues.push("secret in ENV/ARG leaks into image history");
  }
  // A BuildKit secret mount is not itself written into the image layer
  // or history, but the RUN process can read it. Copying or redirecting
  // it into the filesystem puts it in the layer like any other file.
  if (lines.some((l) => /--mount=type=secret\b/i.test(l)
    && /\/run\/secrets\//.test(l)
    && /(\bcp\b|\bmv\b|\binstall\b|\btee\b|>>?)/.test(l.replace(/\d*>>?\s*\/dev\/null/g, "")))) {
    issues.push("copying a mounted build secret into the filesystem puts it in the image layer");
  }
  if (lines.some((l) => /^COPY \. \./.test(l)) && !lines.some((l) => /package.*json|requirements|go\.mod/i.test(l))) {
    issues.push("COPY . . before dependency layer breaks build cache");
  }
  if (lines.some((l) => /^ADD https?:/i.test(l))) issues.push("ADD remote URL: use curl with checksum instead");
  return { ok: issues.length === 0, issues };
}

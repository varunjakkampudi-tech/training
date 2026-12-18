// Kubernetes capstone: production manifest lint.
//
// This is a minimal structural parser for a YAML subset, not a YAML
// implementation and not schema validation. Supported: one document,
// block mappings, block sequences ("- item"), flow mappings/sequences
// ({a: b}, [a, b]), plain/single-quoted/double-quoted scalars, and
// comments. Anchors, aliases, tags, block scalars (| and >), directives,
// complex/quoted keys, and multi-document files are rejected as
// unsupported rather than guessed at. Checks run on the parsed structure,
// so keywords inside comments or strings never satisfy a check. For real
// manifests, pair this with server-side validation (kubectl apply
// --dry-run=server, kubeconform, or a policy engine) — this lint only
// covers the production rules below.
//
// "Pinned" here means pinned by digest: name@sha256:<64 hex chars>. A tag,
// even a version-looking one, is mutable and does not count.

const KEY_PATTERN = /^([A-Za-z0-9][A-Za-z0-9_.\-/]*):(?:[ \t]+(.*))?$/;
const DIGEST_IMAGE = /^\S+@sha256:[0-9a-f]{64}$/;

function stripComment(line) {
  let single = false;
  let double = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (double && ch === "\\") i++;
    else if (!single && ch === '"') double = !double;
    else if (!double && ch === "'") single = !single;
    else if (!single && !double && ch === "#" && (i === 0 || line[i - 1] === " " || line[i - 1] === "\t")) {
      return line.slice(0, i);
    }
  }
  return line;
}

function splitTopLevel(text, lineNo) {
  const parts = [];
  let depth = 0;
  let single = false;
  let double = false;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (double && ch === "\\") i++;
    else if (!single && ch === '"') double = !double;
    else if (!double && ch === "'") single = !single;
    else if (!single && !double && (ch === "{" || ch === "[")) depth++;
    else if (!single && !double && (ch === "}" || ch === "]")) depth--;
    else if (!single && !double && ch === "," && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
    if (depth < 0) throw new Error(`line ${lineNo}: unbalanced flow collection`);
  }
  if (single || double) throw new Error(`line ${lineNo}: unclosed quoted string`);
  if (depth !== 0) throw new Error(`line ${lineNo}: unclosed flow collection`);
  parts.push(text.slice(start));
  return parts;
}

function parseInline(rawValue, lineNo) {
  const value = rawValue.trim();
  if (value === "") throw new Error(`line ${lineNo}: missing value`);
  if (/^[&*!|>%@`]/.test(value)) {
    throw new Error(`line ${lineNo}: unsupported YAML construct starting with "${value[0]}"`);
  }
  if (value.startsWith("{")) {
    if (!value.endsWith("}")) throw new Error(`line ${lineNo}: unclosed flow mapping`);
    const inner = value.slice(1, -1).trim();
    const map = Object.create(null);
    if (inner === "") return map;
    for (const part of splitTopLevel(inner, lineNo)) {
      const entry = part.trim().match(KEY_PATTERN);
      if (!entry || entry[2] === undefined) {
        throw new Error(`line ${lineNo}: malformed flow mapping entry "${part.trim()}"`);
      }
      if (entry[1] in map) throw new Error(`line ${lineNo}: duplicate key "${entry[1]}"`);
      map[entry[1]] = parseInline(entry[2], lineNo);
    }
    return map;
  }
  if (value.startsWith("[")) {
    if (!value.endsWith("]")) throw new Error(`line ${lineNo}: unclosed flow sequence`);
    const inner = value.slice(1, -1).trim();
    if (inner === "") return [];
    return splitTopLevel(inner, lineNo).map((part) => parseInline(part, lineNo));
  }
  if (value.startsWith('"')) {
    if (!/^"(?:[^"\\]|\\.)*"$/.test(value)) throw new Error(`line ${lineNo}: unclosed or malformed quoted string`);
    try {
      return JSON.parse(value);
    } catch {
      throw new Error(`line ${lineNo}: malformed quoted string`);
    }
  }
  if (value.startsWith("'")) {
    if (!/^'(?:[^']|'')*'$/.test(value)) throw new Error(`line ${lineNo}: unclosed or malformed quoted string`);
    return value.slice(1, -1).replace(/''/g, "'");
  }
  if (value.includes(": ") || value.endsWith(":")) {
    throw new Error(`line ${lineNo}: malformed plain scalar "${value}" (quote values containing ": ")`);
  }
  if (value === "true") return true;
  if (value === "false") return false;
  if (value === "null" || value === "~") return null;
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(value)) return Number(value);
  return value;
}

function parseManifest(yaml) {
  if (typeof yaml !== "string") throw new Error("manifest must be a string");
  const lines = [];
  yaml.split(/\r?\n/).forEach((raw, index) => {
    const lineNo = index + 1;
    const leading = raw.match(/^[ \t]*/)[0];
    if (leading.includes("\t")) throw new Error(`line ${lineNo}: tab indentation is not allowed`);
    const text = stripComment(raw).replace(/[ \t]+$/, "");
    if (text.trim() === "") return;
    const indent = text.match(/^ */)[0].length;
    lines.push({ indent, content: text.slice(indent), lineNo });
  });
  if (lines.length === 0) throw new Error("manifest is empty or comment-only");
  if (lines[0].content.startsWith("%")) throw new Error("YAML directives are unsupported");
  if (lines[0].content === "---") lines.shift();
  if (lines.length > 0 && lines[lines.length - 1].content === "...") lines.pop();
  if (lines.length === 0) throw new Error("manifest is empty or comment-only");
  if (lines.some((line) => line.content === "---" || line.content.startsWith("--- "))) {
    throw new Error("multi-document manifests are unsupported; lint one document at a time");
  }
  if (lines[0].indent !== 0) throw new Error(`line ${lines[0].lineNo}: top-level mapping must start at column 0`);

  let pos = 0;
  const peek = () => lines[pos];
  const isSequenceItem = (line) => line.content === "-" || line.content.startsWith("- ");

  function parseBlock(indent) {
    const line = peek();
    if (!line || line.indent !== indent) {
      throw new Error(`line ${line?.lineNo ?? "?"}: inconsistent indentation`);
    }
    if (isSequenceItem(line)) return parseSequence(indent);
    if (KEY_PATTERN.test(line.content)) return parseMapping(indent);
    throw new Error(`line ${line.lineNo}: expected a mapping entry, got "${line.content}"`);
  }

  function parseMapping(indent, firstEntry = null) {
    const map = Object.create(null);
    let pending = firstEntry;
    while (true) {
      let entryLine;
      if (pending) {
        entryLine = pending;
        pending = null;
      } else {
        const line = peek();
        if (!line || line.indent < indent || isSequenceItem(line)) break;
        if (line.indent > indent) throw new Error(`line ${line.lineNo}: inconsistent indentation`);
        entryLine = line;
        pos++;
      }
      const match = entryLine.content.match(KEY_PATTERN);
      if (!match) throw new Error(`line ${entryLine.lineNo}: malformed mapping entry "${entryLine.content}"`);
      const [, key, inlineValue] = match;
      if (key in map) throw new Error(`line ${entryLine.lineNo}: duplicate key "${key}"`);
      if (inlineValue !== undefined && inlineValue.trim() !== "") {
        map[key] = parseInline(inlineValue, entryLine.lineNo);
        const next = peek();
        if (next && next.indent > indent) {
          throw new Error(`line ${next.lineNo}: unexpected indentation after a scalar value`);
        }
      } else {
        const next = peek();
        if (!next || next.indent < indent || (next.indent === indent && !isSequenceItem(next))) {
          map[key] = null;
        } else if (next.indent === indent && isSequenceItem(next)) {
          map[key] = parseSequence(indent); // sequences may align with their key
        } else {
          map[key] = parseBlock(next.indent);
        }
      }
    }
    return map;
  }

  function parseSequence(indent) {
    const items = [];
    while (true) {
      const line = peek();
      if (!line || line.indent !== indent || !isSequenceItem(line)) break;
      pos++;
      if (line.content === "-") {
        const next = peek();
        items.push(next && next.indent > indent ? parseBlock(next.indent) : null);
        continue;
      }
      const rest = line.content.slice(2);
      if (rest.startsWith("- ") || rest === "-") {
        throw new Error(`line ${line.lineNo}: nested inline sequences are unsupported`);
      }
      const contentColumn = indent + (line.content.length - rest.trimStart().length);
      const item = { content: rest.trimStart(), lineNo: line.lineNo };
      if (KEY_PATTERN.test(item.content)) {
        items.push(parseMapping(contentColumn, item));
      } else {
        items.push(parseInline(item.content, line.lineNo));
        const next = peek();
        if (next && next.indent > indent) {
          throw new Error(`line ${next.lineNo}: unexpected indentation after a scalar list item`);
        }
      }
    }
    return items;
  }

  const document = parseBlock(0);
  if (pos < lines.length) {
    throw new Error(`line ${lines[pos].lineNo}: unexpected content or inconsistent indentation`);
  }
  if (document === null || typeof document !== "object" || Array.isArray(document)) {
    throw new Error("top level of a manifest must be a mapping");
  }
  return document;
}

const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyMap = (value) => isMap(value) && Object.keys(value).length > 0;
const isNonEmptyString = (value) => typeof value === "string" && value.trim() !== "";

export function lintManifest(yaml) {
  let doc;
  try {
    doc = parseManifest(yaml);
  } catch (err) {
    return { ok: false, issues: [`invalid manifest: ${err.message}`] };
  }
  const issues = [];
  if (!isNonEmptyString(doc.apiVersion)) issues.push("missing apiVersion");
  if (!isNonEmptyString(doc.kind)) issues.push("missing kind");
  const metadata = isMap(doc.metadata) ? doc.metadata : {};
  if (!isNonEmptyString(metadata.name)) issues.push("missing metadata.name");
  if (!isNonEmptyString(metadata.namespace) || metadata.namespace === "default") {
    issues.push("no namespace (default namespace in prod)");
  }

  const podSpec = doc.kind === "Pod" ? doc.spec : doc.spec?.template?.spec;
  if (!isMap(podSpec)) {
    issues.push("missing pod spec (spec.template.spec, or spec for a Pod)");
    return { ok: false, issues };
  }
  if (podSpec.hostNetwork === true) issues.push("hostNetwork enabled");
  else if ("hostNetwork" in podSpec && typeof podSpec.hostNetwork !== "boolean") {
    issues.push("hostNetwork must be a boolean");
  }
  const podSecurity = isMap(podSpec.securityContext) ? podSpec.securityContext : {};

  const groups = [
    ["containers", true],
    ["initContainers", false],
    ["ephemeralContainers", false],
  ];
  for (const [field, isMain] of groups) {
    const containers = podSpec[field];
    if (containers === undefined) {
      if (isMain) issues.push("missing containers");
      continue;
    }
    if (!Array.isArray(containers) || containers.length === 0) {
      issues.push(`${field} must be a non-empty list`);
      continue;
    }
    containers.forEach((container, index) => {
      if (!isMap(container)) {
        issues.push(`${field}[${index}] must be a mapping`);
        return;
      }
      const label = isNonEmptyString(container.name) ? `container "${container.name}"` : `${field}[${index}]`;
      if (!isNonEmptyString(container.image)) {
        issues.push(`${label}: missing image`);
      } else if (!DIGEST_IMAGE.test(container.image.trim())) {
        issues.push(`${label}: image not pinned by digest (use name@sha256:<64 hex chars>; tags are mutable)`);
      }
      const security = isMap(container.securityContext) ? container.securityContext : {};
      if (security.privileged === true) issues.push(`${label}: privileged container`);
      else if ("privileged" in security && typeof security.privileged !== "boolean") {
        issues.push(`${label}: privileged must be a boolean`);
      }
      const runAsNonRoot = "runAsNonRoot" in security ? security.runAsNonRoot : podSecurity.runAsNonRoot;
      if (runAsNonRoot !== true) issues.push(`${label}: runAsNonRoot not set`);
      if (!isMain) return;
      if (!isNonEmptyMap(container.readinessProbe)) issues.push(`${label}: missing readinessProbe`);
      if (!isNonEmptyMap(container.livenessProbe)) issues.push(`${label}: missing livenessProbe`);
      const resources = isMap(container.resources) ? container.resources : {};
      if (!isNonEmptyMap(resources.requests)) issues.push(`${label}: missing resource requests`);
      if (!isNonEmptyMap(resources.limits)) issues.push(`${label}: missing resource limits`);
    });
  }
  return { ok: issues.length === 0, issues };
}

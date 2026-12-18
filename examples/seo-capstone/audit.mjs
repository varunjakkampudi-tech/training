// SEO capstone: on-page audit checks for one HTML document.
//
// The checks run on a small parse-aware tokenizer, not text patterns:
// attribute order, single/double/unquoted values, upper-case tag and
// attribute names, ">" inside a quoted value, comments, and the raw
// text of <script>/<style> are all handled the way a browser reads
// them, so valid HTML is not flagged and markup inside comments,
// scripts or attribute values does not count as real elements.
// This is a teaching checker, not a full HTML parser.

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const RAW_TEXT = new Set(["script", "style", "textarea", "title"]);

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (whole, body) => {
    const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
    if (body[0] !== "#") return named[body.toLowerCase()] ?? whole;
    const code = body[1] === "x" || body[1] === "X"
      ? parseInt(body.slice(2), 16)
      : parseInt(body.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
  });
}

function parseHtml(html) {
  const root = { tag: "#root", attrs: new Map(), children: [], parent: null };
  let current = root;
  let i = 0;
  const pushText = (text) => {
    if (text) current.children.push({ tag: "#text", text: decodeEntities(text), attrs: new Map(), children: [], parent: current });
  };
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) { pushText(html.slice(i)); break; }
    pushText(html.slice(i, lt));
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }
    if (html.startsWith("<!", lt) || html.startsWith("<?", lt)) {
      const end = html.indexOf(">", lt);
      i = end === -1 ? html.length : end + 1;
      continue;
    }
    const open = /^<(\/?)([a-zA-Z][^\s/>]*)/.exec(html.slice(lt));
    if (!open) { pushText("<"); i = lt + 1; continue; }
    const tag = open[2].toLowerCase();
    let j = lt + open[0].length;
    if (open[1]) { // closing tag: pop back to the matching open element
      const end = html.indexOf(">", j);
      i = end === -1 ? html.length : end + 1;
      let node = current;
      while (node !== root && node.tag !== tag) node = node.parent;
      if (node !== root) current = node.parent;
      continue;
    }
    const attrs = new Map();
    while (j < html.length) {
      while (j < html.length && /\s/.test(html[j])) j++;
      if (html[j] === ">") { j++; break; }
      if (html[j] === "/" && html[j + 1] === ">") { j += 2; break; }
      if (html[j] === "/") { j++; continue; }
      const nameMatch = /^[^\s=/>]+/.exec(html.slice(j));
      if (!nameMatch) { j++; continue; }
      const name = nameMatch[0].toLowerCase();
      j += nameMatch[0].length;
      while (j < html.length && /\s/.test(html[j])) j++;
      let value = "";
      if (html[j] === "=") {
        j++;
        while (j < html.length && /\s/.test(html[j])) j++;
        const quote = html[j];
        if (quote === '"' || quote === "'") {
          const end = html.indexOf(quote, j + 1);
          value = end === -1 ? html.slice(j + 1) : html.slice(j + 1, end);
          j = end === -1 ? html.length : end + 1;
        } else {
          const valueMatch = /^[^\s>]*/.exec(html.slice(j));
          value = valueMatch[0];
          j += value.length;
        }
      }
      if (!attrs.has(name)) attrs.set(name, decodeEntities(value)); // first wins, as in HTML
    }
    const node = { tag, attrs, children: [], parent: current };
    current.children.push(node);
    i = j;
    if (RAW_TEXT.has(tag)) {
      const close = new RegExp(`</${tag}\\s*>`, "i").exec(html.slice(i));
      const raw = close ? html.slice(i, i + close.index) : html.slice(i);
      const text = tag === "script" || tag === "style" ? raw : decodeEntities(raw);
      node.children.push({ tag: "#text", text, attrs: new Map(), children: [], parent: node });
      i = close ? i + close.index + close[0].length : html.length;
      continue;
    }
    // A self-closing slash on a non-void element is ignored in HTML.
    if (!VOID.has(tag)) current = node;
  }
  return root;
}

function elements(root) {
  const out = [];
  const walk = (node) => {
    for (const child of node.children) {
      if (child.tag === "#text") continue;
      out.push(child);
      walk(child);
    }
  };
  walk(root);
  return out;
}

function textOf(node) {
  let text = "";
  for (const child of node.children) {
    if (child.tag === "#text") text += child.text;
    else if (child.tag !== "script" && child.tag !== "style") text += textOf(child);
  }
  return text;
}

export function auditHtml(html, url) {
  const issues = [];
  const all = elements(parseHtml(html));
  const attr = (el, name) => el.attrs.get(name) ?? "";

  const titleEl = all.find((el) => el.tag === "title");
  const title = titleEl ? textOf(titleEl).trim() : "";
  if (!title) issues.push("missing title");
  else if (title.length < 10 || title.length > 65) issues.push("title length outside 10-65");

  const metas = all.filter((el) => el.tag === "meta");
  const metaNamed = (name) => metas.find(
    (el) => attr(el, "name").trim().toLowerCase() === name,
  );
  const desc = metaNamed("description") ? attr(metaNamed("description"), "content").trim() : "";
  if (!desc) issues.push("missing meta description");

  const canonicalEl = all.find((el) => el.tag === "link"
    && attr(el, "rel").toLowerCase().split(/\s+/).includes("canonical"));
  const canonical = canonicalEl ? attr(canonicalEl, "href").trim() : "";
  if (!canonical) issues.push("missing canonical");
  else if (canonical !== url) issues.push("canonical differs from URL");

  const h1s = all.filter((el) => el.tag === "h1").length;
  if (h1s !== 1) issues.push(`expected one h1, found ${h1s}`);

  // An empty alt="" is the correct markup for a decorative image, and
  // role="presentation"/"none" or aria-hidden removes it from the
  // accessibility tree; only a genuinely absent alt is an issue.
  const missingAlt = all.filter((el) => el.tag === "img"
    && !el.attrs.has("alt")
    && !["presentation", "none"].includes(attr(el, "role").trim().toLowerCase())
    && attr(el, "aria-hidden").trim().toLowerCase() !== "true").length;
  if (missingAlt) issues.push(`${missingAlt} image(s) missing alt`);

  if (metaNamed("keywords")) issues.push("meta keywords present (dead signal, remove)");

  const hasJsonLd = all.some((el) => el.tag === "script"
    && attr(el, "type").trim().toLowerCase().split(";")[0].trim() === "application/ld+json");
  if (!hasJsonLd) issues.push("no JSON-LD structured data");

  return { ok: issues.length === 0, issues };
}

// Accessibility capstone: static checks automation can catch.
// Manual keyboard/screen-reader testing still required.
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
    else if (child.tag === "img") text += child.attrs.get("alt") ?? "";
    else if (child.tag !== "script" && child.tag !== "style") text += textOf(child);
  }
  return text;
}

const nonEmpty = (value) => typeof value === "string" && value.trim() !== "";

export function checkHtml(html) {
  const issues = [];
  const all = elements(parseHtml(html));
  const byId = new Map();
  for (const el of all) {
    const id = el.attrs.get("id");
    if (id && !byId.has(id)) byId.set(id, el);
  }
  // Accessible name from aria-label / aria-labelledby, if either gives one.
  const ariaName = (el) => {
    if (nonEmpty(el.attrs.get("aria-label"))) return true;
    const refs = (el.attrs.get("aria-labelledby") ?? "").split(/\s+/).filter(Boolean);
    return refs.length > 0 && refs.every((id) => {
      const target = byId.get(id);
      return target && (nonEmpty(textOf(target)) || nonEmpty(target.attrs.get("aria-label")));
    });
  };

  const htmlEl = all.find((el) => el.tag === "html");
  const lang = htmlEl?.attrs.get("lang")?.trim() ?? "";
  if (!/^[a-z]+(-[a-z0-9]+)*$/i.test(lang)) issues.push("html missing lang");

  const hasMain = all.some((el) => el.tag === "main"
    || (el.attrs.get("role") ?? "").toLowerCase().split(/\s+/).includes("main"));
  if (!hasMain) issues.push("missing main landmark");

  const labels = all.filter((el) => el.tag === "label");
  for (const input of all.filter((el) => el.tag === "input")) {
    const type = (input.attrs.get("type") ?? "text").trim().toLowerCase();
    if (type === "hidden") continue;
    let labelled = ariaName(input);
    // submit/button/reset take their name from value, image from alt/value.
    if (!labelled && ["submit", "button", "reset"].includes(type)) labelled = nonEmpty(input.attrs.get("value"));
    if (!labelled && type === "image") labelled = nonEmpty(input.attrs.get("alt")) || nonEmpty(input.attrs.get("value"));
    if (!labelled) {
      const id = input.attrs.get("id");
      labelled = labels.some((label) => nonEmpty(textOf(label)) && (
        (id && label.attrs.get("for") === id)
        || (() => { let p = input.parent; while (p) { if (p === label) return true; p = p.parent; } return false; })()
      ));
    }
    if (!labelled) {
      const shown = [...input.attrs].map(([k, v]) => `${k}="${v}"`).join(" ");
      issues.push(`input without label: <input ${shown}>`.slice(0, 80));
    }
  }

  if (all.some((el) => {
    const tabindex = (el.attrs.get("tabindex") ?? "").trim();
    return /^[+-]?\d+$/.test(tabindex) && Number(tabindex) > 0;
  })) issues.push("positive tabindex breaks focus order");

  if (all.some((el) => el.tag === "div" && el.attrs.has("onclick"))) {
    issues.push("div with onclick: use button");
  }

  for (const button of all.filter((el) => el.tag === "button")) {
    if (!nonEmpty(textOf(button)) && !ariaName(button)) {
      issues.push("button without accessible name");
    }
  }
  return { ok: issues.length === 0, issues };
}

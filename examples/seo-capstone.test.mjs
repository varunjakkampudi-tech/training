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

// Valid HTML must not be flagged just because of attribute order,
// quote style, letter case or where the text appears.
const validPages = {
  "content/href before name/rel, single quotes, upper-case tags":
    `<!DOCTYPE HTML><HTML LANG="en"><HEAD><TITLE>Best Gym in Chinnamiram | WildHub</TITLE>
     <META CONTENT='Train with certified coaches.' NAME='description'>
     <LINK HREF='https://example.com/gym' REL='canonical'>
     <SCRIPT TYPE='application/ld+json'>{"@type":"LocalBusiness"}</SCRIPT></HEAD>
     <BODY><H1>WildHub Gym</H1><IMG SRC=a.webp ALT='Training floor'></BODY></HTML>`,
  "unquoted values and spaces around =":
    `<html lang=en><head><title lang="en">Best Gym in Chinnamiram | WildHub</title>
     <meta name = description content = "Train with certified coaches.">
     <link rel = canonical href = https://example.com/gym>
     <script type = application/ld+json>{}</script></head>
     <body><h1 class=hero>WildHub Gym</h1><img src=a.webp alt=Floor></body></html>`,
  "decorative images: empty alt, presentation role, aria-hidden":
    good.replace(`<img src="a.webp" alt="Training floor">`,
      `<img src="a.webp" alt=""><img src="b.webp" role="presentation"><img src="c.webp" aria-hidden="true">`),
  "entities in title, description and canonical":
    `<html lang="en"><head><title>Fish &amp; Chips Near You | Diner</title>
     <meta name="description" content="Fish &amp; chips, 5 &gt; 4 stars.">
     <link rel="canonical" href="https://example.com/menu?a=1&amp;b=2">
     <script type="application/ld+json">{}</script></head>
     <body><h1>Diner</h1></body></html>`,
  "keywords and extra h1 only mentioned in text, comments and scripts":
    good.replace(`<h1>WildHub Gym</h1>`,
      `<h1>WildHub Gym</h1><p>name="keywords" is a dead signal; keep one h1.</p>
       <!-- <h1>Draft</h1><meta name="keywords" content="gym"> -->
       <script>const s = "<h1>x</h1>";</script><input name="keywords" value="gym">`),
  "rel token list containing canonical":
    good.replace(`rel="canonical"`, `rel="alternate canonical"`),
};

for (const [name, html] of Object.entries(validPages)) {
  test(`valid HTML not flagged: ${name}`, () => {
    const url = name.startsWith("entities")
      ? "https://example.com/menu?a=1&b=2"
      : "https://example.com/gym";
    assert.deepEqual(auditHtml(html, url), { ok: true, issues: [] });
  });
}

test("empty description, canonical and title are still flagged", () => {
  const html = `<html><head><title>   </title><meta name="description" content="">
    <link rel="canonical" href=""></head><body><h1>WildHub Gym</h1></body></html>`;
  const r = auditHtml(html, "https://example.com/gym");
  assert.ok(r.issues.some((i) => i.includes("missing title")));
  assert.ok(r.issues.some((i) => i.includes("missing meta description")));
  assert.ok(r.issues.some((i) => i.includes("missing canonical")));
});

test("signals that only exist in comments or text do not count", () => {
  const html = `<html><head><!-- <title>Best Gym in Chinnamiram | WildHub</title>
    <meta name="description" content="x"><link rel="canonical" href="https://example.com/gym"> -->
    </head><body><h1>WildHub Gym</h1><p>application/ld+json goes here</p></body></html>`;
  const r = auditHtml(html, "https://example.com/gym");
  assert.ok(r.issues.some((i) => i.includes("missing title")));
  assert.ok(r.issues.some((i) => i.includes("missing meta description")));
  assert.ok(r.issues.some((i) => i.includes("missing canonical")));
  assert.ok(r.issues.some((i) => i.includes("no JSON-LD")));
});

test("meta keywords is caught whatever the attribute order or case", () => {
  const html = good.replace(`<meta name="description"`,
    `<META CONTENT="gym" NAME="Keywords"><meta name="description"`);
  const r = auditHtml(html, "https://example.com/gym");
  assert.deepEqual(r.issues, ["meta keywords present (dead signal, remove)"]);
});

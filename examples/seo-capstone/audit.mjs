// SEO capstone: on-page audit checks for one HTML document.
export function auditHtml(html, url) {
  const issues = [];
  const title = html.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim() ?? "";
  if (!title) issues.push("missing title");
  else if (title.length < 10 || title.length > 65) issues.push("title length outside 10-65");
  const desc = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)?.[1] ?? "";
  if (!desc) issues.push("missing meta description");
  const canonical = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']*)["']/i)?.[1] ?? "";
  if (!canonical) issues.push("missing canonical");
  else if (canonical !== url) issues.push("canonical differs from URL");
  const h1s = (html.match(/<h1[\s>]/gi) ?? []).length;
  if (h1s !== 1) issues.push(`expected one h1, found ${h1s}`);
  const imgs = html.match(/<img[^>]*>/gi) ?? [];
  const missingAlt = imgs.filter((tag) => !/alt=["'][^"']+["']/i.test(tag)).length;
  if (missingAlt) issues.push(`${missingAlt} image(s) missing alt`);
  if (/name=["']keywords["']/i.test(html)) issues.push("meta keywords present (dead signal, remove)");
  if (!/application\/ld\+json/i.test(html)) issues.push("no JSON-LD structured data");
  return { ok: issues.length === 0, issues };
}

// Accessibility capstone: static checks automation can catch.
// Manual keyboard/screen-reader testing still required.
export function checkHtml(html) {
  const issues = [];
  if (!/<html[^>]+lang=["'][a-z-]+["']/i.test(html)) issues.push("html missing lang");
  if (!/<main[\s>]/i.test(html)) issues.push("missing main landmark");
  const inputs = html.match(/<input[^>]*>/gi) ?? [];
  for (const tag of inputs) {
    if (/type=["']hidden["']/i.test(tag)) continue;
    const id = tag.match(/id=["']([^"']+)["']/i)?.[1];
    const labelled = /aria-label(ledby)?=/i.test(tag) || (id && new RegExp(`<label[^>]+for=["']${id}["']`, "i").test(html));
    if (!labelled) issues.push(`input without label: ${tag.slice(0, 60)}`);
  }
  if (/tabindex=["'][1-9]/i.test(html)) issues.push("positive tabindex breaks focus order");
  if (/<div[^>]+onclick/i.test(html)) issues.push("div with onclick: use button");
  const buttons = html.match(/<button[^>]*>[\s\S]*?<\/button>/gi) ?? [];
  for (const b of buttons) {
    const text = b.replace(/<[^>]+>/g, "").trim();
    if (!text && !/aria-label=/i.test(b)) issues.push("button without accessible name");
  }
  return { ok: issues.length === 0, issues };
}

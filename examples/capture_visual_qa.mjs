// Reproducible pixel-level visual QA capture.
// Usage: TRAINING_PLAYWRIGHT_MODULE=<playwright index.mjs> CHROME_PATH=<chrome> \
//   node examples/capture_visual_qa.mjs [outDir]
// Serves the repo root, screenshots every top-level route at desktop/tablet/
// mobile widths, records overflow + console errors + SHA-256 per capture in
// manifest.json inside outDir. Screenshots themselves are review artifacts;
// the manifest + contact sheets are the retained evidence.
import { createServer } from 'node:http';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = process.argv[2] || join(root, 'docs', 'visual-qa', 'captures');
const pw = await import(process.env.TRAINING_PLAYWRIGHT_MODULE || 'playwright');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.txt': 'text/plain' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/') p = '/index.html';
    const data = await readFile(join(root, p));
    res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const routes = (await readdir(root)).filter(f => f.endsWith('.html')).sort();
const viewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
  { name: 'small-mobile', width: 320, height: 720 },
];
await mkdir(outDir, { recursive: true });
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const manifest = [];
for (const vp of viewports) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
  await page.addInitScript(() => localStorage.clear());
  for (const route of routes) {
    const errors = [];
    page.removeAllListeners('console'); page.removeAllListeners('pageerror');
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${base}/${route}`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(600);
    const diagnostics = await page.evaluate(() => {
      // An element wider than the viewport is intentional only when a
      // scrollable ancestor (code block, table region) contains it: the
      // ancestor itself fits the viewport and can scroll horizontally.
      // Anything else extending past the viewport is genuine clipping.
      const classify = el => {
        for (let node = el; node && node !== document.body; node = node.parentElement) {
          const cs = getComputedStyle(node);
          if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && node.scrollWidth > node.clientWidth + 1) {
            const nr = node.getBoundingClientRect();
            if (nr.left >= -1 && nr.right <= innerWidth + 1) {
              return { classification: 'intentional-scrollable', container: node.tagName.toLowerCase() +
                (typeof node.className === 'string' && node.className ? '.' + node.className.trim().split(/\s+/).join('.') : '') };
            }
          }
        }
        return { classification: 'genuine-clipping', container: '' };
      };
      const offenders = [...document.querySelectorAll('body *')].map(el => {
        const r = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return { tag: el.tagName.toLowerCase(), id: el.id || '', className: typeof el.className === 'string' ? el.className.slice(0, 80) : '',
          left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), scrollWidth: el.scrollWidth,
          overflowX: style.overflowX, position: style.position, ...classify(el) };
      }).filter(x => x.right > innerWidth + 1 && x.left < innerWidth).sort((a, b) => b.right - a.right);
      return {
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth - 2),
        offenders,
        genuineOffenders: offenders.filter(x => x.classification === 'genuine-clipping'),
        intentionalScrollable: offenders.filter(x => x.classification === 'intentional-scrollable').length,
      };
    });
    const overflow = diagnostics.overflow;
    const file = `${route.replace('.html', '')}-${vp.name}.jpg`;
    const buf = await page.screenshot({ type: 'jpeg', quality: 62 });
    await writeFile(join(outDir, file), buf);
    manifest.push({ route, viewport: vp.name, width: vp.width, height: vp.height, file, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), overflowPx: overflow, consoleErrors: errors, offenders: diagnostics.offenders, genuineOffenders: diagnostics.genuineOffenders, intentionalScrollable: diagnostics.intentionalScrollable });
  }
  await page.close();
}
await browser.close(); server.close();
const summary = {
  captures: manifest.length,
  pageOverflow: manifest.filter(m => m.overflowPx > 0).length,
  consoleErrorCaptures: manifest.filter(m => m.consoleErrors.length).length,
  intentionalScrollableOffenders: manifest.reduce((n, m) => n + m.intentionalScrollable, 0),
  genuineClippingOffenders: manifest.reduce((n, m) => n + m.genuineOffenders.length, 0),
};
await writeFile(join(outDir, 'manifest.json'), JSON.stringify({ capturedAt: new Date().toISOString(), routes: routes.length, summary, captures: manifest }, null, 2));
const bad = manifest.filter(m => m.overflowPx > 0 || m.consoleErrors.length || m.genuineOffenders.length);
console.log(`captured ${manifest.length} screenshots (${routes.length} routes x ${viewports.length} viewports); flagged ${bad.length}; intentional-scrollable offenders ${summary.intentionalScrollableOffenders}; genuine-clipping offenders ${summary.genuineClippingOffenders}`);
for (const b of bad) console.log('FLAG', b.route, b.viewport, 'overflow', b.overflowPx, b.consoleErrors.join('; '), JSON.stringify(b.genuineOffenders || []));
process.exit(bad.length ? 1 : 0);

// Run reproducible local Lighthouse audits for the static learning library.
// Expects pinned Lighthouse and Playwright modules in TRAINING_LIGHTHOUSE_MODULE
// and TRAINING_PLAYWRIGHT_MODULE. Writes reports beneath the requested output directory.
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const outDir = resolve(process.argv[2] || join(root, 'lighthouse-reports'));
const routes = ['index.html', 'learning-path.html', 'practice.html', 'interview-practice.html', 'syllabus-audit.html'];
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };

if (!process.env.TRAINING_LIGHTHOUSE_MODULE || !process.env.TRAINING_PLAYWRIGHT_MODULE) {
  throw new Error('Set TRAINING_LIGHTHOUSE_MODULE and TRAINING_PLAYWRIGHT_MODULE to the installed modules.');
}
const require = createRequire(pathToFileURL(join(process.env.TRAINING_LIGHTHOUSE_MODULE, 'index.js')));
const lighthouseEntry = pathToFileURL(require.resolve('lighthouse'));
const chromeLauncherEntry = pathToFileURL(require.resolve('chrome-launcher'));
const [{ default: lighthouse }, chromeLauncherModule, { chromium }] = await Promise.all([
  import(lighthouseEntry.href),
  import(chromeLauncherEntry.href),
  import(pathToFileURL(process.env.TRAINING_PLAYWRIGHT_MODULE).href),
]);
const chromeLauncher = chromeLauncherModule.default || chromeLauncherModule;

const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    const relative = normalize(pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, ''));
    const file = resolve(root, relative);
    if (file !== root && !file.startsWith(root + sep)) {
      response.writeHead(403);
      response.end('Forbidden');
      return;
    }
    const bytes = await readFile(file);
    response.writeHead(200, { 'content-type': mime[extname(file)] || 'application/octet-stream' });
    response.end(bytes);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
});
await new Promise((resolveListen, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolveListen);
});
const baseUrl = `http://127.0.0.1:${server.address().port}/`;
await mkdir(outDir, { recursive: true });
const results = [];
try {
  for (const formFactor of ['mobile', 'desktop']) {
    const selectedRoutes = formFactor === 'mobile' ? routes : ['index.html'];
    for (const route of selectedRoutes) {
      const chrome = await chromeLauncher.launch({
        chromePath: chromium.executablePath(),
        chromeFlags: ['--headless', '--no-sandbox', '--disable-dev-shm-usage'],
      });
      try {
        const url = new URL(route, baseUrl).href;
        const runner = await lighthouse(url, {
          logLevel: 'error',
          output: 'html',
          port: chrome.port,
          onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
          formFactor,
          screenEmulation: formFactor === 'mobile'
            ? { mobile: true, width: 390, height: 844, deviceScaleFactor: 1, disabled: false }
            : { mobile: false, width: 1440, height: 900, deviceScaleFactor: 1, disabled: false },
        });
        const safeRoute = route.replace(/\.html$/, '');
        const reportBase = `${safeRoute}-${formFactor}`;
        const scores = Object.fromEntries(Object.entries(runner.lhr.categories)
          .map(([name, category]) => [name, category.score === null ? null : Math.round(category.score * 100)]));
        const metrics = Object.fromEntries(['first-contentful-paint', 'largest-contentful-paint', 'speed-index',
          'total-blocking-time', 'cumulative-layout-shift'].map(id => [id, runner.lhr.audits[id]?.displayValue || null]));
        const result = { route, formFactor, url, scores, metrics, lighthouseVersion: runner.lhr.lighthouseVersion };
        results.push(result);
        await writeFile(join(outDir, `${reportBase}.json`), JSON.stringify(runner.lhr, null, 2) + '\n');
        if (typeof runner.report === 'string') {
          await writeFile(join(outDir, `${reportBase}.html`), runner.report);
        }
        console.log(JSON.stringify(result));
      } finally {
        await chrome.kill();
      }
    }
  }
} finally {
  await new Promise(resolveClose => server.close(resolveClose));
}
await writeFile(join(outDir, 'summary.json'), JSON.stringify({ auditedAt: new Date().toISOString(), results }, null, 2) + '\n');

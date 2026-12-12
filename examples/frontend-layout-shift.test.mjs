import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const moduleUrl = process.env.TRAINING_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.TRAINING_PLAYWRIGHT_MODULE)
  : new URL('./mui-settings/node_modules/playwright-core/index.mjs', import.meta.url);
const { chromium } = await import(moduleUrl.href);
const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#124d75"/></svg>';
const origin = 'http://layout-shift.test';

async function sample(browser, viewport, reserveSpace) {
  const context = await browser.newContext({ viewport });
  let release;
  const imageReady = new Promise(resolve => { release = resolve; });
  const page = await context.newPage();
  try {
    await page.route('**/*', async route => {
      const url = route.request().url();
      if (url === origin + '/lesson') {
        return route.fulfill({ contentType: 'text/html', body: `<!doctype html>
          <title>Image reservation fixture</title><style>
          body { margin: 16px; font: 16px system-ui; }
          img { display: block; width: 100%; max-width: 320px; height: auto; }
          p { background: #f0f4f7; padding: 16px; }
          </style><h1>Delivery estimate</h1>
          <img src="/image.svg" alt="Sample shipment" ${reserveSpace ? 'width="320" height="180"' : ''}>
          <p id="estimate">Delivery estimate: two days.</p>` });
      }
      if (url === origin + '/image.svg') {
        await imageReady;
        return route.fulfill({ contentType: 'image/svg+xml', body: picture });
      }
      return route.abort();
    });
    await page.goto(origin + '/lesson', { waitUntil: 'domcontentloaded' });
    const before = await page.evaluate(async () => {
      if (!PerformanceObserver.supportedEntryTypes.includes('layout-shift')) {
        throw new Error('This exercise requires Chromium with Layout Instability support.');
      }
      window.fixtureShifts = [];
      const collect = entries => window.fixtureShifts.push(...entries.map(
        ({ value, hadRecentInput }) => ({ value, hadRecentInput })));
      window.fixtureObserver = new PerformanceObserver(list => collect(list.getEntries()));
      window.fixtureObserver.observe({ type: 'layout-shift' });
      // Establish a rendered position before allowing the image to load.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return document.querySelector('#estimate').getBoundingClientRect().top;
    });
    release();
    const after = await page.evaluate(async () => {
      const image = document.querySelector('img');
      await image.decode();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return { top: document.querySelector('#estimate').getBoundingClientRect().top,
        width: image.clientWidth, height: image.clientHeight };
    });
    if (!reserveSpace) {
      await page.waitForFunction(() => window.fixtureShifts.some(
        entry => !entry.hadRecentInput && entry.value > 0), null, { timeout: 3000 });
    }
    const shifts = await page.evaluate(() => {
      const observer = window.fixtureObserver;
      const pending = observer.takeRecords().map(
        ({ value, hadRecentInput }) => ({ value, hadRecentInput }));
      observer.disconnect();
      return [...window.fixtureShifts, ...pending].filter(entry => !entry.hadRecentInput);
    });
    return { ...after, deltaY: after.top - before, eligibleShifts: shifts.length };
  } finally {
    release();
    await context.close();
  }
}

test('declared dimensions keep content stable after the same delayed image arrives',
  { timeout: 30000 }, async t => {
    const executablePath = process.env.TRAINING_CHROMIUM;
    const browser = await chromium.launch(executablePath ? { executablePath } : {});
    try {
      for (const width of [320, 1280]) {
        const viewport = { width, height: 800 };
        const late = await sample(browser, viewport, false);
        const reserved = await sample(browser, viewport, true);
        assert.ok(late.height > 0);
        assert.deepEqual([late.width, late.height], [reserved.width, reserved.height]);
        assert.ok(Math.abs(late.deltaY - late.height) <= 1);
        assert.ok(late.eligibleShifts > 0);
        assert.equal(reserved.deltaY, 0);
        assert.equal(reserved.eligibleShifts, 0);
        t.diagnostic(`${width}px: delayed/unreserved ${JSON.stringify(late)}; reserved ${JSON.stringify(reserved)}`);
      }
    } finally {
      await browser.close();
    }
  });

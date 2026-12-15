const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

test('reservation controls respond to their container and retain a usable fallback', async () => {
  const html = await readFile(join(__dirname, 'component-container-query.html'), 'utf8');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (const [width, style, expected] of [
      [320, html, [false, false]],
      [1280, html, [false, true]],
      [1280, html.replace('container: reservation / inline-size;', ''), [false, false]]
    ]) {
      const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width, height: 800 } });
      try {
        await page.setContent(style);
        const rows = await page.locator('.actions').evaluateAll(groups => groups.map(group => {
          const [first, second] = [...group.children].map(link => link.getBoundingClientRect());
          return Math.abs(first.top - second.top) < 1;
        }));
        assert.deepEqual(rows, expected, `incorrect column layout at ${width}px`);
        for (const link of await page.locator('.actions a').all()) {
          await page.keyboard.press('Tab');
          assert.equal(await link.evaluate(el => el === document.activeElement), true);
        }
        assert.equal(await page.locator('html').evaluate(el => el.scrollWidth <= el.clientWidth), true);
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
});

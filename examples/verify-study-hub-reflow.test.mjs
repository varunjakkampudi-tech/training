import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from './mui-settings/node_modules/playwright-core/index.mjs';

// Chromium text-size emulation only; not physical devices or assistive technology.
test('study hubs reflow at narrow widths with larger default text and no JavaScript', { timeout: 30_000 }, async () => {
  const browser = await chromium.launch({
    ...(process.env.TRAINING_CHROMIUM ? { executablePath: process.env.TRAINING_CHROMIUM } : {}),
    chromiumSandbox: true,
  });
  const hub = (path) => new URL('../' + path, import.meta.url).href;
  try {
    for (const width of [320, 390]) {
      const context = await browser.newContext({
        viewport: { width, height: 844 },
        javaScriptEnabled: false,
        reducedMotion: 'reduce',
      });
      try {
        await context.route(/^https?:/u, (route) => route.abort());
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        for (const font of [16, 32]) {
          await cdp.send('Page.setFontSizes', { fontSizes: { standard: font, fixed: font } });
          for (const path of ['learning-path.html', 'practice.html', 'syllabus-audit.html']) {
            await page.goto(hub(path));
            const layout = await page.evaluate(() => ({
              font: getComputedStyle(document.documentElement).fontSize,
              viewport: innerWidth,
              pageWidth: document.documentElement.scrollWidth,
            }));
            const label = `${path} at ${width}px with ${font}px default text`;
            assert.equal(layout.font, `${font}px`, label);
            assert.equal(layout.viewport, width, label);
            assert.ok(layout.pageWidth <= width, `${label}: document width ${layout.pageWidth}px`);
            assert.ok(await page.getByRole('heading', { level: 1 }).isVisible(), label);
          }
          await page.goto(hub('learning-path.html'));
          await page.getByRole('link', { name: 'Start here', exact: true }).focus();
          await page.keyboard.press('Enter');
          await page.waitForURL(/learning-path\.html#start-here$/u);
          await page.getByRole('link', { name: 'Diagnose a deleted log that still holds space' }).focus();
          await page.keyboard.press('Enter');
          await page.waitForURL(/linux\.html#deleted-open-log$/u);
          assert.ok(await page.getByRole('heading', { name: /a deleted log that still holds space/u }).isVisible());
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
});

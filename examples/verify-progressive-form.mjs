import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startFormLab } from './progressive-form.mjs';

const require = createRequire(import.meta.url);
const dependency = process.env.TRAINING_PLAYWRIGHT || 'playwright-core';
const { chromium } = require(dependency);
assert.equal(require(require.resolve(dependency + '/package.json')).version, '1.63.0');

const lab = await startFormLab();
try {
  const browser = await chromium.launch({
    ...(process.env.TRAINING_CHROME ? { executablePath: process.env.TRAINING_CHROME } : { channel: 'chrome' }),
    chromiumSandbox: true,
  });
  try {
    for (const javaScriptEnabled of [false, true]) {
      const context = await browser.newContext({javaScriptEnabled, viewport: {width: 320, height: 720}});
      try {
        await context.route('**/*', route => route.request().url().startsWith(lab.url) ? route.continue() : route.abort());
        const page = await context.newPage();
        page.setDefaultTimeout(5000);
        let submits = 0;
        page.on('request', req => { if (req.method() === 'POST') submits++; });
        await page.goto(lab.url);
        const marker = page.locator('html[data-enhanced="true"]');
        if (javaScriptEnabled) await marker.waitFor();
        else assert.equal(await marker.count(), 0);
        const layout = () => page.locator('.controls').evaluate(el =>
          [getComputedStyle(el).gridTemplateColumns.split(' ').length, document.documentElement.scrollWidth <= innerWidth]);
        assert.deepEqual(await layout(), [1, true]);
        await page.setViewportSize({width: 599, height: 720});
        assert.deepEqual(await layout(), [1, true]);
        await page.setViewportSize({width: 600, height: 720});
        assert.deepEqual(await layout(), [2, true]);
        await page.setViewportSize({width: 320, height: 720});

        const area = page.getByLabel('Lesson area');
        const category = page.getByLabel('Category');
        const send = page.getByRole('button', {name: 'Send report'});
        await page.keyboard.press('Tab');
        assert.ok(await area.evaluate(el => el === document.activeElement));
        await page.keyboard.press('Tab');
        assert.ok(await category.evaluate(el => el === document.activeElement));
        await page.keyboard.press('Tab');
        assert.ok(await send.evaluate(el => el === document.activeElement));
        await page.keyboard.press('Enter');
        assert.equal(submits, 0);
        assert.equal(page.url(), lab.url);
        assert.ok(await area.evaluate(el => !el.validity.valid && el.validity.valueMissing));

        const before = lab.writes();
        await area.selectOption('unspecified');
        await category.selectOption('bug');
        const expectedHint = javaScriptEnabled
          ? 'Choose setup or example for a bug.'
          : 'A bug needs an identified lesson area.';
        assert.equal(await page.getByRole('status').textContent(), expectedHint);
        const invalid = page.waitForResponse(res => res.request().method() === 'POST');
        await send.click();
        assert.equal((await invalid).status(), 422);
        assert.equal(await page.getByRole('alert').textContent(), 'Choose setup or example for a bug.');
        assert.equal(await area.inputValue(), 'unspecified');
        assert.equal(await category.inputValue(), 'bug');
        assert.equal(lab.writes(), before);

        await area.selectOption('example');
        const valid = page.waitForResponse(res => res.request().method() === 'POST');
        await send.click();
        const result = await valid;
        assert.equal(result.status(), 303);
        assert.equal(result.headers().location, '/thanks');
        await page.getByRole('heading', {name: 'Report received'}).waitFor();
        assert.equal(page.url(), lab.url + 'thanks');
        await page.reload();
        assert.equal(submits, 2);
        assert.equal(lab.writes(), before + 1);
      } finally { await context.close(); }
    }
    const bad = await fetch(lab.url + 'feedback', {
      method: 'POST',
      body: new URLSearchParams([['area','setup'],['area','example'],['category','bug']]),
    });
    assert.equal(bad.status, 422);
    await bad.text();
    const oversized = await fetch(lab.url + 'feedback', {
      method: 'POST', body: new URLSearchParams({area:'x'.repeat(3000),category:'bug'}),
    });
    assert.equal(oversized.status, 413);
    await oversized.text();
    assert.equal(lab.writes(), 2);
    console.log(`PASS Chrome ${browser.version()}: native form with and without JS; 422, 303 then GET, reflow, one write per valid submission.`);
  } finally { await browser.close(); }
} finally { await lab.close(); }

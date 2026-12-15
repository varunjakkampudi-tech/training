const { readFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

test('keyboard recovers two validation errors without losing the original hint', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const fixture = resolve(__dirname, 'accessible-form-recovery.html');
    for (const width of [320, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 768 } });
      try {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(pathToFileURL(fixture).href);
        const active = () => page.evaluate(() => document.activeElement.id);
        const email = page.getByRole('textbox', { name: 'Contact email (required)' });
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        assert.equal(await active(), 'email');
        await page.keyboard.type('wrong');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        assert.equal(await active(), 'errors');
        assert.equal(await page.locator('#errors a').count(), 2);
        assert.equal(await email.getAttribute('aria-invalid'), 'true');
        assert.equal(await email.getAttribute('aria-describedby'), 'email-hint email-error');
        assert.match(await email.ariaSnapshot(), /Contact email/);
        await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        assert.equal(await active(), 'guest');
        await page.keyboard.type('Example guest');
        await page.keyboard.press('Tab');
        await page.keyboard.press('ControlOrMeta+a');
        await page.keyboard.type('guest@example.test');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        assert.equal(await page.locator('#errors').isVisible(), false);
        assert.equal(await email.getAttribute('aria-invalid'), null);
        assert.equal(await email.getAttribute('aria-describedby'), 'email-hint');
        assert.match(await page.getByRole('status').textContent(), /Nothing was sent/);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        assert.deepEqual(errors, []);
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
});

test('without JavaScript this local-only form cannot submit', async () => {
  const fixture = resolve(__dirname, 'accessible-form-recovery.html');
  assert.match(await readFile(fixture, 'utf8'), /<noscript>/);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const page = await browser.newPage({ javaScriptEnabled: false });
    await page.goto(pathToFileURL(fixture).href);
    assert.ok(await page.getByRole('button', { name: 'Check reservation' }).isDisabled());
    assert.ok(await page.getByText(/Enable JavaScript to run this local exercise/).isVisible());
  } finally { await browser.close(); }
});

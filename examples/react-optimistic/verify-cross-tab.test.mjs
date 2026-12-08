import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from '../mui-settings/node_modules/playwright-core/index.mjs';

const fixture = fileURLToPath(new URL('./serve.mjs', import.meta.url));
const editor = (page) => page.getByRole('textbox');
const storage = (page) => page.evaluate(() => Object.values(localStorage).sort());
const status = (page, message) => page.getByRole('status').getByText(message, { exact: true }).waitFor();

test('same storage, isolated drafts; explicit copy/discard and cancelled debounce', { timeout: 30_000 }, async (t) => {
  const server = spawn(process.execPath, [fixture], { stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = once(server, 'exit');
  t.after(async () => {
    server.kill();
    await exited;
  });
  const lines = createInterface({ input: server.stdout });
  const line = await Promise.race([
    once(lines, 'line', { signal: AbortSignal.timeout(8_000) }).then(([value]) => value),
    exited.then(([code]) => assert.fail('Fixture exited before startup: ' + code)),
  ]);
  assert.match(line, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  const browser = await chromium.launch({
    ...(process.env.TRAINING_CHROMIUM ? { executablePath: process.env.TRAINING_CHROMIUM } : {}),
    chromiumSandbox: true,
  });
  try {
    const context = await browser.newContext({ viewport: { width: 320, height: 780 } });
    const a = await context.newPage();
    const b = await context.newPage(); // Same context/origin, distinct documents.
    const writes = [];
    context.on('request', (request) => {
      if (request.method() !== 'GET') writes.push(request.method());
    });
    for (const page of [a, b]) {
      const start = new Date('2030-01-01T00:00:00Z');
      await page.clock.install({ time: start });
      await page.clock.pauseAt(new Date(+start + 10_000));
      const response = await page.goto(line + 'cross-tab');
      assert.equal(response.status(), 200);
      await page.getByRole('heading', { name: 'Keep cross-tab drafts separate' }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= 320), true);
    }
    await editor(a).fill('First tab notes receipt.');
    await editor(b).fill('Second tab proposes review.');
    await a.clock.runFor(600);
    await b.clock.runFor(600);
    await status(a, 'Local change saved.');
    await status(b, 'Local change saved.');
    await a.getByText('Second tab proposes review.', { exact: true }).waitFor();
    await b.getByText('First tab notes receipt.', { exact: true }).waitFor();
    assert.equal(await editor(a).inputValue(), 'First tab notes receipt.');
    assert.equal(await editor(b).inputValue(), 'Second tab proposes review.');
    assert.equal(await a.getByRole('button', { name: /Copy draft/ }).isDisabled(), true);
    assert.deepEqual(await storage(a), ['First tab notes receipt.', 'Second tab proposes review.']);

    await editor(a).fill('This pending edit must never be written.');
    await status(a, 'Local save queued.');
    await a.getByRole('button', { name: /Discard this tab/ }).press('Enter');
    await status(a, 'Your draft discarded.');
    await a.clock.runFor(2000);
    await b.getByText('No other drafts.', { exact: true }).waitFor();
    assert.deepEqual(await storage(a), ['Second tab proposes review.']);
    assert.equal(await a.evaluate(() => document.activeElement.id), 'cross-tab-note');

    await a.getByRole('button', { name: /Copy draft/ }).press('Enter');
    assert.equal(await editor(a).inputValue(), 'Second tab proposes review.');
    assert.deepEqual(await storage(a), ['Second tab proposes review.']); // No write until debounce.
    await a.clock.runFor(600);
    await status(a, 'Local change saved.');
    assert.deepEqual(await storage(a), ['Second tab proposes review.', 'Second tab proposes review.']);
    await editor(b).fill('Pending text on navigation.');
    await status(b, 'Local save queued.');
    await b.reload();
    await b.clock.runFor(2000);
    assert.deepEqual(await storage(b), ['Second tab proposes review.', 'Second tab proposes review.']);
    await b.getByRole('button', { name: /Copy draft/ }).last().waitFor();
    assert.equal(await b.getByRole('button', { name: /Copy draft/ }).count(), 2);
    assert.equal(await editor(b).inputValue(), '');
    assert.deepEqual(writes, []);

    const denied = await browser.newContext();
    await denied.addInitScript(() => Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Denied storage', 'SecurityError'); },
    }));
    const deniedPage = await denied.newPage();
    await deniedPage.goto(line + 'cross-tab');
    await deniedPage.getByText('Browser storage is unavailable.').waitFor();
    await editor(deniedPage).fill('Keep these words.');
    await status(deniedPage, 'Local save failed. Copy your text before leaving.');
    assert.equal(await editor(deniedPage).inputValue(), 'Keep these words.');
    t.diagnostic('Chromium ' + browser.version() + '; separate same-context tabs, local-only writes, 320px and denied-storage path');
  } finally {
    await browser.close();
  }
});

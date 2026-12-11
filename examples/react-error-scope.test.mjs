import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from './mui-settings/node_modules/playwright-core/index.mjs';
import { startErrorScopeLab } from './react-error-scope-server.mjs';

test('production React distinguishes failed actions from a caught render and keeps the shell alive', { timeout: 20000 }, async () => {
  const lab = await startErrorScopeLab();
  let browser;
  try {
    browser = await chromium.launch({
      ...(process.env.TRAINING_CHROMIUM ? { executablePath: process.env.TRAINING_CHROMIUM } : {}),
    });
    const page = await browser.newPage({ viewport: { width: 320, height: 700 } });
    page.setDefaultTimeout(4000);
    const uncaught = [];
    page.on('pageerror', error => uncaught.push(error.message));
    const reports = [];
    page.on('console', message => {
      if (message.text().startsWith('Caught render:')) reports.push(message.text());
    });
    await page.goto(lab.origin);
    await page.getByText('Summary ready.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Refresh data' }).press('Enter');
    await page.getByRole('status').getByText('Refresh failed. Existing view kept.').waitFor();
    assert.equal(await page.getByRole('alert').count(), 0);
    assert.equal(reports.length, 0);
    await page.getByRole('button', { name: 'Break summary render' }).press('Enter');
    await page.getByRole('alert').getByText('Summary could not be displayed.').waitFor();
    assert.deepEqual(reports, ['Caught render: Synthetic summary render failure']);
    assert.equal(await page.getByRole('heading', { name: 'Incident drill' }).count(), 1);
    await page.getByRole('button', { name: 'Restore summary' }).press('Enter');
    await page.getByText('Summary ready.', { exact: true }).waitFor();
    assert.equal(await page.getByRole('alert').count(), 0);
    assert.deepEqual(uncaught, []);
  } finally {
    try { await browser?.close(); } finally { await lab.close(); }
  }
});

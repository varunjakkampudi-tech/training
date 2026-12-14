import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:3000');
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname),
  'Run this test against your local fixture only.');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined });
try {
  for (const mode of ['control', 'fixed']) {
    const target = new URL('/hydration/' + mode, url).href;
    const raw = await fetch(target, { redirect: 'error' });
    assert.equal(raw.status, 200);
    assert.match((await raw.text()).replaceAll('<!-- -->', ''), /Display: Detailed/);
    const page = await browser.newPage();
    try {
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      await page.addInitScript(() => localStorage.setItem('training:invoice-display', 'Compact'));
      await page.goto(target);
      await page.getByText('Display: Compact', { exact: true }).waitFor();
      const toggle = page.getByRole('button', { name: 'Toggle display' });
      await toggle.click();
      await page.getByText('Display: Detailed', { exact: true }).waitFor();
      const hydrationDiagnostic = /hydration|react error #418|react\.dev\/errors\/418/i;
      if (mode === 'fixed') assert.deepEqual(errors, []);
      else {
        assert.ok(errors.some(error => hydrationDiagnostic.test(error)), 'negative control must emit a hydration diagnostic');
        assert.ok(errors.every(error => hydrationDiagnostic.test(error)), errors.join('\n'));
      }
      console.log(mode + ': matching raw server fallback; stored preference and toggle work; '
        + (mode === 'fixed' ? 'no browser errors' : 'hydration diagnostic captured'));
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}

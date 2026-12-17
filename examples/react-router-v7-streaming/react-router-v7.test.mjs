import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright';

let child;
let browser;
let origin;

before(async () => {
  child = spawn(process.execPath, ['serve.mjs'], {cwd: new URL('.', import.meta.url), stdio: ['ignore', 'pipe', 'inherit']});
  let output = '';
  child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
  const started = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('React Router v7 lab server did not start')), 15000);
    child.stdout.on('data', () => {
      const match = output.match(/React Router v7 promise lab: (http:\/\/127\.0\.0\.1:\d+\/)/u);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    child.once('exit', code => reject(new Error(`lab server exited (${code})`)));
  });
  origin = await started;
  browser = await chromium.launch({headless: true, ...(process.env.TRAINING_CHROMIUM ? {executablePath: process.env.TRAINING_CHROMIUM} : {})});
});

after(async () => {
  await browser?.close();
  if (child && child.exitCode === null) { child.kill(); await once(child, 'exit'); }
});

test('React Router v7 Await shows pending, success and rejection while critical data stays visible', async () => {
  const page = await browser.newPage({viewport: {width: 320, height: 780}});
  await page.addInitScript(() => {
    window.__reviewsPendingSignal = false;
    window.addEventListener('react-router-lab:reviews-pending', () => { window.__reviewsPendingSignal = true; });
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${origin}?controlled=1`);
  await page.getByRole('heading', {name: 'Promise data in React Router v7'}).waitFor();
  await page.getByRole('status').getByText('Loading reviews…').waitFor();
  await page.waitForFunction(() => window.__reviewsPendingSignal === true);
  await page.waitForTimeout(850);
  await page.getByRole('status').getByText('Loading reviews…').waitFor();
  assert.equal(await page.getByRole('list', {name: 'Loaded reader reviews'}).count(), 0);
  assert.equal(await page.getByRole('alert').count(), 0);
  await page.evaluate(() => window.dispatchEvent(new Event('react-router-lab:resolve-reviews')));
  await page.getByRole('list', {name: 'Loaded reader reviews'}).waitFor();
  assert.equal(await page.getByText('Sam:', {exact: false}).count(), 1);
  assert.equal(await page.getByRole('alert').count(), 0);

  await page.goto(`${origin}?result=reject&controlled=1`);
  await page.getByRole('heading', {name: 'Promise data in React Router v7'}).waitFor();
  await page.getByRole('status').getByText('Loading reviews…').waitFor();
  await page.waitForFunction(() => window.__reviewsPendingSignal === true);
  await page.waitForTimeout(850);
  await page.getByRole('status').getByText('Loading reviews…').waitFor();
  assert.equal(await page.getByRole('alert').count(), 0);
  assert.equal(await page.getByRole('list', {name: 'Loaded reader reviews'}).count(), 0);
  await page.evaluate(() => window.dispatchEvent(new Event('react-router-lab:reject-reviews')));
  await page.getByRole('alert').getByText('Could not load reviews.', {exact: false}).waitFor();
  assert.equal(await page.getByRole('heading', {name: 'Promise data in React Router v7'}).count(), 1);
  assert.deepEqual(errors, []);

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({width, height: 820});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `page overflows at ${width}px`);
    assert.equal(await page.getByRole('heading', {name: 'Promise data in React Router v7'}).isVisible(), true);
  }
  await page.close();
});

import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

let child;
let browser;
let origin;

before(async () => {
  child = spawn(process.execPath, ['serve.mjs'], {cwd: new URL('.', import.meta.url), stdio: ['ignore', 'pipe', 'inherit']});
  let output = '';
  child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
  const started = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('React Sass lab server did not start')), 15000);
    child.stdout.on('data', () => {
      const match = output.match(/React Sass lab: (http:\/\/127\.0\.0\.1:\d+\/sass)/u);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    child.once('exit', code => reject(new Error(`React lab server exited (${code})`)));
  });
  origin = await started;
  browser = await chromium.launch({headless: true, ...(process.env.TRAINING_CHROMIUM ? {executablePath: process.env.TRAINING_CHROMIUM} : {})});
});

after(async () => {
  await browser?.close();
  if (child && child.exitCode === null) { child.kill(); await once(child, 'exit'); }
});

test('Sass compiles to CSS and the React task board reflows and filters accessibly', async () => {
  const page = await browser.newPage({viewport: {width: 320, height: 720}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.getByRole('heading', {name: 'Workshop tasks'}).waitFor();

  const css = await page.request.get(new URL('/sass.css', origin).href);
  assert.equal(css.status(), 200);
  const compiledCss = await css.text();
  assert.match(compiledCss, /\.sass-lab__board/u);
  assert.match(compiledCss, /@media\s*\(max-width:\s*38rem\)/u);
  assert.equal(compiledCss.includes('$ink'), false, 'Sass variables should be compiled away');

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({width, height: 820});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `horizontal overflow at ${width}px`);
    const direction = await page.locator('.sass-lab__board-heading').evaluate(node => getComputedStyle(node).flexDirection);
    assert.equal(direction, width <= 608 ? 'column' : 'row');
  }

  await page.getByRole('button', {name: 'Done'}).click();
  assert.equal(await page.getByText('1 shown of 3').count(), 1);
  assert.equal(await page.getByRole('heading', {name: 'Publish course notes'}).count(), 1);
  assert.deepEqual(errors, []);
  await page.close();
});

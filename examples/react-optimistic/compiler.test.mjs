import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {transformAsync} from '@babel/core';
import compiler from 'babel-plugin-react-compiler';
import jsx from '@babel/plugin-transform-react-jsx';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

let child;
let browser;
let origin;

before(async () => {
  const source = await readFile(new URL('./compiler-fixture.jsx', import.meta.url), 'utf8');
  const result = await transformAsync(source, {
    filename: 'compiler-fixture.jsx',
    configFile: false,
    babelrc: false,
    plugins: [compiler, [jsx, {runtime: 'automatic'}]],
  });
  assert.match(result.code, /react\/compiler-runtime/u, 'the compiler transform should emit its runtime import');
  assert.match(result.code, /memo_cache_sentinel|_c\(/u, 'the compiler transform should emit memoization code');

  child = spawn(process.execPath, ['serve.mjs'], {cwd: new URL('.', import.meta.url), stdio: ['ignore', 'pipe', 'inherit']});
  let output = '';
  child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
  const started = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('React compiler lab server did not start')), 15000);
    child.stdout.on('data', () => {
      const match = output.match(/React compiler lab: (http:\/\/127\.0\.0\.1:\d+\/compiler)/u);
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

test('official Babel compiler transform runs and compiled component behavior works in Chromium', async () => {
  const page = await browser.newPage({viewport: {width: 390, height: 720}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.waitForTimeout(300);
  assert.deepEqual(errors, [], `browser runtime errors: ${errors.join('; ')}; body: ${await page.locator('body').innerText()}`);
  const count = page.locator('output[aria-label="Count"]');
  const derived = page.locator('output[aria-label="Derived value"]');
  assert.equal(await count.textContent(), '0');
  assert.equal(await derived.textContent(), '0');
  await page.getByRole('button', {name: 'Increment count'}).click();
  assert.equal(await count.textContent(), '1');
  assert.equal(await derived.textContent(), '2');
  await page.getByRole('button', {name: 'Choose derived value 2'}).click();
  assert.equal(await page.getByText('Selected: 2', {exact: true}).textContent(), 'Selected: 2');
  assert.deepEqual(errors, []);
  await page.close();
});

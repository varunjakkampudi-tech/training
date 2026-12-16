import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

let child;
let browser;
let origin;

before(async () => {
  child = spawn(process.execPath, ['serve.mjs'], {cwd: new URL('.', import.meta.url), stdio: ['ignore','pipe','inherit']});
  let output = '';
  child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
  const started = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('React lab server did not start')), 15000);
    child.stdout.on('data', () => {
      const match = output.match(/React batch 1 workshop: (http:\/\/127\.0\.0\.1:\d+\/batch1)/u);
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

test('course skip link is first, visibly focused, transfers focus to main, and respects reduced motion', async () => {
  const page = await browser.newPage({viewport: {width: 320, height: 720}, reducedMotion: 'reduce'});
  const course = new URL('../../react.html', import.meta.url).href;
  await page.goto(course);
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', {name: 'Skip to main content'});
  assert.equal(await page.evaluate(() => document.activeElement?.matches('.skip-link')), true);
  assert.equal(await skip.isVisible(), true);
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'main-content');
  assert.equal(await page.evaluate(() => location.hash), '#main-content');

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({width, height: 820});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `horizontal overflow at ${width}px`);
  }
  await page.setViewportSize({width: 320, height: 820});
  const matrix = page.getByRole('region', {name: /React course topic-by-topic coverage comparison/u});
  await matrix.scrollIntoViewIfNeeded();
  const matrixSize = await matrix.evaluate(node => ({clientWidth: node.clientWidth, scrollWidth: node.scrollWidth}));
  assert.ok(matrixSize.clientWidth <= 320, 'coverage matrix stays inside the mobile reading column');
  assert.ok(matrixSize.scrollWidth > matrixSize.clientWidth, 'wide matrix scrolls inside its own region');
  await matrix.focus();
  await matrix.press('ArrowRight');
  const matrixScrollState = await matrix.evaluate(node => ({scrollLeft: node.scrollLeft, tabIndex: node.tabIndex, focused: document.activeElement === node, overflowX: getComputedStyle(node).overflowX}));
  assert.ok(matrixScrollState.scrollLeft > 0, `keyboard can scroll the focused matrix horizontally: ${JSON.stringify(matrixScrollState)}`);
  await page.setViewportSize({width: 390, height: 820});
  const menu = page.getByRole('button', {name: 'Toggle menu'});
  assert.equal(await menu.isVisible(), true);
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.locator('#sidebar').evaluate(node => node.hasAttribute('inert')), true);
  await menu.press('Enter');
  assert.equal(await page.locator('#sidebar').evaluate(node => node.classList.contains('open')), true);
  assert.equal(await menu.getAttribute('aria-expanded'), 'true');
  assert.equal(await page.locator('#sidebar').evaluate(node => node.hasAttribute('inert')), false);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#sidebar').evaluate(node => node.hasAttribute('inert')), true);
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'menuBtn');
  await menu.click();
  await page.getByRole('link', {name: 'React 19 form Actions lab'}).click();
  assert.equal(await page.locator('#sidebar').evaluate(node => node.classList.contains('open')), false);
  assert.equal(await page.locator('#sidebar').evaluate(node => node.hasAttribute('inert')), true);
  assert.equal(await page.evaluate(() => location.hash), '#react19-form-actions');
  await page.close();
});

test('async profile studio navigation and forms reflow at mobile, tablet, and desktop widths', async () => {
  const page = await browser.newPage({viewport: {width: 320, height: 820}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.getByRole('heading', {name: 'State, Suspense, Forms & Profiling Lab'}).waitFor();
  const navLinks = page.getByRole('navigation', {name: 'Lab sections'}).getByRole('link');
  const email = page.getByRole('textbox', {name: 'Invitation email (controlled)'});
  const reference = page.getByRole('textbox', {name: 'Reference code (uncontrolled)'});
  const effectPane = page.getByRole('region', {name: 'Effect-derived results'});
  const renderPane = page.getByRole('region', {name: 'Render-derived results'});
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({width, height: 820});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `workshop page overflows at ${width}px`);
    assert.equal(await page.getByRole('navigation', {name: 'Lab sections'}).evaluate(node => node.scrollWidth <= node.clientWidth), true, `lab navigation overflows at ${width}px`);
    for (const link of await navLinks.all()) {
      const box = await link.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width, `lab link outside viewport at ${width}px`);
    }
    for (const field of [email, reference]) {
      const box = await field.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width, `form field outside viewport at ${width}px`);
    }
    const [effectBox, renderBox] = await Promise.all([effectPane.boundingBox(), renderPane.boundingBox()]);
    assert.ok(effectBox && renderBox, `Effect comparison panels are visible at ${width}px`);
    assert.ok(effectBox.x >= 0 && renderBox.x + renderBox.width <= width, `Effect comparison panels fit at ${width}px`);
    if (width < 544) assert.ok(renderBox.y > effectBox.y, `Effect comparison panels stack at ${width}px`);
    else assert.ok(Math.abs(renderBox.y - effectBox.y) < 8, `Effect comparison panels share a row at ${width}px`);
  }
  assert.deepEqual(errors, []);
  await page.close();
});
test('list state stays at position without stable keys and follows item identity with stable keys', async () => {
  const page = await browser.newPage({viewport: {width: 390, height: 820}});
  await page.goto(origin);
  await page.getByRole('heading', {name: 'State identity and list keys'}).waitFor();
  await page.getByRole('button', {name: 'Increment Position A'}).click();
  await page.getByRole('button', {name: 'Increment Position A'}).click();
  await page.getByRole('button', {name: 'Increment Stable A'}).click();
  await page.getByRole('button', {name: 'Increment Stable A'}).click();
  assert.equal(await page.getByLabel('Position A count').textContent(), 'A: 2');
  assert.equal(await page.getByLabel('Stable A count').textContent(), 'A: 2');
  await page.getByRole('button', {name: 'Reverse item order'}).click();
  assert.equal(await page.getByLabel('Position B count').textContent(), 'B: 2', 'index key keeps the count at position zero');
  assert.equal(await page.getByLabel('Position A count').textContent(), 'A: 0');
  assert.equal(await page.getByLabel('Stable A count').textContent(), 'A: 2', 'stable key preserves state with item A');
  assert.equal(await page.getByLabel('Stable B count').textContent(), 'B: 0');
  await page.close();
});
test('accessible controlled form exposes error and success behavior to keyboard users', async () => {
  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  const ax = await page.context().newCDPSession(page);
  await ax.send('Accessibility.enable');
  const email = page.getByRole('textbox', {name: 'Email address'});
  await page.getByRole('button', {name: 'Validate invite'}).click();
  assert.equal(await email.getAttribute('aria-invalid'), 'true');
  const descriptionId = await email.getAttribute('aria-describedby');
  assert.ok(descriptionId);
  assert.equal(await page.locator(`#${descriptionId}`).textContent(), 'Enter a valid email address.');
  assert.equal(await page.getByRole('alert').textContent(), 'Enter a valid email address.');
  const {nodes: errorTree} = await ax.send('Accessibility.getFullAXTree');
  const errorField = errorTree.find(node => node.role?.value === 'textbox' && node.name?.value === 'Email address');
  assert.ok(errorField, 'Chromium accessibility tree exposes the email textbox with its label');
  assert.ok(errorTree.some(node => node.role?.value === 'alert'), 'Chromium accessibility tree exposes the validation alert');
  await email.fill('learner@example.test');
  assert.equal(await email.getAttribute('aria-invalid'), 'false');
  assert.equal(await page.getByRole('alert').count(), 0);
  await page.getByRole('button', {name: 'Validate invite'}).press('Enter');
  assert.match(await page.getByRole('status').allTextContents().then(text => text.join(' ')), /Invite is ready for learner@example\.test/u);
  const {nodes: successTree} = await ax.send('Accessibility.getFullAXTree');
  assert.ok(successTree.some(node => node.role?.value === 'status'), 'Chromium accessibility tree exposes the polite status region');
  assert.ok(successTree.some(node => node.name?.value === 'Invite is ready for learner@example.test.'), 'Chromium accessibility tree exposes the success message');
  await page.getByRole('checkbox', {name: 'Send me product updates'}).check();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.setViewportSize({width: 320, height: 720});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  await ax.detach();
  await page.close();
});

test('React 19 form Action handles keyboard submit, pending status, field error focus and duplicate Enter', async () => {
  const page = await browser.newPage({viewport: {width: 320, height: 780}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  const email = page.getByRole('textbox', {name: 'Invitation email (controlled)'});
  const reference = page.getByRole('textbox', {name: 'Reference code (uncontrolled)'});
  await email.fill('learner@example.test');
  await reference.fill('REF-42');
  await page.getByLabel('Synthetic result').selectOption('known-error');
  await email.press('Enter');
  const pendingButton = page.getByRole('button', {name: 'Sending invite…'});
  await pendingButton.waitFor();
  assert.equal(await pendingButton.isDisabled(), true);
  assert.equal(await page.getByRole('form', {name: 'React 19 invitation Action'}).getAttribute('aria-busy'), 'true');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await email.press('Enter');
  await page.getByRole('alert').filter({hasText: 'already on the invitation list'}).waitFor();
  assert.equal(await email.getAttribute('aria-invalid'), 'true');
  const errorDescription = await email.getAttribute('aria-describedby');
  assert.ok(errorDescription);
  assert.equal(await page.locator(`#${errorDescription}`).textContent(), 'This address is already on the invitation list.');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'action-email');
  assert.equal(await page.getByRole('status', {name: 'Action invocation count'}).textContent(), 'Action runs: 1');
  assert.equal(await page.getByRole('status', {name: 'Submitted reference code'}).textContent(), 'Action reference: REF-42', 'Action receives the uncontrolled field before React resets it');
  assert.equal(await email.inputValue(), 'learner@example.test', 'controlled value stays under React state');
  assert.equal(await reference.inputValue(), '', 'resolved Action resets uncontrolled fields even when it returns a validation message');
  await email.fill('learner@example.test');
  await page.getByLabel('Synthetic result').selectOption('success');
  await email.press('Enter');
  await page.getByRole('status').filter({hasText: 'Invite is ready for learner@example.test.'}).waitFor();
  assert.equal(await page.getByRole('status', {name: 'Action invocation count'}).textContent(), 'Action runs: 2');
  assert.deepEqual(errors, []);
  await page.close();
});

test('a rejected async form Action reaches its Error Boundary and keyboard recovery restores focus', async () => {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  const email = page.getByRole('textbox', {name: 'Invitation email'});
  await email.fill('learner@example.test');
  await page.getByLabel('Synthetic result').selectOption('reject');
  await email.press('Enter');
  await page.getByRole('alert').filter({hasText: 'Synthetic invitation service failure'}).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Return to invitation form');
  await page.keyboard.press('Enter');
  const restoredEmail = page.getByRole('textbox', {name: 'Invitation email'});
  await restoredEmail.waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'action-email');
  assert.deepEqual(errors, []);
  await page.close();
});

test('React event handlers keep a render snapshot while updater functions compose', async () => {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.getByRole('button', {name: 'Queue three direct updates'}).click();
  await page.getByRole('status', {name: 'Counter value'}).filter({hasText: 'Count: 1'}).waitFor();
  await page.getByRole('list', {name: 'State snapshot trace'}).getByText(/event read snapshot 0/u).waitFor();
  await page.getByRole('button', {name: 'Queue three functional updates'}).click();
  await page.getByRole('status', {name: 'Counter value'}).filter({hasText: 'Count: 4'}).waitFor();
  await page.getByRole('list', {name: 'State snapshot trace'}).getByText(/event read snapshot 1/u).waitFor();
  assert.deepEqual(errors, []);
  await page.close();
});

test('derived filtering works without duplicating state in an Effect', async () => {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.getByLabel('Filter tasks').fill('profile');
  const effectResults = page.getByRole('list', {name: 'Effect-derived task results'});
  const renderResults = page.getByRole('list', {name: 'Render-derived task results'});
  await effectResults.getByText('Map the profile route').waitFor();
  await renderResults.getByText('Map the profile route').waitFor();
  assert.equal(await effectResults.locator('li').count(), 2);
  assert.equal(await renderResults.locator('li').count(), 2);
  assert.equal(await page.getByRole('status', {name: 'Effect result count'}).textContent(), '2 matching tasks');
  assert.equal(await page.getByRole('status', {name: 'Render result count'}).textContent(), '2 matching tasks');
  await page.getByLabel('Filter tasks').fill('');
  await page.waitForFunction(() => document.querySelector('[aria-label="Effect-derived task results"]')?.children.length === 3);
  assert.equal(await effectResults.locator('li').count(), 3);
  assert.equal(await renderResults.locator('li').count(), 3);
  assert.deepEqual(errors, []);
  await page.close();
});

test('effect subscription cleans up on room switch and deliberate omission duplicates delivery', async () => {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  const count = page.getByRole('status', {name: 'Active room listener count'});
  await page.getByRole('button', {name: 'Publish sample'}).click();
  await page.getByRole('list', {name: 'Received room samples'}).getByText(/^alpha: sample/u).waitFor();
  await page.getByRole('button', {name: 'Room beta'}).click();
  await page.getByRole('status', {name: 'Active room listener count'}).filter({hasText:'Active listeners in beta: 1'}).waitFor();
  await page.getByRole('button', {name: 'Publish sample'}).click();
  await page.getByRole('list', {name: 'Received room samples'}).getByText(/^beta: sample/u).waitFor();
  await page.getByLabel('Deliberately omit cleanup').check();
  await page.getByRole('button', {name: 'Room alpha'}).click();
  await page.getByRole('status', {name: 'Active room listener count'}).filter({hasText:'Active listeners in alpha: 1'}).waitFor();
  await page.getByRole('button', {name: 'Room beta'}).click();
  await page.getByRole('status', {name: 'Active room listener count'}).filter({hasText:'Active listeners in beta: 2'}).waitFor();
  await page.getByRole('button', {name: 'Publish sample'}).click();
  await page.waitForFunction(() => {
    const samples = [...document.querySelectorAll('[aria-label="Received room samples"] li')].map(node => node.textContent);
    return samples.length >= 3 && samples.at(-1) === samples.at(-2);
  });
  const received = await page.getByRole('list', {name: 'Received room samples'}).getByText(/^beta: sample/u).count();
  assert.equal(await count.textContent(), 'Active listeners in beta: 2');
  assert.equal(received, 3);
  await page.getByLabel('Deliberately omit cleanup').uncheck();
  await page.getByRole('button', {name: 'Room alpha'}).click();
  await page.getByRole('button', {name: 'Room beta'}).click();
  await page.getByRole('status', {name: 'Active room listener count'}).filter({hasText:'Active listeners in beta: 2'}).waitFor();
  assert.deepEqual(errors, []);
  await page.close();
});

test('an obsolete slow Effect response cannot overwrite the newer selection', async () => {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.getByRole('button', {name: 'Load record B'}).click();
  await page.getByRole('status', {name: 'Latest record result'}).filter({hasText: 'Record B loaded'}).waitFor();
  await page.getByRole('list', {name: 'Effect request trace'}).getByText('Request A finished late; ignored').first().waitFor();
  assert.equal(await page.getByRole('status', {name: 'Latest record result'}).textContent(), 'Record B loaded');
  assert.deepEqual(errors, []);
  await page.close();

  const aborting = await browser.newPage();
  await aborting.goto(origin);
  const trace = aborting.getByRole('list', {name: 'Effect request trace'});
  await trace.getByText('Request A started').first().waitFor();
  await aborting.getByLabel('Effect cleanup strategy').selectOption('abort');
  await aborting.getByRole('button', {name: 'Load record B'}).click();
  await trace.getByText('Request A aborted by cleanup').waitFor();
  await aborting.getByRole('status', {name: 'Latest record result'}).filter({hasText: 'Record B loaded'}).waitFor();
  await aborting.waitForTimeout(1200);
  assert.equal(await aborting.getByRole('status', {name: 'Latest record result'}).textContent(), 'Record B loaded');
  assert.equal(await trace.getByText('Request A aborted by cleanup').count(), 1);
  await trace.getByText('Request B applied').waitFor();
  await aborting.close();
});

test('nested Suspense reveals the profile before recommendations and handles rejected work', async () => {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.getByRole('status').filter({hasText: 'Loading profile and recommendations'}).waitFor();
  await page.getByRole('heading', {name: 'Code-split panel loaded'}).waitFor();
  await page.getByText("Ada's profile ready").waitFor();
  await page.getByRole('status').filter({hasText: 'Loading recommendations'}).waitFor();
  await page.getByText('Recommendations ready').waitFor();
  await page.getByRole('button', {name: 'Load Grace'}).click();
  await page.getByText("Ada's profile ready").waitFor();
  assert.equal(await page.getByRole('status').filter({hasText: 'Loading profile and recommendations'}).count(), 0);
  await page.getByText("Grace's profile ready").waitFor();
  assert.deepEqual(errors, []);
  await page.close();

  const failed = await browser.newPage();
  await failed.goto(origin + '?reject=1');
  const recommendationError = failed.getByRole('alert').filter({hasText: 'Synthetic recommendation request failed'});
  await recommendationError.waitFor();
  await failed.getByText("Ada's profile ready").waitFor();
  await failed.getByRole('form', {name: 'React 19 invitation Action'}).waitFor();
  await failed.getByRole('button', {name: 'Retry with healthy data'}).click();
  await failed.getByText('Recommendations ready').waitFor();
  await failed.close();
});

test('lazy import rejection reaches an error boundary and profiler records commits', async () => {
  const failed = await browser.newPage();
  await failed.goto(origin + '?fail=1');
  await failed.getByRole('alert').filter({hasText: 'Synthetic deferred panel failure'}).waitFor();
  await failed.getByRole('heading', {name: 'State snapshots and queued updates'}).waitFor();
  await failed.getByRole('form', {name: 'React 19 invitation Action'}).waitFor();
  await failed.getByRole('button', {name: 'Retry with healthy data'}).click();
  await failed.getByRole('heading', {name: 'Code-split panel loaded'}).waitFor();
  await failed.close();

  const page = await browser.newPage({viewport: {width: 390, height: 844}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.getByRole('searchbox', {name: 'Filter 1,200 rows'}).fill('Sample 0001');
  await page.getByRole('list', {name: 'Filtered sample rows'}).getByText('Sample 0001', {exact: true}).waitFor();
  await page.waitForFunction(() => document.querySelector('[aria-label="Filtered sample rows"]')?.parentElement?.getAttribute('aria-busy') === 'false');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.getByRole('button', {name: 'Show recorded commits'}).click();
  await page.getByRole('heading', {name: 'Recent Profiler commits'}).waitFor();
  const sample = page.getByRole('list', {name: 'Recent Profiler commits'}).locator('li').first();
  await sample.waitFor();
  assert.match(await sample.textContent(), /^(?:mount|update|nested-update): actual \d+\.\d{2} ms; base \d+\.\d{2} ms \(local development sample\)$/u);
  await page.getByRole('heading', {name: 'Profiler and deferred search'}).scrollIntoViewIfNeeded();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  await page.close();
});

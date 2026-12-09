import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const playwright = process.env.TRAINING_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.TRAINING_PLAYWRIGHT_MODULE)
  : new URL('./mui-settings/node_modules/playwright-core/index.mjs', import.meta.url);
const { chromium } = await import(playwright.href);
const fixture = new URL('./frontend-variable-window.html', import.meta.url);
const html = await readFile(fixture, 'utf8');

test('real wheel, variable heights, corrected anchor and stable keyboard focus', { timeout: 60_000 }, async t => {
  const browser = await chromium.launch({
    chromiumSandbox: true,
    ...(process.env.TRAINING_CHROMIUM ? { executablePath: process.env.TRAINING_CHROMIUM } : { channel: 'chrome' }),
  });
  try {
    const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
    await context.route(/^https?:/u, route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const container = page.locator('#queue');
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const snapshot = (id = null) => container.evaluate((el, anchorId) => {
      const rows = [...el.querySelectorAll('[role=option]')];
      const origin = el.getBoundingClientRect().top + el.clientTop;
      const first = rows.find(row => row.getBoundingClientRect().bottom > origin
         && row.getBoundingClientRect().top < origin + el.clientHeight);
      const subject = anchorId ? document.getElementById(anchorId) : first;
      const selectedId = el.getAttribute('aria-activedescendant');
      const selected = document.getElementById(selectedId);
      return {
        first: first.id, id: subject.id, y: subject.getBoundingClientRect().top - origin,
        predecessorHeight: document.getElementById('ticket-' + (Number(subject.dataset.index))).offsetHeight,
        scroll: el.scrollTop, active: selectedId, ownsActive: el.contains(selected),
        activeVisible: selected.getBoundingClientRect().bottom > origin
          && selected.getBoundingClientRect().top < origin + el.clientHeight,
        selectedCount: rows.filter(row => row.getAttribute('aria-selected') === 'true').length,
        position: selected.getAttribute('aria-posinset'), total: selected.getAttribute('aria-setsize'),
        count: rows.length, ordered: rows.every((row,i) => i === 0 || row.offsetTop > rows[i-1].offsetTop),
        focus: document.activeElement === el,
      };
    }, id);
    async function prepare(markup) {
      if (markup === undefined) await page.goto(fixture.href);
      else await page.setContent(markup);
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      assert.ok(await container.evaluate(el => el === document.activeElement));
      await page.keyboard.press('ArrowDown');
      const activeNode = await page.locator('#ticket-2').elementHandle();
      const retiredNode = await page.locator('#ticket-3').elementHandle();
      const box = await container.boundingBox();
      assert.ok(box);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 3999);
      await page.waitForFunction(() => document.getElementById('queue').scrollTop > 3000
        && [...document.querySelectorAll('[role=option]')].some(
          row => Number(row.dataset.index) > 50));
      assert.equal(await retiredNode.evaluate(row => row.isConnected), false);
      await retiredNode.dispose();
      return activeNode;
    }
    async function resizePrevious(delta) {
      const before = await snapshot();
      const predecessor = 'ticket-' + (Number(before.first.slice('ticket-'.length)) - 1);
      const latest = Number(await container.getAttribute('data-batches') ?? '0');
      await page.keyboard.press('e');
      await page.waitForFunction(({ batch, id, height }) =>
        Number(document.getElementById('queue').dataset.batches) > batch &&
        document.getElementById(id)?.offsetHeight === height,
        { batch: latest, id: predecessor, height: before.predecessorHeight + delta });
    }
    function confirmState(state) {
      assert.ok(state.focus && state.ownsActive && !state.activeVisible);
      assert.equal(state.active, 'ticket-2');
      assert.equal(state.selectedCount, 1);
      assert.equal(state.position, '2');
      assert.equal(state.total, '600');
      assert.ok(state.count >= 5 && state.count <= 15, 'bounded DOM: ' + state.count);
      assert.ok(state.ordered);
    }
    for (const width of [320, 900]) {
      await page.setViewportSize({ width, height: 640 });
      const active = await prepare();
      const before = await snapshot();
      confirmState(before);
      await resizePrevious(37);
      const after = await snapshot(before.id);
      confirmState(after);
      assert.equal(after.predecessorHeight - before.predecessorHeight, 37);
      assert.equal(after.scroll - before.scroll, 37);
      assert.equal(after.first, before.first);
      assert.equal(after.y, before.y);
      await resizePrevious(-37);
      const collapsed = await snapshot(before.id);
      assert.equal(collapsed.scroll, before.scroll);
      assert.equal(collapsed.y, before.y);
      assert.equal(collapsed.predecessorHeight, before.predecessorHeight);
      assert.equal(await active.evaluate(row => row.isConnected && row === document.getElementById(row.id)), true);
      await active.dispose();
      await page.keyboard.press('ArrowDown');
      assert.equal(await container.getAttribute('aria-activedescendant'), 'ticket-3');
      assert.ok(await page.locator('#ticket-3').isVisible());
      assert.ok(await container.evaluate(el => el.scrollTop < 200));
      await page.keyboard.press('End');
      assert.equal(await container.getAttribute('aria-activedescendant'), 'ticket-600');
      assert.ok(await page.locator('#ticket-600').evaluate((el) => {
        const bounds = el.getBoundingClientRect(), viewport = el.closest('#queue').getBoundingClientRect();
        return bounds.top >= viewport.top && bounds.bottom <= viewport.bottom;
      }));
      await page.keyboard.press('Home');
      assert.equal(await container.getAttribute('aria-activedescendant'), 'ticket-1');
      await page.getByRole('option', { name: 'Ticket 4', exact: true }).click();
      assert.equal(await container.getAttribute('aria-activedescendant'), 'ticket-4');
      await page.keyboard.press('Tab');
      assert.equal(await page.getByRole('button', { name: 'Next control' }).evaluate(el =>
        el === document.activeElement), true);
      t.diagnostic(width + ' CSS px: measured +37/-37 px; anchor stayed at ' + before.y + ' px; ' + after.count + ' mounted options.');
    }
    const uncommented = html.replace(
      '  queue.scrollTop = prefix[anchor] + Math.min(offset, heights[anchor] - 1);',
      '  // Deliberate correction removal for the negative control.',
    );
    assert.notEqual(uncommented, html);
    const extra = await prepare(uncommented);
    const before = await snapshot();
    await resizePrevious(37);
    const after = await snapshot(before.id);
    assert.equal(after.scroll, before.scroll);
    assert.equal(after.predecessorHeight - before.predecessorHeight, 37);
    assert.equal(after.y - before.y, 37, 'uncorrected anchor should jump by measured change');
    await extra.dispose();
    assert.deepEqual(errors, []);
    t.diagnostic('Chrome ' + browser.version() + ': negative without scroll correction jumped 37 px.');
    await context.close();
  } finally {
    await browser.close();
  }
});

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const playwright = process.env.TRAINING_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.TRAINING_PLAYWRIGHT_MODULE)
  : new URL('./mui-settings/node_modules/playwright-core/index.mjs', import.meta.url);
const { chromium } = await import(playwright.href);
const mime = { html: 'text/html', css: 'text/css', js: 'text/javascript' };

async function start() {
  const server = createServer(async (req, res) => {
    const match = /^\/([a-z0-9-]+)\.(html|css|js)$/u.exec(req.url);
    if (!match) return res.writeHead(404).end();
    try {
      const bytes = await readFile(new URL(req.url.slice(1), root));
      res.writeHead(200, { 'content-type': mime[match[2]] + '; charset=utf-8' }).end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise(resolve => server.close(resolve)),
  };
}

test('shared topic filter explains matches, restores focus and keeps only populated groups',
  { timeout: 120_000 }, async t => {
    const pages = [];
    for (const name of (await readdir(root)).sort()) {
      if (name.endsWith('.html') && (await readFile(new URL(name, root), 'utf8'))
        .includes('class="lesson-topic-filter-label"')) pages.push(name);
    }
    assert.ok(pages.length >= 17, 'expected shared topic filter consumers');
    const lab = await start();
    let browser;
    try {
      browser = await chromium.launch({
        ...(process.env.TRAINING_CHROMIUM ? { executablePath: process.env.TRAINING_CHROMIUM } : { channel: 'chrome' }),
        ...(process.env.TRAINING_CONTAINER_CHROME === '1'
          ? { args: ['--disable-dev-shm-usage', '--single-process', '--no-zygote'] }
          : { chromiumSandbox: true }),
      });
      const context = await browser.newContext({ reducedMotion: 'reduce' });
      await context.route(/^https?:/u, route => route.request().url().startsWith(lab.origin + '/')
        ? route.continue() : route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(3000);
      for (const width of [320, 1280]) {
        await page.setViewportSize({ width, height: 760 });
        for (const name of pages) {
          const loaded = await page.goto(lab.origin + '/' + name, { waitUntil: 'domcontentloaded' });
          assert.equal(loaded.status(), 200);
          if (width === 320) await page.locator('#menuBtn').press('Enter');
          const filter = page.getByRole('textbox', { name: 'Filter course topics' });
          const sidebar = page.locator('#sidebar');
          const status = sidebar.getByRole('status');
          const clear = sidebar.getByRole('button', { name: 'Clear topic filter' });
          const topics = sidebar.locator('nav a[href^="#"]:not(.section-title)');
          const headings = sidebar.locator('nav .section-title');
          const initial = await topics.count();
          assert.ok(initial > 0, name);
          await status.waitFor();
          assert.equal(await status.textContent(), initial + ' topics', name);
          assert.equal(await clear.count(), 0, name);
          assert.ok(await headings.first().isVisible(), name);

          await filter.fill('zqnonexistenttopickwd');
          assert.equal(await status.textContent(), 'No matching topics. Try a different word.', name);
          const contrast = await status.evaluate(el => {
            const channel = x => {
              const v = Number(x) / 255;
              return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
            };
            const light = paint => {
              const match = /^rgb\((\d+), (\d+), (\d+)\)$/u.exec(paint);
              if (!match) throw new Error('Expected opaque paint, got ' + paint);
              return .2126 * channel(match[1]) + .7152 * channel(match[2]) + .0722 * channel(match[3]);
            };
            const pair = [light(getComputedStyle(el).color), light(getComputedStyle(el.parentElement).backgroundColor)];
            return (Math.max(...pair) + .05) / (Math.min(...pair) + .05);
          });
          assert.ok(contrast >= 4.5, name + ': feedback contrast ' + contrast);
          assert.ok(await clear.isVisible(), name);
          assert.equal(await clear.evaluate(el => getComputedStyle(el).transitionDuration), '0s', name);
          assert.equal(await topics.filter({ visible: true }).count(), 0, name);
          assert.equal(await headings.filter({ visible: true }).count(), 0, name);

          await clear.press('Enter');
          assert.ok(await filter.evaluate(el => el === document.activeElement), name);
          assert.equal(await filter.inputValue(), '', name);
          assert.equal(await status.textContent(), initial + ' topics', name);

          const query = (await topics.first().innerText()).trim();
          await filter.fill(query);
          const matching = await topics.filter({ visible: true }).count();
          assert.ok(matching > 0 && matching < initial, name);
          assert.equal(await status.textContent(), matching + (matching === 1 ? ' topic' : ' topics') + ' found', name);
          const emptyVisibleGroup = await sidebar.locator('nav').evaluate(nav => {
            let heading = null, hasResult = false;
            for (const el of nav.querySelectorAll(':scope > .section-title, :scope > a[href^="#"]')) {
              if (el.classList.contains('section-title')) {
                if (heading && !heading.hidden && !hasResult) return true;
                heading = el;
                hasResult = false;
              } else if (el.style.display !== 'none') hasResult = true;
            }
            return heading && !heading.hidden && !hasResult;
          });
          assert.equal(emptyVisibleGroup, false, name);
          if (width === 320) {
            await filter.dispatchEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true });
            assert.equal(await filter.inputValue(), query, name);
            assert.equal(await page.locator('#menuBtn').getAttribute('aria-expanded'), 'true', name);
          }
          await filter.press('Escape');
          assert.equal(await filter.inputValue(), '', name);
          assert.equal(await status.textContent(), initial + ' topics', name);
          if (width === 320) {
            assert.ok(await filter.isVisible(), name);
            await filter.press('Escape');
            assert.equal(await page.locator('#menuBtn').getAttribute('aria-expanded'), 'false', name);
          }
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
        }
      }
      await page.emulateMedia({ reducedMotion: 'no-preference', forcedColors: 'none' });
      await page.goto(lab.origin + '/frontend-system-design.html');
      await page.getByRole('textbox', { name: 'Filter course topics' }).fill('caching');
      const clear = page.getByRole('button', { name: 'Clear topic filter' });
      assert.equal(await clear.evaluate(el => getComputedStyle(el).transitionDuration), '0.14s');
      await page.emulateMedia({ forcedColors: 'active' });
      assert.equal(await clear.evaluate(el => getComputedStyle(el).transitionDuration), '0s');
      await clear.press('Tab');
      await page.keyboard.press('Shift+Tab');
      assert.ok(await clear.evaluate(el => {
        const style = getComputedStyle(el);
        return el === document.activeElement && style.outlineStyle === 'solid' && parseFloat(style.outlineWidth) >= 2;
      }));
      t.diagnostic('Chromium ' + browser.version() + ': ' + pages.length +
        ' guides at 320/1280, reduced motion; active forced colors and standard-motion affordance checked.');
      await context.close();
    } finally {
      await browser?.close();
      await lab.close();
    }
  });

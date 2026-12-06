// Node 22+, Playwright 1.63.0, and that release's three browser builds.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const dependency = process.env.TRAINING_PLAYWRIGHT || 'playwright';
const { chromium, firefox, webkit } = require(dependency);
const { version } = require(require.resolve(dependency + '/package.json'));
assert.equal(version, '1.63.0');

const fixture = await readFile(new URL('./reservation-filter.html', import.meta.url));
const server = createServer((req, res) => {
  if (new URL(req.url, 'http://127.0.0.1').pathname !== '/reservation-filter.html') {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'}).end(fixture);
});
try {
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/reservation-filter.html';
  for (const engine of [chromium, firefox, webkit]) {
    // Playwright disables Chromium's sandbox unless explicitly requested. Preserve it.
    const browser = await engine.launch(engine === chromium ? {chromiumSandbox:true} : {});
    try {
      const page = await browser.newPage({viewport:{width:320,height:640}});
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(url);
      const focussed = () => page.evaluate(() => document.activeElement.id);
      const fits = () => page.evaluate(() => innerWidth === 320 && document.documentElement.scrollWidth <= innerWidth);
      assert.ok(await fits(), 'initial form exceeds 320 CSS px');
      await page.locator('#apply').focus();
      await page.keyboard.press('Enter');
      assert.equal(await focussed(), 'summary-heading');
      assert.ok(await fits(), 'validation state exceeds 320 CSS px');
      const opener = page.getByRole('button', {name:'Open filter help'});
      const dialog = page.getByRole('dialog', {name:'Reservation filter help'});
      await opener.focus();
      await page.keyboard.press('Enter');
      await dialog.waitFor();
      assert.equal(await focussed(), 'close-help');
      assert.ok(await fits(), 'modal state exceeds 320 CSS px');
      assert.ok(await dialog.evaluate(el => {
        const bounds = el.getBoundingClientRect();
        return bounds.left >= 0 && bounds.right <= innerWidth && el.scrollWidth <= el.clientWidth;
      }), 'dialog text is clipped or overflows horizontally');
      // Engines may expose the dialog container or browser chrome during a cycle.
      // Neither Tab direction may move focus into the background form.
      for (const key of ['Tab','Shift+Tab']) {
        const observed = [];
        for (let i=0; i<3; i++) {
          await page.keyboard.press(key);
          observed.push(await focussed());
        }
        assert.ok(observed.every(id => ['','filter-help','close-help','help-guide'].includes(id)),
          'keyboard reached background: ' + observed.join(','));
        assert.ok(observed.some(id => id === 'close-help' || id === 'help-guide'),
          'keyboard did not revisit a modal control: ' + observed.join(','));
      }
      // Explicitly attempt background focus while the genuine modal makes it inert.
      await page.evaluate(() => document.querySelector('#party').focus());
      assert.notEqual(await focussed(), 'party');
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      await page.waitForFunction(() => document.activeElement.id === 'open-help');
      await page.keyboard.press('Enter');
      await dialog.waitFor();
      assert.equal(await focussed(), 'close-help');
      await page.keyboard.press('Enter');
      await dialog.waitFor({state:'hidden'});
      await page.waitForFunction(() => document.activeElement.id === 'open-help');
      assert.deepEqual(errors, []);
      const fallback = await browser.newPage({javaScriptEnabled:false, viewport:{width:320,height:640}});
      await fallback.goto(url);
      assert.ok(await fallback.locator('#inline-help').isVisible());
      assert.ok(!await fallback.locator('#open-help').isVisible());
      await fallback.locator('summary').focus();
      await fallback.keyboard.press('Enter');
      assert.ok(await fallback.locator('#inline-help').evaluate(el => el.open));
      const unsupported = await browser.newPage();
      await unsupported.addInitScript(() => {
        Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {value:undefined});
      });
      await unsupported.goto(url);
      assert.ok(await unsupported.locator('#inline-help').isVisible());
      assert.ok(!await unsupported.locator('#open-help').isVisible());
      assert.ok(!await unsupported.locator('#filter-help').isVisible());
      console.log(engine.name() + ' ' + browser.version() + ': reflow, keyboard modal, focus return and no-JS help PASS');
    } finally {
      await browser.close();
    }
  }
} finally {
  server.closeAllConnections();
  if (server.listening) await new Promise((ok, fail) => server.close(error => error ? fail(error) : ok()));
}

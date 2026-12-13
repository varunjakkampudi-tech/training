// Node 22+ with Playwright 1.63.0 and its matching browser downloads.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const dependency = process.env.TRAINING_PLAYWRIGHT || 'playwright';
const { chromium, firefox, webkit } = require(dependency);
const engines = { chromium, firefox, webkit };
const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(engines);
assert.ok(names.every(name => Object.hasOwn(engines, name)), 'choose chromium, firefox or webkit');
assert.equal(require(require.resolve(dependency + '/package.json')).version, '1.63.0');

const fixture = await readFile(new URL('./grid-intrinsic-overflow.html', import.meta.url), 'utf8');
const withoutMinimum = fixture.replaceAll('minmax(0, 1fr)', '1fr');
assert.notEqual(withoutMinimum, fixture, 'negative control must actually remove the explicit minimum');
const server = createServer((req, res) => {
  if (req.url !== '/fixed' && req.url !== '/regression') return res.writeHead(404).end();
  res.writeHead(200, {'content-type': 'text/html; charset=utf-8'})
    .end(req.url === '/fixed' ? fixture : withoutMinimum);
});

try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  for (const name of names) {
    const engine = engines[name];
    const executablePath = name === 'chromium' ? process.env.TRAINING_CHROMIUM : undefined;
    const browser = await engine.launch(name === 'chromium' ? {chromiumSandbox: true, executablePath} : {});
    try {
      const page = await browser.newPage({javaScriptEnabled: false});
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({width, height: 800});
        assert.equal((await page.goto(url + '/fixed')).status(), 200);
        await page.keyboard.press('Tab');
        assert.equal(await page.locator(':focus').textContent(), 'Log detail');
        await page.keyboard.press('Tab');
        const log = page.getByRole('region', {name: 'Scrollable log line'});
        assert.equal(await log.evaluate(el => el === document.activeElement), true);
        const result = await log.evaluate(el => {
          const tail = document.querySelector('#tail');
          const main = document.querySelector('main');
          const viewRight = el.getBoundingClientRect().left + el.clientLeft + el.clientWidth;
          const fit = document.documentElement.scrollWidth <= innerWidth && main.getBoundingClientRect().right <= innerWidth;
          const hiddenBeforeScroll = tail.getBoundingClientRect().right > viewRight;
          el.scrollLeft = el.scrollWidth;
          return {fit, hiddenBeforeScroll, moved: el.scrollLeft > 0,
            tailReachable: tail.getBoundingClientRect().right <= viewRight};
        });
        assert.deepEqual(result, {fit: true, hiddenBeforeScroll: true, moved: true, tailReachable: true},
          engine.name() + ' at ' + width + 'px must keep the page within the viewport and the line reachable');
        assert.equal((await page.goto(url + '/regression')).status(), 200);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          engine.name() + ' at ' + width + 'px must catch the plain 1fr regression');
      }
      console.log(engine.name() + ' ' + browser.version() + ': 320/390/1280px, fixed and negative control PASS');
    } finally {
      await browser.close();
    }
  }
} finally {
  server.closeAllConnections();
  if (server.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}

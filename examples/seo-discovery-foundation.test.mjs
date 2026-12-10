import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { chromium } from './mui-settings/node_modules/playwright-core/index.mjs';

const ITEM = '/catalog/kettle';
const PREVIEW = '/preview/kettle';
const DUPLICATE = ITEM + '?ref=course';
const ROBOTS = 'User-agent: *\nDisallow: /preview/\n';
const html = (head, body) =>
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Training catalog</title>' + head +
  '</head><body>' + body + '</body></html>';

async function withFixture(fault, check) {
  const requests = [];
  let origin;
  const server = createServer((request, response) => {
    requests.push(request.url);
    const reply = (status, type, body) => {
      response.writeHead(status, {'Content-Type': type + '; charset=utf-8'});
      response.end(body);
    };
    const product = '<h1>Steel kettle</h1><span id="stock">Stock not checked</span>' +
      '<script>document.querySelector("#stock").textContent = "In stock in this fixture"</script>';
    const canonical = href => '<link rel="canonical" href="' + origin + href + '">';
    switch (request.url) {
      case '/':
        return reply(200, 'text/html', html('', '<h1>Catalog</h1>' +
          (fault === 'missing-href' ? '<button>Steel kettle</button>' : '<a href="' + ITEM + '">Steel kettle</a>') +
          '<a href="' + PREVIEW + '">Public preview fixture</a>'));
      case '/robots.txt':
        return reply(200, 'text/plain', fault === 'opened-preview' ? 'User-agent: *\nDisallow:\n' : ROBOTS);
      case ITEM:
        return reply(200, 'text/html', html(canonical(ITEM), product));
      case DUPLICATE:
        return reply(200, 'text/html', html(canonical(fault === 'misdirected-canonical' ? PREVIEW : ITEM), product));
      case PREVIEW:
        return reply(200, 'text/html', html('<meta name="robots" content="noindex">', '<h1>Synthetic preview</h1>'));
      default:
        return reply(404, 'text/plain', 'Missing');
    }
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
    await check(origin, requests);
  } finally {
    if (server.listening) await new Promise((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve()));
  }
}

async function scopedContext(browser, origin, javaScriptEnabled) {
  const context = await browser.newContext({javaScriptEnabled, serviceWorkers:'block'});
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ?
    route.continue() : route.abort());
  return context;
}

async function verifyFoundation(browser, fault) {
  await withFixture(fault, async (origin, requests) => {
    const standard = await scopedContext(browser, origin, false);
    try {
      const page = await standard.newPage();
      assert.equal((await page.goto(origin)).status(), 200);
      const links = await page.locator('main a[href], body > a[href]').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
      assert.deepEqual(links, [ITEM, PREVIEW], 'Discoverable link contract');
      const robots = await fetch(origin + '/robots.txt', {signal:AbortSignal.timeout(5_000), redirect:'error'});
      assert.equal(robots.status, 200);
      const robotsText = await robots.text();
      assert.equal(robotsText, ROBOTS, 'Preview exclusion differs from the one-rule fixture');
      // This is deliberately not a generic robots parser. It handles just the validated fixture.
      const crawl = links.filter(path => !path.startsWith('/preview/'));
      assert.deepEqual(crawl, [ITEM]);
      for (const path of crawl) assert.equal((await page.goto(origin + path)).status(), 200);
      assert.ok(requests.includes(ITEM) && !requests.includes(PREVIEW), 'Harness must not request the excluded preview');
      assert.equal(await page.locator('h1').innerText(), 'Steel kettle');
      assert.equal(await page.locator('#stock').innerText(), 'Stock not checked');

      const rendered = await scopedContext(browser, origin, true);
      try {
        const view = await rendered.newPage();
        for (const path of [ITEM, DUPLICATE]) {
          assert.equal((await view.goto(origin + path)).status(), 200);
          assert.equal(await view.locator('h1').innerText(), 'Steel kettle');
          assert.equal(await view.locator('#stock').innerText(), 'In stock in this fixture');
          assert.deepEqual(await view.locator('head link[rel=canonical]').evaluateAll(nodes => nodes.map(node => node.href)),
            [origin + ITEM], 'Canonical hint must name the preferred URL');
        }
        // Manual inspection is outside the crawl harness. The crawl exclusion does not deny HTTP access.
        assert.equal((await view.goto(origin + PREVIEW)).status(), 200);
        assert.equal(await view.locator('head meta[name=robots]').getAttribute('content'), 'noindex');
      } finally {
        await rendered.close();
      }
    } finally {
      await standard.close();
    }
  });
}

test('SEO foundation separates link discovery, crawl policy, browser rendering and indexing signals',
  {timeout:60_000}, async t => {
    const browser = await chromium.launch({chromiumSandbox:true,
      ...(process.env.TRAINING_CHROMIUM ? {executablePath:process.env.TRAINING_CHROMIUM} : {})});
    try {
      await t.test('fixture evidence with and without JavaScript', () => verifyFoundation(browser));
      for (const [fault, message] of [
        ['missing-href', /Discoverable link contract/],
        ['opened-preview', /Preview exclusion differs/],
        ['misdirected-canonical', /Canonical hint must name/],
      ]) await t.test('detects ' + fault, () => assert.rejects(verifyFoundation(browser, fault), message));
    } finally {
      await browser.close();
    }
  });

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium, firefox} from './mui-settings/node_modules/playwright-core/index.mjs';

const engines = {chromium, firefox};
const engine = process.env.TRAINING_ENGINE ?? 'chromium';
assert.ok(Object.hasOwn(engines, engine), 'Choose chromium or firefox');
const executablePath = process.env.TRAINING_CHROMIUM;
assert.ok(!executablePath || engine === 'chromium', 'Chrome override requires chromium');

function fixture(query, leak = '') {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
    <title>Offline order tools</title>
    <style>
      .tools {display:block; padding:0; list-style:none;}
      .tools li {padding:.5rem;}
      @supports (${query}) {
        .tools {display:grid; grid-template-columns:repeat(2,minmax(0,1fr));}
      }
      ${leak}
    </style>
    <main>
      <h1>Order tools</h1><ul class="tools">
        <li><a href="#receipt">View receipt</a></li>
        <li><a href="#delivery">Track delivery</a></li>
      </ul>
      <h2 id="receipt">Receipt</h2><h2 id="delivery">Delivery</h2>
    </main>
  </html>`;
}

async function observe(page) {
  const list = page.locator('.tools');
  return list.evaluate(el => {
    const [first, second] = [...el.children].map(item => item.getBoundingClientRect());
    return {
      display: getComputedStyle(el).display,
      stacked: second.top > first.top,
      sideBySide: second.top === first.top && second.left > first.left,
    };
  });
}

function assertFallback(result) {
  assert.deepEqual(result, {display:'block', stacked:true, sideBySide:false});
}

test('capability gate preserves source order and usable links with or without enhancement',
  {timeout:30000}, async t => {
    const browser = await engines[engine].launch(engine === 'chromium' ? {
      ...(executablePath ? {executablePath} : {}), chromiumSandbox:true,
    } : {});
    try {
      t.diagnostic(`${engine} ${browser.version()}, Node ${process.versions.node}`);
      const context = await browser.newContext({javaScriptEnabled:false, viewport:{width:640,height:500}});
      await context.route(/^https?:/u, route => route.abort());
      const page = await context.newPage();
      await page.goto(new URL('../crossbrowser.html#capability-fallback-lab', import.meta.url).href);
      assert.ok(await page.getByRole('heading',{name:'Lab: prove the baseline before enhancing it'}).isVisible());
      assert.equal(await page.getByRole('link',{name:'offline browser fixture'}).getAttribute('href'),
        './examples/crossbrowser-capability.test.mjs');
      const unsupported = 'display: training-nonexistent-layout';
      for (const [query, enhanced] of [['display: grid',true],[unsupported,false]]) {
        await page.setContent(fixture(query));
        const result = await observe(page);
        if (enhanced) assert.deepEqual(result, {display:'grid',stacked:false,sideBySide:true});
        else assertFallback(result);
        for (const [name, fragment] of [['View receipt','#receipt'],['Track delivery','#delivery']]) {
          await page.keyboard.press('Tab');
          const link = page.getByRole('link',{name,exact:true});
          assert.ok(await link.evaluate(el => el === document.activeElement));
          assert.equal(await link.getAttribute('href'),fragment);
        }
      }
      await page.setContent(fixture(unsupported,'.tools {display:none;}'));
      const awaitedMutant = await observe(page);
      assert.equal(await page.getByRole('link',{name:'View receipt'}).isVisible(),false);
      assert.throws(() => assertFallback(awaitedMutant), {code:'ERR_ASSERTION'});
    } finally {
      await browser.close();
    }
  });

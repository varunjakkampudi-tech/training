import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from './mui-settings/node_modules/playwright-core/index.mjs';
import { startStockLab } from './frontend-system-stock-cache.mjs';

test('browser cache, validation, and timing evidence across two stock views',{timeout:45000},async () => {
  const lab = await startStockLab();
  let browser;
  try {
    browser = await chromium.launch({chromiumSandbox:true,
      ...(process.env.TRAINING_CHROMIUM ? {executablePath:process.env.TRAINING_CHROMIUM} : {})});
    const page = await browser.newPage({viewport:{width:320,height:720}});
    page.setDefaultTimeout(5000);
    const pageErrors = [];
    page.on('pageerror',error => pageErrors.push(error.message));
    const assetStats = () => page.evaluate(() => {
      const entry = performance.getEntriesByName(location.origin + '/assets/stock-v1.js')[0];
      return {transfer:entry.transferSize, decoded:entry.decodedBodySize};
    });
    await page.goto(lab.origin);
    const cold = await assetStats();
    assert.ok(cold.transfer > 0 && cold.decoded > 0, 'cold transfer should contain content');
    await page.getByRole('link',{name:'Another stock view'}).click();
    await page.waitForLoadState('load');
    const warm = await assetStats();
    assert.deepEqual(warm,{transfer:0, decoded:cold.decoded});
    assert.equal(lab.requests.filter(r => r.route === '/assets/stock-v1.js').length,1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    const trigger = page.getByRole('button',{name:'Check stock'});
    const status = page.getByRole('status');
    await trigger.focus();
    for (const [expected,count] of [['12 items (v1)',1],['12 items (v1)',2],['7 items (v2)',3]]) {
      if (count === 3) lab.advanceStock();
      await trigger.press('Enter');
      await page.waitForFunction(({expected,count}) =>
        document.querySelector('#stock').textContent === expected &&
        !document.querySelector('#refresh').disabled &&
        performance.getEntriesByName('stock:click-to-dom','measure').length === count,{expected,count});
      assert.equal(await status.textContent(), expected);
    }
    assert.deepEqual(lab.requests.filter(r => r.route === '/stock').map(({status,validator}) => [status, validator]),
      [[200,null],[304,'"v1"'],[200,'"v1"']]);
    const metrics = await page.evaluate(() => performance.getEntriesByName('stock:click-to-dom','measure')
      .map(entry => ({kind:entry.entryType,duration:entry.duration})));
    assert.equal(metrics.length,3);
    assert.ok(metrics.every(metric => metric.kind === 'measure' && Number.isFinite(metric.duration) && metric.duration >= 0));
    assert.deepEqual(pageErrors,[]);
    console.log(JSON.stringify({cold,warm,stockStatuses:[200,304,200],metrics}));
  } finally {
    try {await browser?.close();} finally {await lab.close();}
  }
});

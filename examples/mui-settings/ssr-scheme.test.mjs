import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {startSchemeLab} from './ssr-scheme-serve.mjs';

const colors = {dark:'rgb(16, 24, 32)',light:'rgb(246, 248, 251)'};
async function observe(lab,browser,{cookie,path='/',initial,client,mismatch=false}) {
  const context = await browser.newContext({colorScheme:initial === 'dark' ? 'light' : 'dark'});
  if (cookie) await context.addCookies([{name:'training-scheme',value:cookie,url:lab.url}]);
  let release;
  const gate = new Promise(resolve => {release=resolve;});
  try {
    const expectedClient = client ?? initial;
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== new URL(lab.url).origin) return route.abort();
      if (url.pathname === '/hydrate.js') await gate;
      return route.continue();
    });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('console',msg => {if (msg.type() === 'error') consoleErrors.push(msg.text());});
    page.on('pageerror',error => consoleErrors.push(error.message));
    page.setDefaultTimeout(8000);
    const response = await page.goto(new URL(path,lab.url).href,{waitUntil:'commit'});
    assert.match(response.headers()['cache-control'],/private, no-store/);
    const button = page.getByRole('button',{name:'Toggle scheme'});
    const status = page.getByRole('status');
    await button.waitFor({state:'visible'});
    const raw = await response.allHeaders();
    assert.equal(raw['content-type'],'text/html; charset=utf-8');
    assert.equal(await status.textContent(),'Active scheme: ' + initial);
    await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length === 1);
    const first = await page.evaluate(() => ({
      appearance:getComputedStyle(document.body).backgroundColor,
      fcp:performance.getEntriesByName('first-contentful-paint')[0].startTime,
      clientStarted:Object.hasOwn(globalThis,'labHydrationErrors'),
    }));
    assert.equal(first.appearance,colors[initial]);
    assert.ok(first.fcp > 0);
    assert.equal(first.clientStarted,false);
    assert.equal(await button.getAttribute('data-ready'),'false');
    await button.evaluate(el => { el.ssrNodeEvidence = true; });
    release();
    await page.waitForFunction(() => document.querySelector('#toggle')?.dataset.ready === 'true');
    assert.equal(await status.textContent(),'Active scheme: ' + expectedClient);
    const errors=await page.evaluate(() => globalThis.labHydrationErrors);
    assert.equal(await button.evaluate(el => el.ssrNodeEvidence === true),!mismatch);
    if (mismatch) {
      assert.ok(errors.some(error => /hydration|didn't match/i.test(error)),JSON.stringify(errors));
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor),colors[expectedClient]);
    } else {
      assert.deepEqual(errors,[]);
      assert.deepEqual(consoleErrors,[]);
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor),colors[initial]);
      await button.focus();
      await page.keyboard.press('Enter');
      const toggled = initial === 'dark' ? 'light' : 'dark';
      assert.equal(await status.textContent(),'Active scheme: ' + toggled);
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor),colors[toggled]);
      assert.equal(await button.evaluate(el => el === document.activeElement),true);
    }
    return first;
  } finally {
    release();
    await context.close();
  }
}

test('SSR-selected Material UI theme paints before deferred React starts', {timeout:50_000}, async t => {
  const lab=await startSchemeLab();
  let browser;
  try {
    browser=await chromium.launch({
      ...(process.env.TRAINING_CHROMIUM ? {executablePath:process.env.TRAINING_CHROMIUM} : {channel:'chrome'}),
      chromiumSandbox:true,
    });
    const dark=await observe(lab,browser,{cookie:'dark',initial:'dark'});
    const light=await observe(lab,browser,{cookie:'unrecognized',initial:'light'});
    await observe(lab,browser,{cookie:'dark',path:'/mismatch',initial:'dark',client:'light',mismatch:true});
    t.diagnostic('Chrome '+browser.version()+': pre-hydration FCP dark '+dark.appearance+
      ' and default/light '+light.appearance+'; deliberate mismatch recovered.');
  } finally {
    try {if (browser) await browser.close();} finally {await lab.close();}
  }
});

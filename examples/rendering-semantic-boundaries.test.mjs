import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium,firefox,webkit} from './mui-settings/node_modules/playwright-core/index.mjs';
import {startRenderingLab} from './rendering-semantic-boundaries.mjs';

const engines={chromium,firefox,webkit};
const chosen=process.env.TRAINING_ENGINE ?? 'chromium';
assert.ok(Object.hasOwn(engines,chosen),'expected chromium, firefox or webkit');

test('server routes preserve semantics and keyboard path before or without client code',{timeout:50_000},async t=>{
  const lab=await startRenderingLab();
  let browser;
  try {
    browser=await engines[chosen].launch(chosen==='chromium' ? {
      chromiumSandbox:true,
      ...(process.env.TRAINING_CHROMIUM ? {executablePath:process.env.TRAINING_CHROMIUM}:{}),
    }:{});
    const browserPhase=async (options,control,verify)=>{
      const context=await browser.newContext(options);
      try {
        await context.route('**/*',route=>{
          const url=new URL(route.request().url());
          return url.origin===lab.base ? control(route,url):route.abort();
        });
        const page=await context.newPage();
        page.setDefaultTimeout(9000);
        await verify(page);
      } finally {await context.close();}
    };
    const raw=await fetch(lab.base+'/incidents/open');
    assert.equal(raw.status,200);
    assert.match(await raw.text(),/<h1>Open incidents<\/h1>.*Queue latency above target/u);
    assert.equal((await fetch(lab.base+'/incidents/unknown')).status,404);
    const checkSSR=async(page,state)=>{
      assert.equal(await page.title(),state+' incidents');
      assert.equal(await page.getByRole('main').getByRole('heading',{level:1}).textContent(),state+' incidents');
      assert.equal(await page.getByRole('list',{name:'Incidents'}).getByRole('listitem').count(),2);
      assert.equal(await page.getByRole('link',{name:state+' incidents',exact:true}).getAttribute('aria-current'),'page');
    };
    const press=async(page,name,url)=>{
      await page.getByRole('link',{name,exact:true}).focus();
      await Promise.all([page.waitForURL(url),page.keyboard.press('Enter')]);
    };
    await browserPhase({javaScriptEnabled:false},route=>route.continue(),async page=>{
      await page.goto(lab.base+'/incidents/open');
      await checkSSR(page,'Open');
      await press(page,'Skip to incident list','**/incidents/open#results');
      assert.equal(await page.evaluate(()=>document.activeElement.id),'results');
      await press(page,'Closed incidents','**/incidents/closed');
      await checkSSR(page,'Closed');
      await page.goBack();
      await checkSSR(page,'Open');
    });
    await browserPhase({},(route,url)=>url.pathname==='/optional.js'?route.abort():route.continue(),
      async page=>{
        await page.goto(lab.base+'/incidents/closed');
        assert.equal(await page.evaluate(()=>document.documentElement.dataset.enhancement),undefined);
        await checkSSR(page,'Closed');
        await press(page,'Open incidents','**/incidents/open');
        await checkSSR(page,'Open');
      });
    let release;
    const gate=new Promise(resolve=>{release=resolve;});
    try {
      await browserPhase({},async(route,url)=>{
        if (url.pathname==='/api/incidents/open') await gate;
        return route.continue();
      },async page=>{
        try {
          await page.goto(lab.base+'/client');
          assert.equal(await page.getByRole('main').getAttribute('aria-busy'),'true');
          assert.equal(await page.getByRole('status').textContent(),'Loading incident list');
          assert.equal(await page.getByRole('list',{name:'Incidents'}).count(),0);
          assert.equal(await page.getByRole('link',{name:'Open server-rendered list'}).count(),1);
          release();
          await page.getByRole('list',{name:'Incidents'}).waitFor();
          assert.equal(await page.getByRole('listitem').count(),2);
          assert.equal(await page.getByRole('status').textContent(),'2 incidents loaded');
          assert.equal(await page.getByRole('main').getAttribute('aria-busy'),null);
        } finally {release();}
      });
    } finally {release();}
    await browserPhase({},(route,url)=>url.pathname==='/api/incidents/open'?
      route.fulfill({status:503,body:'fixture temporarily unavailable'}):route.continue(),async page=>{
      await page.goto(lab.base+'/client');
      await page.getByText('Client list unavailable. The server-rendered list is still available.').waitFor();
      assert.equal(await page.getByRole('main').getAttribute('aria-busy'),null);
      await press(page,'Open server-rendered list','**/incidents/open');
      await checkSSR(page,'Open');
    });
    t.diagnostic(chosen+' '+browser.version()+': raw HTML, skip focus, history, no/blocked script, held fetch + failure fallback.');
  } finally {
    try {if (browser) await browser.close();}
    finally {await lab.close();}
  }
});

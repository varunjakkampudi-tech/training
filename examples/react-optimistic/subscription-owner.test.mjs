import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {build} from 'esbuild';
import {chromium} from '../mui-settings/node_modules/playwright-core/index.mjs';

async function withFixture(browser, omitCleanup, verify) {
  const directory=fileURLToPath(new URL('.',import.meta.url));
  const source=await readFile(new URL('subscription-owner-app.jsx',import.meta.url),'utf8');
  assert.match(source,/return stop;/);
  const content=omitCleanup?source.replace('return stop;','return undefined;'):source;
  const compiled=await build({stdin:{contents:content,loader:'jsx',resolveDir:directory},
    bundle:true,write:false,format:'iife',platform:'browser',
    define:{'process.env.NODE_ENV':'"development"'}});
  const server=createServer((req,res)=>{
    if (req.method !== 'GET') return res.writeHead(404).end();
    if (req.url === '/app.js') {
      return res.writeHead(200,{'Content-Type':'application/javascript','Cache-Control':'no-store'})
        .end(compiled.outputFiles[0].contents);
    }
    if (req.url !== '/') return res.writeHead(404).end();
    return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'})
      .end('<!doctype html><html lang="en"><meta charset="utf-8"><title>Subscription ownership</title>'+
        '<div id="root"></div><script defer src="/app.js"></script></html>');
  });
  let context;
  try {
    await new Promise((resolve,reject)=>{
      server.once('error',reject);
      server.listen(0,'127.0.0.1',resolve);
    });
    const base='http://127.0.0.1:'+server.address().port;
    context=await browser.newContext();
    await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error') errors.push(message.text());});
    await page.goto(base+'/');
    await page.waitForFunction(()=>globalThis.trainingEffectStats?.().alpha.setup>=2);
    await verify(page);
    assert.deepEqual(errors,[]);
  } finally {
    try { if (context) await context.close(); }
    finally {
      if (server.listening) await new Promise(resolve=>{
        server.close(resolve);
        server.closeAllConnections();
      });
    }
  }
}

test('StrictMode, room switch, parent history and cleanup are observable in Chrome',{timeout:30_000},async t=>{
  const browser=await chromium.launch({
    ...(process.env.TRAINING_CHROMIUM?{executablePath:process.env.TRAINING_CHROMIUM}:{channel:'chrome'}),
    chromiumSandbox:true,
  });
  try {
    await withFixture(browser,false,async page=>{
      const stats=()=>page.evaluate(()=>globalThis.trainingEffectStats());
      const active=async(channel,count)=>page.waitForFunction(
        ({channel,count})=>globalThis.trainingEffectStats()[channel].active===count,{channel,count});
      const press=async name=>{
        const button=page.getByRole('button',{name,exact:true});
        await button.focus();
        await page.keyboard.press('Enter');
      };
      const rows=()=>page.getByRole('list',{name:'Delivered samples'}).getByRole('listitem').allTextContents();
      const note=()=>page.getByRole('textbox',{name:'Local note'});
      assert.deepEqual((await stats()).alpha,{setup:2,cleanup:1,active:1});
      await press('Emit alpha');
      assert.deepEqual(await rows(),['alpha sample 1']);
      await note().fill('draft belongs to alpha visit');
      await press('View beta');
      await active('alpha',0);
      await active('beta',1);
      assert.equal(await note().inputValue(),'');
      assert.deepEqual(await rows(),[]);
      await press('Emit alpha');
      assert.deepEqual(await rows(),[]);
      await press('Emit beta');
      assert.deepEqual(await rows(),['beta sample 3']);
      await press('Hide panel');
      await active('beta',0);
      assert.equal(await page.getByRole('region',{name:'Active room'}).count(),0);
      await press('Emit beta');
      await press('Show panel');
      await active('beta',1);
      assert.deepEqual(await rows(),['beta sample 3']);
      await press('View alpha');
      await active('beta',0);
      await active('alpha',1);
      assert.equal(await note().inputValue(),'');
      assert.deepEqual(await rows(),['alpha sample 1']);
    });
    await withFixture(browser,true,async page=>{
      const stats=await page.evaluate(()=>globalThis.trainingEffectStats());
      assert.deepEqual(stats.alpha,{setup:2,cleanup:0,active:2});
      await page.getByRole('button',{name:'Emit alpha'}).click();
      assert.deepEqual(await page.getByRole('listitem').allTextContents(),['alpha sample 1','alpha sample 1']);
    });
    t.diagnostic('Chrome '+browser.version()+': StrictMode setup 2/cleanup 1/active 1; active rooms, keyed note, owner history; omission control doubles delivery.');
  } finally {
    await browser.close();
  }
});

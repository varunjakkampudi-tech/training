import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {setTimeout as wait} from 'node:timers/promises';
import {chromium} from './mui-settings/node_modules/playwright-core/index.mjs';

test('native warehouse form and composition-safe HTTP enhancement',{timeout:45_000},async t=>{
  const child=spawn(process.execPath,[fileURLToPath(new URL('./typeahead-http.mjs',import.meta.url))],
    {stdio:['ignore','pipe','inherit'],windowsHide:true});
  const exits=once(child,'exit');
  const lines=createInterface({input:child.stdout});
  let browser;
  try {
    const [origin]=await once(lines,'line',{signal:AbortSignal.timeout(10_000)});
    assert.match(origin,/^http:\/\/127\.0\.0\.1:[0-9]+\/$/u);
    browser=await chromium.launch({chromiumSandbox:true,
      ...(process.env.TRAINING_CHROMIUM ? {executablePath:process.env.TRAINING_CHROMIUM} : {})});
    const scope=async options=>{
      const context=await browser.newContext(options);
      await context.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
      return context;
    };

    const baseline=await scope({javaScriptEnabled:false,viewport:{width:320,height:820}});
    const native=await baseline.newPage();
    await native.goto(origin+'workshop');
    const query=native.getByRole('searchbox',{name:'Warehouse prefix'});
    for (const [width,expected] of [[320,true],[900,false]]) {
      await native.setViewportSize({width,height:820});
      const coordinates=await native.locator('.fields > div').evaluateAll(nodes=>{
        const [a,b]=nodes.map(node=>node.getBoundingClientRect());
        return {stacked:b.y >= a.bottom,overflow:document.documentElement.scrollWidth>innerWidth};
      });
      assert.deepEqual(coordinates,{stacked:expected,overflow:false});
    }
    await native.keyboard.press('Tab');
    assert.equal(await query.evaluate(node=>node===document.activeElement),true);
    await query.press('Enter');
    assert.equal(native.url(),origin+'workshop');
    assert.equal(await query.evaluate(node=>node.validity.valueMissing),true);
    await query.fill('al');
    await native.keyboard.press('Tab');
    const region=native.getByRole('combobox',{name:'Region'});
    assert.equal(await region.evaluate(node=>node===document.activeElement),true);
    await region.selectOption('north');
    await native.keyboard.press('Tab');
    const submit=native.getByRole('button',{name:'Search warehouses'});
    assert.equal(await submit.evaluate(node=>node===document.activeElement),true);
    const [navigation]=await Promise.all([native.waitForResponse(r=>r.url().includes('workshop/results')),submit.press('Enter')]);
    assert.equal(navigation.request().method(),'GET');
    assert.equal(navigation.status(),200);
    assert.equal(new URL(navigation.url()).searchParams.get('q'),'al');
    await native.getByRole('heading',{name:'Warehouse results'}).waitFor();
    assert.deepEqual(await native.locator('li').allTextContents(),['Alpha']);
    for (const queryString of ['q=al&region=invalid','q=al&q=bo','q='+'a'.repeat(41)]) {
      const invalid=await native.goto(origin+'workshop/results?'+queryString);
      assert.equal(invalid.status(),400);
    }
    await baseline.close();

    const enhanced=await scope({viewport:{width:320,height:820}});
    const page=await enhanced.newPage();
    const seen=[];
    page.on('request',request=>{
      const url=new URL(request.url());
      if(url.pathname==='/api/search')seen.push(url.searchParams.get('q'));
    });
    await page.goto(origin);
    const box=page.getByRole('combobox',{name:'Warehouse name'});
    const slow=origin+'api/search?q=a';
    await Promise.all([page.waitForRequest(slow),box.fill('a')]);
    const aborted=page.waitForEvent('requestfailed',request=>request.url()===slow);
    await box.evaluate(node=>{
      node.dispatchEvent(new CompositionEvent('compositionstart'));
      node.value='par';
      node.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
      // Exercise event.isComposing false during a known composition, too.
      node.value='part';
      node.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:false}));
      node.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
    });
    assert.match((await aborted).failure()?.errorText ?? '',/ABORTED/iu);
    await wait(300); // Longer than the controller's 150ms debounce.
    assert.deepEqual(seen,['a']);
    assert.equal(await box.getAttribute('aria-expanded'),'false');

    // Simulate composition-end followed by final input.
    await Promise.all([page.waitForResponse(origin+'api/search?q=al'),box.evaluate(node=>{
      node.value='al';
      node.dispatchEvent(new CompositionEvent('compositionend',{data:'al'}));
      node.dispatchEvent(new InputEvent('input',{bubbles:true,data:'al'}));
    })]);
    await page.waitForFunction(()=>document.querySelectorAll('[role=option]').length===2);
    assert.deepEqual(await page.getByRole('option').allTextContents(),['Alpha','Alpine']);
    await wait(300);
    assert.deepEqual(seen,['a','al']);

    // Also simulate final input arriving just before composition-end.
    await Promise.all([page.waitForResponse(origin+'api/search?q=bo'),box.evaluate(node=>{
      node.dispatchEvent(new CompositionEvent('compositionstart'));
      node.value='b';
      node.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
      node.value='bo';
      node.dispatchEvent(new InputEvent('input',{bubbles:true}));
      node.dispatchEvent(new CompositionEvent('compositionend',{data:'bo'}));
    })]);
    await page.getByRole('option',{name:'Boreal'}).waitFor();
    await box.press('ArrowDown');
    await box.press('Enter');
    assert.equal(await box.inputValue(),'Boreal');
    assert.equal(await box.getAttribute('aria-expanded'),'false');
    assert.deepEqual(seen,['a','al','bo']);

    // Keep the original browser controls in the same pinned JS runner.
    await box.fill('al');
    await page.getByRole('option',{name:'Alpine'}).waitFor();
    await box.press('ArrowDown');
    await box.press('Escape');
    assert.equal(await box.getAttribute('aria-expanded'),'false');
    assert.equal(await box.getAttribute('aria-activedescendant'),null);
    await box.fill('offline');
    await page.getByText('Search is unavailable. Try another search.',{exact:true}).waitFor();
    await box.fill('zzz');
    await page.getByText('No matches.',{exact:true}).waitFor();
    await box.fill('al');
    await page.getByRole('option',{name:'Alpine'}).waitFor();
    await box.press('Tab');
    assert.equal(await page.getByRole('button',{name:'Next step'}).evaluate(node=>node===document.activeElement),true);
    assert.equal(await box.getAttribute('aria-expanded'),'false');
    t.diagnostic('Chrome '+browser.version()+': no-JS native GET and keyboard, responsive CSS and synthetic composition through real HTTP.');
  } finally {
    try { await browser?.close(); } finally {
      lines.close();
      if(child.exitCode===null && child.signalCode===null) child.kill();
      await exits;
    }
  }
});

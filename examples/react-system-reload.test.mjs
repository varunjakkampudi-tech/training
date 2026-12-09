import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from './mui-settings/node_modules/playwright-core/index.mjs';
import {startReceiptLab} from './react-system-reload-server.mjs';

const endpoint = '/api/receipted-note';
const key = 'training:pending-receipt:v1';
const status = (page,text) => page.getByRole('status').getByText(text,{exact:true}).waitFor();
const readPending = page => page.evaluate(key => sessionStorage.getItem(key),key);

test('React receipt survives two reloads without replay and expires closed',{timeout:45000},async () => {
  const lab = await startReceiptLab();
  let browser;
  try {
    browser = await chromium.launch({chromiumSandbox:true,
      ...(process.env.TRAINING_CHROMIUM ? {executablePath:process.env.TRAINING_CHROMIUM} : {})});
    const page = await browser.newPage({viewport:{width:320,height:780}});
    page.setDefaultTimeout(5000);
    await page.goto(lab.origin);
    await status(page,'Ready to edit.');
    await page.getByRole('textbox',{name:'Synthetic note'}).fill('Synthetic original note');
    await page.getByRole('button',{name:'Save training note'}).press('Enter');
    await status(page,'Save response missing. Check the receipt before another write.');
    const persisted = await readPending(page);
    assert.ok(persisted);
    assert.ok(!persisted.includes('Synthetic original note'));
    const {id,expires} = JSON.parse(persisted);
    assert.deepEqual(Object.keys(JSON.parse(persisted)).sort(),['expires','id']);
    assert.equal(typeof id,'string');
    assert.ok(expires > Date.now());

    const newer = await page.request.post(lab.origin + endpoint,{data:{
      id:'30000000-0000-4000-8000-000000000001',baseRevision:2,text:'Different editor note',
    }});
    assert.ok(newer.ok());
    let previousCalls = lab.requests.length;
    await page.reload();
    await status(page,'Unconfirmed save found. Check the receipt; no write was sent.');
    assert.equal(lab.requests.length,previousCalls,'pending mount should make no API request');
    assert.equal(await readPending(page),persisted);
    assert.equal(await page.getByRole('textbox',{name:'Synthetic note'}).inputValue(),'');
    assert.ok(await page.getByRole('button',{name:'Save training note'}).isDisabled());

    await page.route('**/api/receipted-note/receipt',route =>
      route.fulfill({status:404,json:{error:'receipt_not_found'}}),{times:1});
    await page.getByRole('button',{name:'Check saved receipt'}).press('Enter');
    await status(page,'Receipt unavailable. The save remains unconfirmed; no write was sent.');
    assert.equal(await readPending(page),persisted);
    await page.reload();
    await status(page,'Unconfirmed save found. Check the receipt; no write was sent.');
    await page.getByRole('button',{name:'Check saved receipt'}).press('Enter');
    await status(page,'Save confirmed. Showing the current server note.');
    assert.equal(await readPending(page),persisted,'retain the receipt until acknowledgement');
    await page.getByText('Current note: Different editor note (revision 3)',{exact:true}).waitFor();
    assert.ok(await page.getByRole('button',{name:'Save training note'}).isDisabled());
    await page.getByRole('button',{name:'Continue editing'}).press('Enter');
    await status(page,'Ready to edit.');
    assert.equal(await readPending(page),null);
    assert.deepEqual(lab.requests.slice(previousCalls),[{method:'GET',path:endpoint+'/receipt',id}]);

    previousCalls = lab.requests.length;
    await page.evaluate(({key,id}) => sessionStorage.setItem(key,JSON.stringify({id,expires:Date.now()-1})),{key,id});
    for (let i=0;i<2;i++) {
      await page.reload();
      await status(page,'Recovery window ended. Check server history before editing again.');
      assert.equal(await readPending(page),'hold');
      assert.ok(await page.getByRole('button',{name:'Check saved receipt'}).isDisabled());
      assert.ok(await page.getByRole('button',{name:'Save training note'}).isDisabled());
    }
    assert.equal(lab.requests.length,previousCalls);
  } finally {try {await browser?.close();} finally {await lab.close();}}
});

test('blocked storage prevents the first write',{timeout:45000},async () => {
  const lab = await startReceiptLab();
  let browser;
  try {
    browser = await chromium.launch({chromiumSandbox:true,
      ...(process.env.TRAINING_CHROMIUM ? {executablePath:process.env.TRAINING_CHROMIUM} : {})});
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    await page.addInitScript(key => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function(name,value) {
        if (name === key) throw new DOMException('Fixture blocked storage','QuotaExceededError');
        return setItem.call(this,name,value);
      };
    },key);
    await page.goto(lab.origin);
    await status(page,'Ready to edit.');
    await page.getByRole('textbox',{name:'Synthetic note'}).fill('Do not send');
    await page.getByRole('button',{name:'Save training note'}).press('Enter');
    await status(page,'Cannot persist the receipt safely. No write was sent.');
    assert.deepEqual(lab.requests,[{method:'GET',path:endpoint,id:null}]);
    assert.ok(await page.getByRole('button',{name:'Save training note'}).isDisabled());
  } finally {try {await browser?.close();} finally {await lab.close();}}
});

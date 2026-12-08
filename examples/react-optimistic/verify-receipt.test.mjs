import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {chromium} from '../mui-settings/node_modules/playwright-core/index.mjs';

test('reconcile lost commit reply, survive failed lookup, preserve newer server version',
  {timeout:30000}, async (t) => {
    const fixture = fileURLToPath(new URL('./serve.mjs', import.meta.url));
    const server = spawn(process.execPath,[fixture],{stdio:['ignore','pipe','inherit']});
    const exited = once(server,'exit');
    t.after(async () => {server.kill(); await exited;});
    const output = createInterface({input:server.stdout});
    const [origin] = await Promise.race([
      once(output,'line',{signal:AbortSignal.timeout(8000)}),
      exited.then(([code]) => assert.fail('Fixture exited: ' + code)),
    ]);
    assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+\/$/);
    const browser = await chromium.launch({
      ...(process.env.TRAINING_CHROMIUM ? {executablePath:process.env.TRAINING_CHROMIUM} : {}),
      chromiumSandbox:true,
    });
    try {
      const context = await browser.newContext({viewport:{width:320,height:780}});
      const original = await context.newPage();
      original.setDefaultTimeout(5000);
      const writes = [];
      const lookups = [];
      original.on('request', request => {
        if (request.method() === 'POST') writes.push(request.postDataJSON());
        if (request.url().includes('/receipt?')) lookups.push(new URL(request.url()).searchParams.get('id'));
      });
      const waitStatus = (page, text) => page.getByRole('status').getByText(text,{exact:true}).waitFor();
      const note = page => page.getByRole('textbox',{name:'Draft note'});
      const save = page => page.getByRole('button',{name:'Save note'});
      const check = original.getByRole('button',{name:'Check saved receipt'});
      const endpoint = origin + 'api/receipted-note';
      await original.goto(origin + 'receipt');
      await waitStatus(original,'Ready to edit.');
      await note(original).fill('First editor saved this.');
      const lost = original.waitForEvent('requestfailed', request => request.url() === endpoint);
      await save(original).press('Enter');
      await lost;
      await waitStatus(original,'Save not confirmed. Your text is retained; no write was retried.');
      assert.equal(await save(original).isDisabled(),true);
      assert.equal(await note(original).inputValue(),'First editor saved this.');
      assert.equal(writes.length,1);
      assert.deepEqual(await (await context.request.get(endpoint)).json(),
        {text:'First editor saved this.',revision:2});

      await original.route('**/api/receipted-note/receipt?*',route => route.abort(),{times:1});
      const lookupFailed = original.waitForEvent('requestfailed', request => request.url().includes('/receipt?'));
      await check.press('Enter');
      await lookupFailed;
      await waitStatus(original,'Save not confirmed. Your text is retained; no write was retried.');
      assert.equal(await note(original).inputValue(),'First editor saved this.');
      assert.equal(writes.length,1);

      await original.route('**/api/receipted-note/receipt?*',route => route.fulfill({
        status:404,contentType:'application/json',body:'{"error":"receipt_not_found"}',
      }),{times:1});
      await check.press('Enter');
      await waitStatus(original,'No receipt found. The save is still uncertain; your draft has not been overwritten.');
      assert.equal(await note(original).inputValue(),'First editor saved this.');
      assert.equal(writes.length,1);

      const next = await context.newPage();
      next.setDefaultTimeout(5000);
      await next.goto(origin + 'receipt');
      await waitStatus(next,'Ready to edit.');
      await next.getByRole('checkbox',{name:'Simulate a lost reply on save'}).uncheck();
      await note(next).fill('Second editor saved later.');
      await save(next).press('Enter');
      await waitStatus(next,'Confirmed saved revision 3.');

      await check.press('Enter');
      await waitStatus(original,'Your save was applied at revision 2; showing current revision 3.');
      assert.equal(await note(original).inputValue(),'Second editor saved later.');
      await original.getByText('Show my confirmed revision 2',{exact:true}).press('Enter');
      assert.ok(await original.getByText('First editor saved this.',{exact:true}).isVisible());
      assert.deepEqual(lookups,[writes[0].id,writes[0].id,writes[0].id]);
      assert.equal(writes.length,1);
      assert.ok(await original.evaluate(() => document.documentElement.scrollWidth <= 320));

      const replay = await context.request.post(endpoint,{data:writes[0]});
      assert.equal(replay.status(),200);
      assert.deepEqual(await replay.json(),{
        receipt:{id:writes[0].id,text:'First editor saved this.',revision:2},
        current:{text:'Second editor saved later.',revision:3},
      });
      const conflict = await context.request.post(endpoint,{data:{...writes[0],text:'Not the original intent.'}});
      assert.equal(conflict.status(),409);
      assert.deepEqual(await (await context.request.get(endpoint)).json(),
        {text:'Second editor saved later.',revision:3});
      t.diagnostic('Chrome ' + browser.version() + ': real lost reply, retained text, receipt lookup only, later revision preserved');
    } finally {
      await browser.close();
    }
  });

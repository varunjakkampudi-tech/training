import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {chromium} from './mui-settings/node_modules/playwright-core/index.mjs';

const html = await readFile(new URL('./focus-window.html',import.meta.url),'utf8');

test('virtual window keeps one stable keyboard target through disjoint scrolling',{timeout:45000},async t => {
  const browser = await chromium.launch({chromiumSandbox:true,
    ...(process.env.TRAINING_CHROMIUM ? {executablePath:process.env.TRAINING_CHROMIUM} : {})});
  const context = await browser.newContext({viewport:{width:320,height:780}});
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await context.route(/^https?:/u,route => route.abort());

  const inspect = () => page.locator('#box').evaluate(el => {
    const id = el.getAttribute('aria-activedescendant');
    const active = document.getElementById(id);
    const row = active?.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const rows = [...el.querySelectorAll('[role=option]')];
    return {id,focus:el === document.activeElement,present:el.contains(active),
      selectedCount:rows.filter(node => node.getAttribute('aria-selected') === 'true').length,
      position:active?.getAttribute('aria-posinset'),total:active?.getAttribute('aria-setsize'),
      visible:!!row && row.top >= box.top && row.bottom <= box.bottom,
      sorted:rows.every((node,i) => i === 0 || node.offsetTop > rows[i-1].offsetTop),
      count:rows.length};
  });
  const check = async (ticket,visible=true) => {
    const state = await inspect();
    assert.equal(state.id,'ticket-' + ticket);
    assert.equal(state.focus,true);
    assert.equal(state.present,true,'ARIA target must remain mounted');
    assert.equal(state.selectedCount,1);
    assert.equal(state.position,String(ticket));
    assert.equal(state.total,'25003');
    assert.equal(state.visible,visible);
    assert.equal(state.sorted,true);
    assert.ok(state.count >= 5 && state.count <= 11,'DOM budget; got ' + state.count);
  };
  async function away() {
    const viewport = await page.locator('#box').boundingBox();
    assert.ok(viewport);
    await page.mouse.move(viewport.x + viewport.width / 2,viewport.y + viewport.height / 2);
    await page.mouse.wheel(0,500_005);
    await page.waitForFunction(() => {
      const firstAway = document.querySelector('#ticket-13889');
      return firstAway && document.getElementById('ticket-1') === null;
    });
  }

  try {
    const errors = [];
    page.on('pageerror',error => errors.push(error.message));
    await page.setContent(html);
    await page.keyboard.press('Tab'); // Back link
    await page.keyboard.press('Tab'); // Actual listbox tab stop
    await check(1);
    await page.keyboard.press('ArrowDown');
    const original = await page.locator('#ticket-2').elementHandle();
    await check(2);
    await away();
    await check(2,false);
    assert.equal(await original.evaluate(node => node.isConnected && node === document.getElementById(node.id)),true);
    await page.keyboard.press('ArrowDown');
    await check(3);
    await page.keyboard.press('End');
    await check(25003);
    await page.keyboard.press('ArrowDown');
    await check(25003);
    await page.keyboard.press('Home');
    await check(1);
    await page.keyboard.press('ArrowUp');
    await check(1);
    await page.keyboard.type('25001');
    await check(25001);
    await page.getByRole('option',{name:'Ticket 25002',exact:true}).click();
    await check(25002);
    assert.deepEqual(errors,[]);
    await page.keyboard.press('Tab');
    assert.equal(await page.getByRole('button',{name:'Next control'}).evaluate(node =>
      node === document.activeElement),true);

    // Drop pinning in the disposable negative-control page, not the learner fixture.
    const unpinned = html.replace('new Set([active])','new Set()');
    assert.notEqual(unpinned,html);
    await page.setContent(unpinned);
    await page.locator('#box').focus();
    await page.keyboard.press('ArrowDown');
    await away();
    assert.equal((await inspect()).present,false,'negative control must expose dangling ARIA target');
    t.diagnostic('Chrome ' + browser.version() + ': 25,003 logical options, <=11 mounted; target remains pinned on disjoint scroll.');
  } finally {
    await context.close();
    await browser.close();
  }
});

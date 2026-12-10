import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { lstat, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const paths = {
  '/examples/reservation-filter.html': 'text/html',
};
const fixture = await readFile(new URL('./reservation-filter.html', import.meta.url));
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  if (!Object.hasOwn(paths, path)) { res.writeHead(404).end(); return; }
  res.writeHead(200, {'Content-Type': paths[path] + '; charset=utf-8'});
  res.end(fixture);
});
let base, profile, identity, child, exited, socket, spawnError;
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = await realpath(tmpdir());
  profile = await mkdtemp(join(base, 'training-form-chrome-'));
  identity = await lstat(profile, {bigint:true});
  const chrome = process.env.TRAINING_CHROME || (process.platform === 'win32'
    ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'chromium');
  child = spawn(chrome, ['--headless=new', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0', '--window-size=900,700', '--user-data-dir=' + profile,
    'about:blank'], { windowsHide: true, stdio: 'ignore' });
  exited = new Promise((resolve) => {
    child.once('exit', () => resolve(true));
    child.once('error', error => { spawnError = error; resolve(true); });
  });
  const portFile = join(profile, 'DevToolsActivePort');
  let debug;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (spawnError) throw spawnError;
    try { debug = (await readFile(portFile, 'utf8')).split(/\s+/)[0]; break; } catch {}
    await sleep(100);
  }
  assert.ok(debug, 'temporary Chrome debug endpoint absent');
  const origin = 'http://127.0.0.1:' + debug;
  const version = await (await fetch(origin + '/json/version', {signal:AbortSignal.timeout(5000)})).json();
  const targets = await (await fetch(origin + '/json/list', {signal:AbortSignal.timeout(5000)})).json();
  socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await once(socket, 'open');
  let index = 0;
  const pending = new Map();
  const exceptions = [];
  socket.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text);
    const completion = pending.get(m.id);
    if (completion) {
      pending.delete(m.id);
      if (m.error) completion.reject(new Error(m.error.message));
      else completion.resolve(m.result);
    }
  });
  function send(method, params = {}) {
    const id = ++index;
    return new Promise((resolve, reject) => {
      pending.set(id, {resolve, reject});
      socket.send(JSON.stringify({id, method, params}));
      setTimeout(() => {
        if (pending.delete(id)) reject(new Error('CDP timeout: ' + method));
      }, 5000).unref();
    });
  }
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', {expression, returnByValue: true});
    assert.ok(!r.exceptionDetails, JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width:320, height:640, deviceScaleFactor:1, mobile:false,
  });
  const page = 'http://127.0.0.1:' + server.address().port + '/examples/reservation-filter.html';
  async function waitFor(expression) {
    for (let attempt = 0; attempt < 40; attempt++) {
      if (await evaluate(expression)) return;
      await sleep(100);
    }
    assert.fail('Page did not reach state: ' + expression);
  }
  async function key(key, code, numeric) {
    const event = {key, code, windowsVirtualKeyCode:numeric, nativeVirtualKeyCode:numeric};
    await send('Input.dispatchKeyEvent', key === 'Enter'
      ? {type:'keyDown', text:'\r', unmodifiedText:'\r', ...event}
      : {type:'rawKeyDown', ...event});
    await send('Input.dispatchKeyEvent', {type:'keyUp', ...event});
  }
  const tab = () => key('Tab', 'Tab', 9);
  const enter = () => key('Enter', 'Enter', 13);
  const focus = () => evaluate('document.activeElement.id');
  const fits = () => evaluate('window.innerWidth === 320 && document.documentElement.scrollWidth <= 320');
  await send('Page.navigate', {url:page});
  await waitFor("document.querySelector('form')?.noValidate === true");
  assert.ok(await fits(), 'initial form overflows 320 CSS px');

  const semanticControls = await evaluate(`(() => {
    const date = document.querySelector('#date');
    const party = document.querySelector('#party');
    const apply = document.querySelector('#apply');
    const back = document.querySelector('#back');
    return {
      date: [date.type, date.labels[0]?.textContent, date.required],
      party: [party.type, party.labels[0]?.textContent, party.required],
      apply: [apply.tagName, apply.type, Boolean(apply.form)],
      back: [back.tagName, back.hasAttribute('href')]
    };
  })()`);
  assert.deepEqual(semanticControls, {
    date:['date', 'Requested date', true],
    party:['number', 'Number of guests', true],
    apply:['BUTTON', 'submit', true],
    back:['A', true]
  });
  const initialTree = (await send('Accessibility.getFullAXTree')).nodes;
  const exposed = (role, name) => initialTree.some(node =>
    !node.ignored && node.role?.value === role && node.name?.value === name);
  assert.ok(exposed('link', 'Back to the course'), 'native link name missing');
  assert.ok(exposed('spinbutton', 'Number of guests'), 'guest label missing from accessibility tree');
  assert.ok(exposed('button', 'Apply filters'), 'native submit button name missing');

  await tab();
  assert.equal(await focus(),'back');
  await tab();
  assert.equal(await focus(),'date');
  // Native date controls may expose several editable segments; tab through them.
  const reached = [];
  for (let steps = 0; steps < 12 && await focus() !== 'apply'; steps++) {
    await tab();
    reached.push(await focus());
  }
  assert.ok(reached.includes('party'), 'party field not in keyboard sequence');
  assert.equal(await focus(),'apply');
  await enter();
  assert.equal(await focus(),'summary-heading');
  assert.equal(await evaluate("document.querySelector('#error-alert').textContent"), 'Two filters need attention.');
  assert.ok(await fits(), 'error state overflows 320 CSS px');
  const {nodes} = await send('Accessibility.getFullAXTree');
  const alertNode = nodes.find(node => node.role?.value === 'alert');
  assert.ok(alertNode && !alertNode.ignored);
  assert.equal(alertNode.properties.find(prop => prop.name === 'live')?.value.value, 'assertive');
  assert.ok(nodes.some(node => node.role?.value === 'StaticText' && node.name?.value === 'Two filters need attention.'));
  const guestNode = nodes.find(node => node.role?.value === 'spinbutton' && node.name?.value === 'Number of guests');
  assert.equal(guestNode?.description?.value, 'Enter a whole number from 1 to 8.');
  assert.equal(guestNode.properties.find(prop => prop.name === 'invalid')?.value.value, 'true');
  await tab();
  assert.equal(await evaluate('document.activeElement.hash'), '#date');
  await enter();
  assert.equal(await focus(),'date');
  // Date segment entry is browser/locale specific; seed synthetic valid data using DOM here.
  await evaluate(`(() => {
    const date = document.querySelector('#date');
    date.value = '2030-04-09';
    date.dispatchEvent(new Event('input', {bubbles:true}));
    const party = document.querySelector('#party');
    party.focus();
  })()`);
  await send('Input.insertText', {text:'0'});
  assert.equal(await evaluate("document.querySelector('#party').validity.rangeUnderflow"), true);
  assert.equal(await evaluate("document.querySelector('#party').getAttribute('aria-invalid')"), 'true');
  await key('Backspace', 'Backspace', 8);
  await send('Input.insertText', {text:'4'});
  assert.equal(await evaluate("document.querySelector('#party').value"),'4');
  assert.equal(await evaluate("document.querySelector('#summary').hidden && !document.querySelector('#party').hasAttribute('aria-invalid') && !document.querySelector('#error-alert').textContent"),true);
  assert.ok(await fits(), 'corrected state overflows 320 CSS px');
  await tab();
  assert.equal(await focus(),'apply');
  await enter();
  await waitFor("location.search === '?date=2030-04-09&party=4'");
  await send('Emulation.setScriptExecutionDisabled', {value:true});
  await send('Page.navigate', {url:page});
  await waitFor("location.search === '' && document.readyState === 'complete'");
  assert.equal(await evaluate("document.querySelector('form').noValidate"), false);
  await tab();
  assert.equal(await focus(), 'back');
  for (let steps = 0; steps < 12 && await focus() !== 'apply'; steps++) await tab();
  assert.equal(await focus(), 'apply');
  await enter();
  assert.equal(await focus(), 'date');
  assert.equal(await evaluate("location.search === '' && document.querySelector('#summary').hidden"), true);
  assert.deepEqual(exceptions, []);
  console.log(version.Browser + ': keyboard, GET, native no-JS validation, alert/invalid AX and 320 CSS px reflow passed.');
  console.log('AX semantics only: no screen reader speech, physical zoom or WCAG conformance claimed.');
} finally {
  try {
    if (socket?.readyState === WebSocket.OPEN || socket?.readyState === WebSocket.CONNECTING) socket.close();
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      // Only the exact Chrome process spawned above, never the user's browser.
      child.kill();
      assert.equal(await Promise.race([exited, sleep(4000, false, {ref:false})]), true,
        'Chrome did not exit; refusing to remove its active profile');
    }
  } finally {
    server.closeAllConnections();
    if (server.listening) {
      await new Promise((ok, fail) => server.close(error => error ? fail(error) : ok()));
    }
  }
  if (profile) {
    const path = resolve(profile);
    assert.equal(dirname(path), base);
    assert.ok(basename(path).startsWith('training-form-chrome-'));
    const current = await lstat(path, {bigint:true});
    assert.ok(current.isDirectory() && !current.isSymbolicLink(), 'Profile changed or is a link');
    assert.equal(await realpath(path), path, 'Profile resolved to a different path');
    if (identity) {
      assert.equal(current.ino, identity.ino, 'Profile directory was replaced');
      assert.equal(current.dev, identity.dev, 'Profile device changed');
    }
    await rm(path, {recursive:true, maxRetries:7, retryDelay:200});
  }
}

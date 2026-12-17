import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

function counterReducer(state, action) {
  if (action.type === 'increment') return {count: state.count + 1};
  if (action.type === 'set') return {count: action.value};
  return state;
}

test('queued functional updates compose; snapshot reads stay fixed until a render', () => {
  const snapshot = {count: 0};
  const queue = [
    previous => counterReducer(previous, {type: 'increment'}),
    previous => counterReducer(previous, {type: 'increment'}),
    previous => counterReducer(previous, {type: 'increment'}),
  ];
  const nextRender = queue.reduce((state, update) => update(state), snapshot);
  assert.equal(snapshot.count, 0);
  assert.equal(nextRender.count, 3);
  assert.notEqual(nextRender, snapshot);
});

test('an ignored action preserves state identity and a real update creates a new object', () => {
  const state = {count: 4};
  assert.equal(counterReducer(state, {type: 'unknown'}), state);
  assert.deepEqual(counterReducer(state, {type: 'set', value: 8}), {count: 8});
  assert.notEqual(counterReducer(state, {type: 'set', value: 8}), state);
});

test('React workshop source keeps semantic form, boundary, effect and profiling contracts', async () => {
  const source = await readFile(fileURLToPath(new URL('./batch1-lab.jsx', import.meta.url)), 'utf8');
  assert.match(source, /aria-invalid=\{Boolean\(error\)\}/u);
  assert.match(source, /aria-describedby=\{error \? errorId : undefined\}/u);
  assert.match(source, /<label htmlFor=\{emailId\}>Email address<\/label>/u);
  assert.match(source, /role="alert"/u);
  assert.match(source, /role="status" aria-live="polite"/u);
  assert.match(source, /<Suspense fallback=/u);
  assert.match(source, /React\.Component/u);
  assert.match(source, /useEffect\(\(\) => \{/u);
  assert.match(source, /<Profiler id="SearchResults" onRender=\{onRender\}>/u);
  assert.match(source, /pendingCommits\.current/u);
  assert.match(source, /<React\.StrictMode><App \/><\/React\.StrictMode>/u);
  assert.match(source, /Retry with healthy data/u);
  assert.match(source, /useActionState\(async/u);
  assert.match(source, /useFormStatus\(\)/u);
  assert.match(source, /submitLocked\.current/u);
  assert.match(source, /Synthetic invitation service failure/u);
  assert.match(source, /Return to invitation form/u);
  const server = await readFile(fileURLToPath(new URL('./serve.mjs', import.meta.url)), 'utf8');
  assert.match(server, /development \? 'development' : 'production'/u);
  assert.match(server, /bundle\('\.\/batch1-lab\.jsx', \{ development: true \}\)/u);
});

test('the batch 1 CSS is scoped to its route and supports reflow and reduced motion', async () => {
  const server = await readFile(fileURLToPath(new URL('./serve.mjs', import.meta.url)), 'utf8');
  const css = await readFile(fileURLToPath(new URL('./batch1-lab.css', import.meta.url)), 'utf8');
  const genericPage = server.split('function page', 2)[1].split('const [board', 1)[0];
  assert.doesNotMatch(genericPage, /batch1\.css/u);
  assert.match(server, /React state, Suspense, form Actions and profiling workshop[\s\S]+batch1\.css/u);
  assert.match(css, /@media\(max-width:34rem\)/u);
  assert.match(css, /prefers-reduced-motion/u);
  assert.match(css, /:focus-visible/u);
});

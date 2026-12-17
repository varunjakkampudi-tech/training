import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = readFileSync(path.join(root, 'dsa-testing.html'), 'utf8');
const ids = new Set([...page.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));

test('DSA source audit, language lab and retained course anchors are present', () => {
  for (const id of [
    'source-audit', 'javascript-runtime-contracts', 'entry-data-structures',
    'trees-heaps-traversals', 'weighted-interval-dp', 'pattern-roadmap',
  ]) assert.ok(ids.has(id), `missing #${id}`);
  for (const topic of [
    'Complexity', 'Recursion', 'Trees and traversals', 'BST balancing',
    'Heaps and priority queues', 'Graphs and traversal', 'Dynamic programming',
    'Tries and exact pattern matching', 'Advanced algorithms', 'W3Schools DSA',
  ]) assert.ok(page.includes(topic), `missing audit row: ${topic}`);
  for (const url of [
    'https://www.udemy.com/course/js-algorithms-and-data-structures-masterclass/',
    'https://www.coursera.org/learn/data-structures/',
    'https://www.coursera.org/learn/algorithms-graphs-data-structures',
    'https://www.coursera.org/learn/algorithms-on-strings',
    'https://www.w3schools.com/dsa/dsa_syllabus.php',
    'https://tc39.es/ecma262/2026/',
    'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Map',
    'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Set',
  ]) assert.ok(page.includes(url), `missing source URL ${url}`);
  assert.match(page, /safe-integer range is inclusive/);
  assert.match(page, /2<sup>53<\/sup> === 2<sup>53<\/sup> \+ 1/);
  assert.match(page, /Number\.isSafeInteger/);
});

test('all DSA-page fragment links resolve to an id on the same page', () => {
  for (const [, href] of page.matchAll(/\bhref="([^"]+)"/g)) {
    if (href.startsWith('#')) assert.ok(ids.has(decodeURIComponent(href.slice(1))), `broken fragment ${href}`);
  }
});

test('all DSA-page relative file links resolve inside the local course tree', () => {
  for (const [, href] of page.matchAll(/\bhref="([^"]+)"/g)) {
    if (/^(?:[a-z]+:|\/\/|#)/i.test(href)) continue;
    const url = new URL(href, 'https://training.invalid/dsa-testing.html');
    if (url.origin !== 'https://training.invalid') continue;
    let relative = decodeURIComponent(url.pathname).replace(/^\//, '');
    if (!relative || relative.endsWith('/')) relative += 'index.html';
    const target = path.resolve(root, relative);
    assert.ok(target.startsWith(`${root}${path.sep}`), `link escapes course tree: ${href}`);
    assert.ok(statSync(target).isFile(), `missing local link target: ${href}`);
  }
});

test('the comparison table uses the existing responsive page theme and reflow rules', () => {
  assert.match(page, /href="\.\/lesson-reflow\.css"/);
  assert.match(page, /class="lesson-table-scroll"[^>]*tabindex="0"/);
  const reflow = readFileSync(path.join(root, 'lesson-reflow.css'), 'utf8');
  assert.match(reflow, /\.lesson-table-scroll[\s\S]*?overflow-x:\s*auto/);
  assert.match(reflow, /@media\s*\(max-width:\s*900px\)/);
});

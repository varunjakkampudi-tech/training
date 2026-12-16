import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import test from 'node:test';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const html = await readFile(path.join(root, 'index.html'), 'utf8');
const css = await readFile(path.join(root, 'lab.css'), 'utf8');

test('theme controls are native keyboard-operable buttons with a pressed state', () => {
  assert.match(html, /<button[^>]+data-theme-choice="light"[^>]+aria-pressed="true"/);
  assert.match(html, /<button[^>]+data-theme-choice="dark"[^>]+aria-pressed="false"/);
  assert.match(html, /<button[^>]+id="focus-preview"/);
});

test('focus-visible styling is theme-token driven and not removed', () => {
  assert.match(css, /:where\(button, a, summary\):focus-visible/);
  assert.match(css, /outline:\s*var\(--ds-focus-width[^;]+solid\s+var\(--ds-focus-ring/);
  assert.doesNotMatch(css, /outline:\s*none/);
});

test('layout has narrow and wide viewport rules without a fixed page width', () => {
  assert.match(css, /grid-template-columns:\s*minmax\(0, 1\.15fr\)/);
  assert.match(css, /@media \(max-width: 760px\)/);
  assert.match(css, /@media \(max-width: 420px\)/);
  assert.doesNotMatch(css, /body\s*\{[^}]*min-width:\s*[5-9]\d\dpx/s);
});

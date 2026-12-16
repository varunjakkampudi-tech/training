import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import test from 'node:test';
import { auditThemes, resolveTokens, TokenValidationError } from '../lib/tokens.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const fixture = JSON.parse(await readFile(path.join(root, 'tokens.json'), 'utf8'));

test('primitive aliases resolve through typed, separate light and dark contexts', () => {
  const { tokens, resolved } = resolveTokens(fixture);
  assert.equal(tokens.get('theme.light.color.action.primary.background').type, 'color');
  assert.equal(tokens.get('theme.dark.color.action.primary.background').type, 'color');
  assert.equal(resolved.get('theme.light.color.action.primary.background').hex, '#155eed');
  assert.equal(resolved.get('theme.dark.color.action.primary.background').hex, '#93c5fd');
  assert.notEqual(resolved.get('theme.light.color.surface.canvas').hex, resolved.get('theme.dark.color.surface.canvas').hex);
});

test('missing semantic references report the missing path', () => {
  const broken = structuredClone(fixture);
  broken.theme.light.color.text.primary.$value = '{primitive.color.neutral.not-here}';
  assert.throws(
    () => resolveTokens(broken),
    error => error instanceof TokenValidationError && /Missing reference primitive\.color\.neutral\.not-here/.test(error.message)
  );
});

test('alias cycles report the entire path chain', () => {
  const broken = structuredClone(fixture);
  broken.theme.light.color.text.primary.$value = '{theme.light.color.text.secondary}';
  broken.theme.light.color.text.secondary.$value = '{theme.light.color.text.primary}';
  assert.throws(
    () => resolveTokens(broken),
    error => error instanceof TokenValidationError && /theme\.light\.color\.text\.primary -> theme\.light\.color\.text\.secondary -> theme\.light\.color\.text\.primary/.test(error.message)
  );
});

test('theme type mismatch is rejected', () => {
  const broken = structuredClone(fixture);
  broken.theme.light.focus.ring.$value = '{primitive.dimension.focus-outline}';
  assert.throws(() => resolveTokens(broken), /Type mismatch/);
});

test('both themes meet this lab’s text and keyboard-focus contrast gates', () => {
  const { report } = auditThemes(fixture);
  assert.equal(report.light.pass, true, JSON.stringify(report.light));
  assert.equal(report.dark.pass, true, JSON.stringify(report.dark));
  assert.equal(report.light.focusWidth, '3px');
  assert.equal(report.dark.focusWidth, '3px');
  assert.ok(report.light.checks.every(check => check.pass));
  assert.ok(report.dark.checks.every(check => check.pass));
});

test('sRGB color components agree with their optional hex representation', () => {
  const { tokens, resolved } = resolveTokens(fixture);
  for (const [path, token] of tokens) {
    const value = resolved.get(path);
    if (token.type !== 'color' || !value || !value.hex || !value.components) continue;
    const expected = [0, 2, 4].map(index => parseInt(value.hex.slice(1 + index, 3 + index), 16) / 255);
    assert.ok(expected.every((component, index) => Math.abs(component - value.components[index]) <= 0.001), path);
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { compareTokenContracts, decideCanary, validateVersionBump } from '../lib/release.mjs';

const baseline = { 'color.text.primary': 'color', 'focus.ring': 'color' };

test('an additive token is allowed in a minor version', () => {
  const change = compareTokenContracts(baseline, { ...baseline, 'color.text.muted': 'color' });
  assert.deepEqual(change.added, ['color.text.muted']);
  assert.equal(change.breaking, false);
  assert.equal(validateVersionBump(change, '1.2.0', '1.3.0').breaking, false);
  assert.throws(() => validateVersionBump(change, '1.2.0', '1.2.1'), /higher minor version/);
});

test('removing or retyping a public token requires a new major version', () => {
  const removal = compareTokenContracts(baseline, { 'color.text.primary': 'color' });
  assert.equal(removal.breaking, true);
  assert.throws(() => validateVersionBump(removal, '1.2.0', '1.3.0'), /new major version/);
  assert.equal(validateVersionBump(removal, '1.2.0', '2.0.0').breaking, true);
  const retyped = compareTokenContracts(baseline, { ...baseline, 'focus.ring': 'dimension' });
  assert.deepEqual(retyped.typeChanged, ['focus.ring']);
});

test('all theme canaries passing makes a candidate eligible for promotion', () => {
  const decision = decideCanary({
    stableVersion: '1.2.0',
    candidateVersion: '1.3.0',
    themes: {
      light: { tokenResolution: true, textContrast: true, focusContrast: true, keyboardFocus: true },
      dark: { tokenResolution: true, textContrast: true, focusContrast: true, keyboardFocus: true }
    }
  });
  assert.equal(decision.outcome, 'promote');
  assert.equal(decision.activeVersion, '1.3.0');
});

test('a failed dark-theme gate retains the stable version and blocks promotion', () => {
  const decision = decideCanary({
    stableVersion: '1.2.0',
    candidateVersion: '1.3.0',
    themes: {
      light: { tokenResolution: true, textContrast: true, focusContrast: true, keyboardFocus: true },
      dark: { tokenResolution: true, textContrast: true, focusContrast: false, keyboardFocus: true }
    }
  });
  assert.equal(decision.outcome, 'rollback');
  assert.equal(decision.activeVersion, '1.2.0');
  assert.deepEqual(decision.failed, ['dark.focusContrast']);
  assert.equal(decision.verified, 'stable version retained; candidate not promoted');
});

test('an omitted theme cannot pass the canary gate', () => {
  const decision = decideCanary({
    stableVersion: '1.2.0',
    candidateVersion: '1.3.0',
    themes: { light: { tokenResolution: true, textContrast: true, focusContrast: true, keyboardFocus: true } }
  });
  assert.equal(decision.outcome, 'rollback');
  assert.equal(decision.activeVersion, '1.2.0');
  assert.deepEqual(decision.failed, ['dark.theme-not-tested']);
});

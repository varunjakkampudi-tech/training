import assert from 'node:assert/strict';
import {test} from 'node:test';
import {decideRelease} from './release-gate.mjs';

const stable = {candidate: 'sha256:new', previous: 'sha256:known-good', migrationCompatible: true};

test('passes only with complete successful probe evidence', () => {
  assert.deepEqual(decideRelease({...stable, results:[true,true]}), {decision:'promote', image:'sha256:new'});
});
test('failed readiness rolls back to the prior image, not a mutable tag', () => {
  assert.deepEqual(decideRelease({...stable, results:[true,false]}), {decision:'rollback', image:'sha256:known-good'});
});
test('must not roll backward through an incompatible schema', () => {
  assert.deepEqual(decideRelease({...stable, results:[false], migrationCompatible:false}),
    {decision:'stop-and-recover', image:null});
});
test('missing, ambiguous, or malformed evidence does not give permission to ship', () => {
  for (const invalid of [{results:[]},{results:['pass']},
    {results:[true],migrationCompatible:undefined},{results:[true],previous:stable.candidate}]) {
    assert.throws(() => decideRelease({...stable,...invalid}), TypeError);
  }
});

import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign, verify as verifySignature } from 'node:crypto';
import { test } from 'node:test';
import { signSyntheticArtifact, verifySyntheticArtifact } from './release-provenance-lab.mjs';

const key = generateKeyPairSync('ed25519');
const other = generateKeyPairSync('ed25519');
const artifact = Buffer.from('Synthetic release asset, version one\n');
const policy = {builder: 'training/fixture-ci', commit: 'a'.repeat(40), publicKey: key.publicKey};
const signed = signSyntheticArtifact(artifact, {...policy, privateKey: key.privateKey});

test('trusted signature, exact bytes, expected builder and exact commit agree', () => {
  const result = verifySyntheticArtifact(artifact, signed, policy);
  assert.deepEqual(result, {ok: true, digest: createHash('sha256').update(artifact).digest('hex')});
});

test('emits the DSSE byte-length framing for non-ASCII signed payloads', () => {
  const settings = {...policy, builder: 'training/例'};
  const statement = signSyntheticArtifact(artifact, {...settings, privateKey:key.privateKey});
  const payload = Buffer.from(statement.payload, 'base64');
  const kind = 'application/vnd.training.release-evidence.v1+json';
  assert.equal(statement.payloadType, kind);
  const header = 'DSSEv1 ' + kind.length + ' ' + kind + ' ' + payload.byteLength + ' ';
  const independentlyFramed = Buffer.concat([Buffer.from(header), payload]);
  assert.ok(verifySignature(null, independentlyFramed, key.publicKey,
    Buffer.from(statement.signatures[0].sig, 'base64')));
  assert.equal(verifySyntheticArtifact(artifact, statement, settings).ok, true);
});

test('same statement from an unrelated key is not trusted', () => {
  const unrelated = signSyntheticArtifact(artifact, {...policy, privateKey: other.privateKey});
  assert.deepEqual(verifySyntheticArtifact(artifact, unrelated, policy),
    {ok: false, reason: 'untrusted signature'});
});

test('signature covers raw statement bytes and statement type', () => {
  const changedPayload = Buffer.from(signed.payload, 'base64');
  // Whitespace would preserve JSON meaning, but changes the signed byte sequence.
  const changed = {...signed, payload: Buffer.concat([changedPayload, Buffer.from('\n')]).toString('base64')};
  assert.equal(verifySyntheticArtifact(artifact, changed, policy).reason, 'untrusted signature');
  assert.equal(verifySyntheticArtifact(artifact, {...signed, payloadType:'text/plain'}, policy).reason, 'invalid envelope');
});

test('valid signatures cannot substitute a different artifact or expected identity', () => {
  for (const [file, settings] of [
    [Buffer.from('another synthetic release'), policy],
    [artifact, {...policy, builder:'training/another-builder'}],
    [artifact, {...policy, commit:'b'.repeat(40)}],
  ]) assert.deepEqual(verifySyntheticArtifact(file, signed, settings),
    {ok: false, reason: 'release evidence does not match policy'});
});

test('the trusted signer still cannot issue this teaching format with duplicate fields', () => {
  const current = Buffer.from(signed.payload, 'base64').toString('utf8');
  const repeated = Buffer.from(current.replace('{', '{"builder":"training/fixture-ci",'));
  const kind = signed.payloadType;
  const header = 'DSSEv1 ' + kind.length + ' ' + kind + ' ' + repeated.byteLength + ' ';
  const sig = sign(null, Buffer.concat([Buffer.from(header), repeated]), key.privateKey).toString('base64');
  const ambiguous = {...signed, payload: repeated.toString('base64'), signatures: [{sig}]};
  assert.equal(verifySyntheticArtifact(artifact, ambiguous, policy).reason, 'noncanonical signed statement');
});

test('malformed and oversized evidence are rejected before signature verification', () => {
  for (const payload of [signed.payload + '\n', Buffer.alloc(2049).toString('base64')]) {
    assert.equal(verifySyntheticArtifact(artifact, {...signed,payload}, policy).reason,
      'invalid evidence bytes');
  }
  assert.equal(verifySyntheticArtifact(artifact, {...signed,signatures:[]}, policy).reason, 'invalid envelope');
  assert.throws(() => verifySyntheticArtifact(Buffer.alloc(1024*1024 + 1), signed, policy), TypeError);
});

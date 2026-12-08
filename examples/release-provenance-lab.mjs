// Small teaching verifier: one trusted Ed25519 builder for synthetic local artifacts.
import { createHash, sign, verify } from 'node:crypto';
import { TextDecoder } from 'node:util';

const type = 'application/vnd.training.release-evidence.v1+json';
const lowerHex = /^[0-9a-f]{64}$/;
const builderId = /^[\p{L}\p{N}._/-]{1,120}$/u;
const gitCommit = /^[0-9a-f]{40}$/;
const maxEvidenceBytes = 2048;
const maxArtifactBytes = 1024 * 1024;
const decoder = new TextDecoder('utf-8', {fatal: true});

function sha256(artifact) {
  if (!Buffer.isBuffer(artifact) || artifact.length > maxArtifactBytes) {
    throw new TypeError('Expected a synthetic artifact buffer no larger than 1 MiB');
  }
  return createHash('sha256').update(artifact).digest('hex');
}

function pae(payload) {
  // DSSE PAE: byte lengths and the exact raw payload, not reserialized JSON.
  return Buffer.concat([Buffer.from('DSSEv1 ' + Buffer.byteLength(type) + ' ' +
    type + ' ' + payload.length + ' ', 'ascii'), payload]);
}

function decodeCanonical(input, cap) {
  if (typeof input !== 'string' || !input.length || input.length > Math.ceil(cap / 3)*4) return null;
  const value = Buffer.from(input, 'base64');
  if (value.length > cap || value.toString('base64') !== input) return null;
  return value;
}

function exactFields(value, names) {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value,name));
}

export function signSyntheticArtifact(artifact, {builder, commit, privateKey}) {
  if (typeof builder !== 'string' || !builderId.test(builder) ||
      typeof commit !== 'string' || !gitCommit.test(commit) || privateKey?.asymmetricKeyType !== 'ed25519') {
    throw new TypeError('Invalid synthetic release identity');
  }
  const payload = Buffer.from(JSON.stringify({builder, commit, sha256: sha256(artifact)}));
  return {payloadType: type, payload: payload.toString('base64'), signatures: [
    {sig: sign(null, pae(payload), privateKey).toString('base64')},
  ]};
}

export function verifySyntheticArtifact(artifact, envelope, {builder, commit, publicKey}) {
  const digest = sha256(artifact);
  if (typeof builder !== 'string' || !builderId.test(builder) ||
      typeof commit !== 'string' || !gitCommit.test(commit) || publicKey?.asymmetricKeyType !== 'ed25519') {
    throw new TypeError('Invalid trusted policy');
  }
  const deny = reason => ({ok: false, reason});
  if (!exactFields(envelope, ['payloadType','payload','signatures']) || envelope.payloadType !== type ||
      !Array.isArray(envelope.signatures) || envelope.signatures.length !== 1 ||
      !exactFields(envelope.signatures[0], ['sig'])) return deny('invalid envelope');
  const payload = decodeCanonical(envelope.payload, maxEvidenceBytes);
  const signature = decodeCanonical(envelope.signatures[0].sig, 64);
  if (!payload || !signature || signature.length !== 64) return deny('invalid evidence bytes');
  if (!verify(null, pae(payload), publicKey, signature)) return deny('untrusted signature');

  let evidence;
  try { evidence = JSON.parse(decoder.decode(payload)); }
  catch { return deny('invalid signed statement'); }
  if (!exactFields(evidence, ['builder','commit','sha256'])) return deny('invalid signed statement');
  const canonical = Buffer.from(JSON.stringify({
    builder: evidence.builder, commit: evidence.commit, sha256: evidence.sha256,
  }));
  if (!payload.equals(canonical)) return deny('noncanonical signed statement');
  if (evidence.builder !== builder || evidence.commit !== commit ||
      typeof evidence.sha256 !== 'string' || !lowerHex.test(evidence.sha256) ||
      evidence.sha256 !== digest) return deny('release evidence does not match policy');
  return {ok: true, digest};
}

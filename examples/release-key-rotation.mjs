// Teaching verifier: synthetic keys; trusted local state, and all verification calls serialized by one writer.
import {createHash,createPublicKey,randomUUID,sign,verify} from 'node:crypto';
import {open,readFile,rename,unlink,writeFile} from 'node:fs/promises';
import {TextDecoder} from 'node:util';
import {verifySyntheticArtifact} from './release-provenance-lab.mjs';

const prefix = Buffer.from('training-builder-policy/v1\0','ascii');
const namespace = /^[a-z0-9][a-z0-9/-]{0,79}$/u;
const hexDigest = /^[0-9a-f]{64}$/u;
const decoder = new TextDecoder('utf8',{fatal:true});
const deny = reason => ({ok:false,reason});
const integer = value => Number.isSafeInteger(value) && value > 0;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const signedBytes = bytes => Buffer.concat([prefix,bytes]);
const fields = (value,names) => !!value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value,name));

function keyBytes(key) {
  if (key?.type !== 'public' || key.asymmetricKeyType !== 'ed25519') {
    throw new TypeError('Expected an Ed25519 public key');
  }
  return key.export({format:'der',type:'spki'});
}

function base64(value, maxBytes) {
  if (typeof value !== 'string' || !value.length || value.length > Math.ceil(maxBytes / 3) * 4) return null;
  const bytes = Buffer.from(value,'base64');
  return bytes.length <= maxBytes && bytes.toString('base64') === value ? bytes : null;
}

function policy({scope,revision,expiresAt,keys}) {
  if (typeof scope !== 'string' || !namespace.test(scope) || !integer(revision) || !integer(expiresAt)
      || !Array.isArray(keys) || keys.length === 0 || keys.length > 3) {
    throw new TypeError('Invalid synthetic policy');
  }
  const encodings = keys.map(key => keyBytes(key).toString('base64')).sort();
  if (new Set(encodings).size !== encodings.length) throw new TypeError('Duplicate key in policy');
  return Buffer.from(JSON.stringify({scope,revision,expiresAt,keys:encodings}));
}

// Fixture helper only: production deployments never hold this policy-signing private key.
export function issueSyntheticPolicy(input, rootPrivateKey) {
  if (rootPrivateKey?.type !== 'private' || rootPrivateKey.asymmetricKeyType !== 'ed25519') {
    throw new TypeError('Expected an Ed25519 policy signing key');
  }
  const bytes = policy(input);
  return {payload:bytes.toString('base64'),
    signature:sign(null,signedBytes(bytes),rootPrivateKey).toString('base64')};
}

function readSnapshot(snapshot, rootPublicKey) {
  if (!fields(snapshot,['payload','signature'])) return null;
  const bytes = base64(snapshot.payload,1024);
  const signature = base64(snapshot.signature,64);
  if (!bytes || signature?.length !== 64 || !verify(null,signedBytes(bytes),rootPublicKey,signature)) return null;
  try {
    const entry = JSON.parse(decoder.decode(bytes));
    if (!fields(entry,['scope','revision','expiresAt','keys']) || !Array.isArray(entry.keys)
        || entry.keys.length === 0 || entry.keys.length > 3) return null;
    const keys = entry.keys.map(encoded => {
      const der = base64(encoded,64);
      if (!der) throw new TypeError('Invalid public key bytes');
      return createPublicKey({key:der,format:'der',type:'spki'});
    });
    if (!bytes.equals(policy({...entry,keys}))) return null;
    return {...entry,keys,fingerprint:hash(bytes)};
  } catch { return null; }
}

function anchor(statePath,scope,rootPublicKey) {
  if (typeof statePath !== 'string' || !statePath || typeof scope !== 'string' || !namespace.test(scope)) {
    throw new TypeError('Expected a scoped trusted state location');
  }
  return {scope,rootDigest:hash(keyBytes(rootPublicKey))};
}

export async function initializeSyntheticPolicyState(statePath,{scope,rootPublicKey}) {
  // Deliberate first provisioning; never treat a missing state file as an empty policy automatically.
  const identity = anchor(statePath,scope,rootPublicKey);
  await writeFile(statePath,JSON.stringify({...identity,revision:0,fingerprint:null}),{flag:'wx',mode:0o600});
}

async function loadState(statePath,identity) {
  try {
    const state = JSON.parse(await readFile(statePath,'utf8'));
    if (!fields(state,['scope','rootDigest','revision','fingerprint']) || state.scope !== identity.scope
        || state.rootDigest !== identity.rootDigest) return null;
    if (state.revision === 0 && state.fingerprint === null) return state;
    return integer(state.revision) && typeof state.fingerprint === 'string'
      && hexDigest.test(state.fingerprint) ? state : null;
  } catch { return null; }
}

async function persist(statePath,state) {
  const staging = statePath + '.' + randomUUID() + '.tmp';
  const handle = await open(staging,'wx',0o600);
  try {
    try {
      await handle.writeFile(JSON.stringify(state));
      await handle.sync();
    } finally { await handle.close(); }
    await rename(staging,statePath);
  } finally {
    await unlink(staging).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}

export async function verifyReleaseWithPolicy(artifact,envelope,{
  statePath,rootPublicKey,scope,now,snapshot,builder,commit,
}) {
  // now is verifier-owned time, never a claimed artifact or policy signing time.
  if (!integer(now)) throw new TypeError('Expected trusted positive milliseconds');
  const identity = anchor(statePath,scope,rootPublicKey);
  const state = await loadState(statePath,identity);
  if (!state) return deny('trusted policy state missing or invalid');
  const proposed = readSnapshot(snapshot,rootPublicKey);
  if (!proposed || proposed.scope !== scope) return deny('untrusted policy snapshot');
  if (proposed.keys.some(key => hash(keyBytes(key)) === identity.rootDigest)) {
    return deny('policy root cannot sign releases');
  }
  if (proposed.expiresAt <= now) return deny('expired policy snapshot');
  if (proposed.revision < state.revision) return deny('older policy revision');
  if (proposed.revision === state.revision && proposed.fingerprint !== state.fingerprint) {
    return deny('conflicting policy bytes at same revision');
  }
  if (proposed.revision > state.revision) {
    // Record the trust update even if the release checked against it is denied.
    await persist(statePath,{...identity,revision:proposed.revision,fingerprint:proposed.fingerprint});
  }
  for (const publicKey of proposed.keys) {
    const accepted = verifySyntheticArtifact(artifact,envelope,{builder,commit,publicKey});
    if (accepted.ok) return {...accepted,policyRevision:proposed.revision};
  }
  return deny('release not accepted under current builder keys and identity');
}

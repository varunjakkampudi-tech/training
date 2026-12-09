import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {generateKeyPairSync} from 'node:crypto';
import {mkdtemp,readFile,rm,rmdir,unlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {signSyntheticArtifact} from './release-provenance-lab.mjs';
import {initializeSyntheticPolicyState,issueSyntheticPolicy,verifyReleaseWithPolicy} from './release-key-rotation.mjs';

const root = generateKeyPairSync('ed25519');
const otherRoot = generateKeyPairSync('ed25519');
const previous = generateKeyPairSync('ed25519');
const replacement = generateKeyPairSync('ed25519');
const identity = {builder:'training/fixture-ci',commit:'a'.repeat(40)};
const scope = 'training/checkout';
const now = 1_800_000_000_000;
const bytes = Buffer.from('synthetic artifact');
const signed = key => signSyntheticArtifact(bytes,{...identity,privateKey:key.privateKey});
const oldEvidence = signed(previous);
const newEvidence = signed(replacement);
const snapshot = (revision, keys, overrides = {}, signer = root.privateKey) =>
  issueSyntheticPolicy({scope,revision,expiresAt:now+2000,keys,...overrides},signer);
const old = snapshot(1,[previous.publicKey]);
const during = snapshot(2,[previous.publicKey,replacement.publicKey]);
const cutover = snapshot(3,[replacement.publicKey]);
const err = reason => ({ok:false,reason});

async function setup(t) {
  const folder = await mkdtemp(join(tmpdir(),'training-key-rotation-'));
  const statePath = join(folder,'policy-state.json');
  t.after(async () => { await rm(statePath,{force:true}); await rmdir(folder); });
  const options = {rootPublicKey:root.publicKey,scope};
  await initializeSyntheticPolicyState(statePath,options);
  const reopen = () => (policy, evidence, additional = {}) =>
    verifyReleaseWithPolicy(bytes,evidence,{...options,statePath,now,snapshot:policy,...identity,...additional});
  return {reopen,statePath,options};
}

const moduleUrl = new URL('./release-key-rotation.mjs',import.meta.url).href;
function inNewProcess(statePath, snapshot, envelope) {
  const script = "import {readFileSync} from 'node:fs'; " +
    "import {createPublicKey} from 'node:crypto'; " +
    "import {verifyReleaseWithPolicy} from " + JSON.stringify(moduleUrl) + "; " +
    "const {pem,artifact,envelope,...options}=JSON.parse(readFileSync(0,'utf8')); " +
    "const result=await verifyReleaseWithPolicy(Buffer.from(artifact,'base64'),envelope," +
    "{...options,rootPublicKey:createPublicKey(pem)}); console.log(JSON.stringify(result));";
  const input = JSON.stringify({statePath,snapshot,envelope,scope,now,...identity,
    pem:root.publicKey.export({format:'pem',type:'spki'}),artifact:bytes.toString('base64')});
  return JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',script],
    {input,encoding:'utf8',timeout:10_000,windowsHide:true}));
}

test('rotates from one signer through overlap to replacement without accepting retired evidence',async t => {
  const {reopen,statePath,options} = await setup(t);
  const check = reopen();
  assert.equal((await check(old,oldEvidence)).policyRevision,1);
  assert.equal((await check(old,newEvidence)).ok,false);
  assert.equal((await check(during,oldEvidence)).policyRevision,2);
  assert.equal((await check(during,newEvidence)).policyRevision,2);
  assert.equal((await check(cutover,oldEvidence)).ok,false);
  assert.equal(JSON.parse(await readFile(statePath,'utf8')).revision,3);
  // A fresh verifier reloads the trusted state file rather than inheriting a JavaScript variable.
  assert.deepEqual(inNewProcess(statePath,during,oldEvidence),err('older policy revision'));
  assert.deepEqual(inNewProcess(statePath,old,oldEvidence),err('older policy revision'));
  assert.equal(inNewProcess(statePath,cutover,newEvidence).policyRevision,3);
  await assert.rejects(initializeSyntheticPolicyState(statePath,options),{code:'EEXIST'});
});

test('denies expired, wrong-scope, unauthorized and same-revision conflicting policy bytes',async t => {
  const {reopen,statePath} = await setup(t);
  const check = reopen();
  assert.equal((await check(cutover,newEvidence)).ok,true);
  const conflict = snapshot(3,[previous.publicKey]);
  const expired = snapshot(4,[previous.publicKey],{expiresAt:now});
  const wrongScope = snapshot(4,[previous.publicKey],{scope:'training/elsewhere'});
  const wrongRoot = snapshot(4,[previous.publicKey],{},otherRoot.privateKey);
  assert.deepEqual(await check(conflict,oldEvidence),err('conflicting policy bytes at same revision'));
  assert.deepEqual(await check(expired,oldEvidence),err('expired policy snapshot'));
  assert.deepEqual(await check(wrongScope,oldEvidence),err('untrusted policy snapshot'));
  assert.deepEqual(await check(wrongRoot,oldEvidence),err('untrusted policy snapshot'));
  assert.deepEqual(await check(snapshot(4,[root.publicKey]),signed(root)),err('policy root cannot sign releases'));
  assert.deepEqual(await check(cutover,newEvidence,{now:now+2000}),err('expired policy snapshot'));
  assert.equal(JSON.parse(await readFile(statePath,'utf8')).revision,3);
});

test('state must be trusted and policy success does not bypass regular artifact identity',async t => {
  const {reopen,statePath} = await setup(t);
  const check = reopen();
  assert.equal((await check(cutover,newEvidence,{commit:'b'.repeat(40)})).ok,false);
  assert.equal((await check(cutover,newEvidence,{builder:'training/other'})).ok,false);
  assert.equal((await check(cutover,signSyntheticArtifact(Buffer.from('other bytes'),
    {...identity,privateKey:replacement.privateKey}))).ok,false);
  assert.equal((await check(cutover,newEvidence,{rootPublicKey:otherRoot.publicKey})).reason,
    'trusted policy state missing or invalid');
  await writeFile(statePath,'broken');
  assert.deepEqual(await check(cutover,newEvidence),err('trusted policy state missing or invalid'));
  await unlink(statePath);
  assert.deepEqual(await check(old,oldEvidence),err('trusted policy state missing or invalid'));
});

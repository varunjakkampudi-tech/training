import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp, rm, rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {initialize,startTenantLab} from './tenant-overlap-lab.mjs';

const command=promisify(execFile);
const worker=fileURLToPath(new URL('./tenant-overlap-lab.mjs',import.meta.url));
async function fixture(task) {
  const directory=await mkdtemp(join(tmpdir(),'training-tenant-overlap-'));
  const path=join(directory,'fixture.sqlite');
  let lab,db;
  try {
    initialize(path);
    lab=await startTenantLab(path);
    db=new DatabaseSync(path);
    async function request(tenant,identity,queue=false) {
      const res=await fetch(lab.url+'/tenants/'+tenant+'/documents/shared'+(queue?'/jobs':''), {
        method:queue?'POST':'GET',
        headers:identity ? {Authorization:'Bearer '+identity} : {},
        signal:AbortSignal.timeout(3000),
      });
      return {status:res.status,body:await res.json(),cache:res.headers.get('x-lab-cache')};
    }
    async function run() {
      const {stdout}=await command(process.execPath,[worker,'--one-disposable-job',path], {timeout:6500});
      return JSON.parse(stdout);
    }
    const revoke=(tenant,actor)=>db.prepare(
      'UPDATE membership SET enabled=0,revision=revision+1 WHERE tenant=? AND actor=?'
    ).run(tenant,actor);
    const regrant=(tenant,actor)=>db.prepare(
      'UPDATE membership SET enabled=1,revision=revision+1 WHERE tenant=? AND actor=?'
    ).run(tenant,actor);
    const results=()=>db.prepare('SELECT job_id,tenant,object,body FROM result ORDER BY job_id')
      .all().map(row=>({...row}));
    await task({request,run,revoke,regrant,results,db});
  } finally {
    try { db?.close(); if (lab) await lab.close(); }
    finally {
      for (const file of ['fixture.sqlite','fixture.sqlite-journal','fixture.sqlite-wal','fixture.sqlite-shm']) {
        await rm(join(directory,file),{force:true});
      }
      await rmdir(directory);
    }
  }
}

test('both tenants share a document ID, not a cache entry or authorization',async()=>{
  await fixture(async ({request,revoke})=>{
    const get=(t,a)=>request(t,a);
    const alpha={status:200,body:{object:'shared',body:'alpha synthetic content'}};
    const beta={status:200,body:{object:'shared',body:'beta synthetic content'}};
    assert.deepEqual(await get('alpha','alpha-fixture-key'),{...alpha,cache:'miss'});
    assert.deepEqual(await get('beta','beta-fixture-key'),{...beta,cache:'miss'});
    assert.deepEqual(await get('alpha','alpha-review-fixture-key'),{...alpha,cache:'hit'});
    assert.deepEqual(await get('beta','beta-fixture-key'),{...beta,cache:'hit'});
    assert.deepEqual(await get('alpha','beta-fixture-key'),
      {status:403,body:{code:'tenant-denied'},cache:null});
    assert.deepEqual(await get('alpha',undefined),
      {status:401,body:{code:'fixture-identity-required'},cache:null});
    revoke('alpha','alice');
    assert.equal((await get('alpha','alpha-fixture-key')).status,403);
    assert.deepEqual(await get('alpha','alpha-review-fixture-key'),{...alpha,cache:'hit'});
  });
});

test('separate real worker uses persisted tenant and object with independent outputs',async()=>{
  await fixture(async({request,run,results})=>{
    const first=await request('alpha','alpha-fixture-key',true);
    const second=await request('beta','beta-fixture-key',true);
    assert.equal(first.status,202);
    assert.equal(second.status,202);
    assert.equal((await request('beta','alpha-fixture-key',true)).status,403);
    assert.deepEqual(await run(),{id:first.body.job,state:'done'});
    assert.deepEqual(await run(),{id:second.body.job,state:'done'});
    assert.deepEqual(await run(),{state:'empty'});
    assert.deepEqual(results(),[
      {job_id:first.body.job,tenant:'alpha',object:'shared',body:'alpha synthetic content'},
      {job_id:second.body.job,tenant:'beta',object:'shared',body:'beta synthetic content'},
    ]);
  });
});

test('revocation and a fresh grant do not authorize a stale queued job',async()=>{
  await fixture(async({request,run,revoke,regrant,results,db})=>{
    const enqueue=()=>request('alpha','alpha-fixture-key',true);
    const revoked=await enqueue();
    const oldRevision=await enqueue();
    assert.equal(revoked.status,202);
    assert.equal(oldRevision.status,202);
    revoke('alpha','alice');
    assert.deepEqual(await run(),{id:revoked.body.job,state:'denied'});
    regrant('alpha','alice');
    assert.deepEqual(await run(),{id:oldRevision.body.job,state:'denied'});
    assert.deepEqual(results(),[]);
    const states=db.prepare('SELECT state FROM jobs ORDER BY id').all().map(row=>row.state);
    assert.deepEqual(states,['denied','denied']);
    const fresh=await enqueue();
    assert.equal(fresh.status,202);
    assert.deepEqual(await run(),{id:fresh.body.job,state:'done'});
    assert.deepEqual(results(),[
      {job_id:fresh.body.job,tenant:'alpha',object:'shared',body:'alpha synthetic content'},
    ]);
  });
});

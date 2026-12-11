import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {createServer,request} from 'node:http';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';

const host = '127.0.0.1';

async function listen(server) {
  server.listen(0,host);
  await once(server,'listening');
  return server.address().port;
}

if (process.argv[2] === '--worker') {
  const {createExpressDrainFixture} = await import('./express-ready-drain.mjs');
  let release, beginClose;
  const held = new Promise(resolve => {release = resolve;});
  const acknowledged = new Promise(resolve => {beginClose = resolve;});
  const setPhase = phase => process.send({phase});
  let admitted = 0;
  const fixture = createExpressDrainFixture({
    async work() {
      if (++admitted === 1) {
        setPhase('admitted');
        await held;
      }
      return 'done';
    },
    async closeResources() {setPhase('resources-closed');},
  });

  process.on('message',message => {
    if (message === 'close') beginClose();
    if (message === 'release') release();
  });
  process.once('SIGTERM',async () => {
    fixture.beginDrain();
    setPhase('withdrawn');
    // The parent acknowledges observing withdrawal; never wait forever.
    const timer = setTimeout(beginClose,4000);
    await acknowledged;
    clearTimeout(timer);
    const deadline = AbortSignal.timeout(process.argv[3] === 'force' ? 400 : 2500);
    // Emit phase before closing; the parent only releases if close has begun.
    setPhase('closing');
    const {forced} = await fixture.stop(deadline);
    process.exitCode = forced ? 1 : 0;
    process.send({phase:'stopped',forced,admitted},error => {
      if (error) process.exitCode = 2;
      process.disconnect();
    });
  });
  process.send({phase:'listening',port:await listen(fixture.server)});
} else {
  const url = (port,path) => 'http://' + host + ':' + port + path;
  const probe = (port,path,method='GET') => fetch(url(port,path),{
    method,headers:{connection:'close'},signal:AbortSignal.timeout(6000),
  });

  function proxyFor(port) {
    return createServer((req,res) => {
      if (req.method !== 'POST' || req.url !== '/work') return res.writeHead(404).end();
      const upstream = request({hostname:host,port,path:'/work',method:'POST',agent:false},incoming => {
        res.writeHead(incoming.statusCode,{'content-type':'application/json'});
        incoming.pipe(res);
      });
      upstream.setTimeout(5000,() => upstream.destroy());
      upstream.on('error',() => {
        if (res.headersSent) res.destroy();
        else res.writeHead(502).end();
      });
      res.once('close',() => upstream.destroy());
      upstream.end();
    });
  }

  for (const force of [false,true]) {
    test(force ? 'SIGTERM reports a forced socket deadline when work stays held' :
      'SIGTERM withdraws admission and preserves a held proxy response', {
        skip:process.platform === 'win32' ? 'Needs POSIX SIGTERM, not Windows signal emulation' : false,
        timeout:10000,
      },async () => {
        const child = fork(fileURLToPath(import.meta.url),['--worker',force ? 'force' : 'clean'],{
          execArgv:[],stdio:['ignore','ignore','inherit','ipc'],
        });
        const observed = [];
        child.on('message',message => observed.push(message));
        const exited = once(child,'exit');
        // No polling or timed sleeps: each phase is acknowledged by IPC.
        async function phase(expected) {
          while (!observed.some(message => message.phase === expected)) {
            assert.equal(child.exitCode,null,'child exited before phase ' + expected);
            assert.equal(child.signalCode,null,'child was killed before phase ' + expected);
            const signal = AbortSignal.timeout(6500);
            await once(child,'message',{signal});
          }
          return observed.find(message => message.phase === expected);
        }

        let proxy;
        try {
          const {port} = await phase('listening');
          proxy = proxyFor(port);
          const front = await listen(proxy);
          assert.equal((await probe(port,'/ready')).status,200);

          const first = probe(front,'/work','POST');
          void first.catch(() => {}); // The original result is awaited below.
          await phase('admitted');
          assert.equal(child.kill('SIGTERM'),true);
          await phase('withdrawn');

          assert.equal((await probe(port,'/ready')).status,503);
          assert.equal((await probe(port,'/live')).status,200);
          const late = await probe(front,'/work','POST');
          assert.equal(late.status,503);
          assert.deepEqual(await late.json(),{error:'draining'});
          assert.equal(observed.some(message => message.phase === 'resources-closed'),false);

          child.send('close');
          await phase('closing');
          if (!force) child.send('release');
          const result = await first;
          if (force) assert.equal(result.status,502);
          else {
            assert.equal(result.status,201);
            assert.deepEqual(await result.json(),{result:'done'});
          }
          assert.deepEqual(await phase('stopped'),{phase:'stopped',forced:force,admitted:1});
          assert.ok(observed.findIndex(message => message.phase === 'resources-closed') <
            observed.findIndex(message => message.phase === 'stopped'));
          assert.ok(observed.some(message => message.phase === 'resources-closed'));
          assert.deepEqual(await exited,[force ? 1 : 0,null]);
        } finally {
          if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
          await exited;
          if (proxy?.listening) {
            await new Promise(resolve => {proxy.close(resolve);proxy.closeAllConnections();});
          }
        }
      });
  }
}

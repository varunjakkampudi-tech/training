import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer,request} from 'node:http';
import {test} from 'node:test';
import {createExpressDrainFixture} from './express-ready-drain.mjs';

async function listen(server) {
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return server.address().port;
}
function call(port,path,method='GET') {
  return fetch('http://127.0.0.1:' + port + path,{
    method,headers:{connection:'close'},signal:AbortSignal.timeout(3000),
  });
}
function edge(port) {
  return createServer((req,res) => {
    if (req.method !== 'POST' || req.url !== '/work') return res.writeHead(404).end();
    const upstream = request({hostname:'127.0.0.1',port,path:'/work',method:'POST',agent:false},
      incoming => {
        res.writeHead(incoming.statusCode,{'Content-Type':'application/json'});
        incoming.pipe(res);
      });
    upstream.setTimeout(3000,() => upstream.destroy());
    upstream.on('error',() => {
      if (res.headersSent) res.destroy();
      else res.writeHead(502).end();
    });
    res.once('close',() => upstream.destroy());
    upstream.end();
  });
}

test('rejects late traffic before closing sockets; accepted work keeps its dependency',
  {timeout:8000}, async () => {
    const events = [];
    let enter, release;
    const started = new Promise(resolve => {enter = resolve;});
    const unblocked = new Promise(resolve => {release = resolve;});
    const fixture = createExpressDrainFixture({
      async work() {
        events.push('accepted');
        enter();
        await unblocked;
        assert.ok(!events.includes('resources_closed'));
        events.push('finished');
        return 'done';
      },
      async closeResources() {events.push('resources_closed');},
    });
    let proxy, stopped;
    try {
      const appPort = await listen(fixture.server);
      proxy = edge(appPort);
      const proxyPort = await listen(proxy);
      assert.equal((await call(appPort,'/ready')).status,200);
      const accepted = call(proxyPort,'/work','POST');
      void accepted.catch(() => {}); // The original promise is awaited below.
      await started;
      fixture.beginDrain();
      const ready = await call(appPort,'/ready');
      assert.equal(ready.status,503);
      assert.deepEqual(await ready.json(),{ready:false});
      const liveness = await call(appPort,'/live');
      assert.equal(liveness.status,200);
      assert.deepEqual(await liveness.json(),{live:true});
      // The naive fixture proxy still forwards; admission at the application rejects it.
      const late = await call(proxyPort,'/work','POST');
      assert.equal(late.status,503);
      assert.deepEqual(await late.json(),{error:'draining'});
      assert.deepEqual(events,['accepted']);
      stopped = fixture.stop(AbortSignal.timeout(2500));
      assert.equal(fixture.stop(), stopped);
      release();
      const success = await accepted;
      assert.equal(success.status,201);
      assert.deepEqual(await success.json(),{result:'done'});
      assert.deepEqual(await stopped,{forced:false});
      assert.deepEqual(events,['accepted','finished','resources_closed']);
      assert.equal((await call(proxyPort,'/work','POST')).status,502);
    } finally {
      release();
      try {
        if (stopped) await stopped;
        else if (fixture.server.listening) await fixture.stop(AbortSignal.timeout(2500));
      } finally {
        if (proxy?.listening) {
          await new Promise(resolve => {proxy.close(resolve); proxy.closeAllConnections();});
        }
      }
    }
  });

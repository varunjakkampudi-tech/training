import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {createServer,get} from 'node:http';
import {test} from 'node:test';
import {setTimeout as wait} from 'node:timers/promises';
import pg from 'pg';

const engine = process.platform === 'win32'
  ? 'npipe:////./pipe/docker_engine' : 'unix:///var/run/docker.sock';
const image = 'postgres:17.6';
const owner = 'training_cursor_admin';
const role = 'training_cursor_app';
const application = 'training_cursor_reader';

function docker(args, env = process.env, timeout = 12_000) {
  const result = spawnSync('docker',['--host',engine,...args],{encoding:'utf8',timeout,env,windowsHide:true});
  if (result.error) throw result.error;
  assert.equal(result.status,0,result.stderr);
  return result.stdout.trim();
}

function cleanup(name, launched) {
  const ids = docker(['container','ls','--all','--no-trunc','--filter',
    'label=org.training.fixture='+name,'--format','{{.ID}}']);
  if (!ids) return;
  assert.match(ids,/^[0-9a-f]{64}$/u);
  if (launched) assert.equal(ids,launched);
  const format = '{{.Id}}|{{.Name}}|{{.Config.Image}}|{{index .Config.Labels "org.training.fixture"}}';
  assert.equal(docker(['inspect','--format',format,ids]),ids+'|/'+name+'|'+image+'|'+name);
  docker(['rm','--force',ids]);
  assert.equal(docker(['container','ls','--all','--filter',
    'label=org.training.fixture='+name,'--format','{{.ID}}']),'');
}

async function openAdmin(config) {
  const until = performance.now()+20_000;
  let lastError;
  while (performance.now() < until) {
    const admin = new pg.Client(config);
    try {
      await admin.connect(); // The image's temporary init server is Unix-socket only.
      return admin;
    } catch (error) {
      lastError = error;
      await admin.end();
      await wait(130);
    }
  }
  throw lastError ?? new Error('PostgreSQL startup timed out');
}

function makeServer(pool, control, onOutcome) {
  return createServer(async (request,response) => {
    if (!['/short','/slow'].includes(request.url)) {
      response.writeHead(404).end();
      return;
    }
    let client, pid, failure, cancel, fetching = false, transaction = false;
    let rolledBack = false, discarded = false, rows = 0;
    const onClose = () => {
      if (!response.writableFinished && fetching && !cancel) {
        // The checked-out reader is not returned while a cancellation may still arrive.
        // Only the synthetic same-role session with the captured PID/application is targeted.
        cancel = control.query({text:
          "SELECT pg_cancel_backend(pid) AS sent FROM pg_stat_activity WHERE pid=$1 AND application_name=$2 AND state='active' AND query='FETCH FORWARD 1 FROM shipment_rows'",
          values:[pid,application],query_timeout:2_000}).then(result => result.rows[0]?.sent === true, () => false);
      }
    };
    response.once('close',onClose);
    try {
      client = await pool.connect();
      if (response.destroyed) return;
      pid = (await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      await client.query('BEGIN READ ONLY');
      transaction = true;
      await client.query("SET LOCAL statement_timeout='8s'");
      const sql = request.url === '/slow'
        ? "DECLARE shipment_rows NO SCROLL CURSOR FOR SELECT id, pg_sleep(CASE WHEN id=2 THEN 18 ELSE 0 END) FROM generate_series(1,2) AS id"
        : "DECLARE shipment_rows NO SCROLL CURSOR FOR SELECT id FROM generate_series(1,2) AS id";
      await client.query(sql);
      response.writeHead(200,{'content-type':'application/x-ndjson','connection':'close'});
      while (!response.destroyed) {
        let result;
        fetching = true;
        try {
          result = await client.query('FETCH FORWARD 1 FROM shipment_rows');
        } finally {
          fetching = false;
        }
        if (response.destroyed || !result.rowCount) break;
        // This tiny fixture emits at most two bounded lines; it is not a general backpressure policy.
        response.write(JSON.stringify({id:result.rows[0].id})+'\n');
        rows++;
      }
      if (!response.destroyed) {
        await client.query('CLOSE shipment_rows');
        await client.query('COMMIT');
        transaction = false;
        response.end();
      }
    } catch (error) {
      failure = error;
      if (!response.destroyed) response.destroy(); // Headers may already have been sent.
    } finally {
      response.removeListener('close',onClose);
      const cancelSent = cancel ? await cancel : false;
      // A client-side timeout is not proof the control statement stopped.
      // Never return a reader to the pool when cancellation delivery is uncertain.
      if (cancel && !cancelSent) discarded = true;
      if (client && transaction) {
        try {
          await client.query('ROLLBACK');
          rolledBack = true;
        } catch {
          discarded = true;
        }
      }
      client?.release(discarded);
      onOutcome({pid,code:failure?.code,message:failure?.message,rows,cancelSent,rolledBack,discarded});
    }
  });
}

async function waitForBlockedFetch(control,pid) {
  const until = performance.now()+5_000;
  while (performance.now() < until) {
    const result = await control.query({text:
      "SELECT wait_event FROM pg_stat_activity WHERE pid=$1 AND application_name=$2 AND state='active' AND query LIKE 'FETCH FORWARD%'",
      values:[pid,application],query_timeout:Math.max(1,Math.ceil(until-performance.now()))});
    if (result.rows[0]?.wait_event === 'PgSleep') return;
    await wait(40);
  }
  throw new Error('No blocked FETCH observed at PostgreSQL before disconnect');
}

function firstLine(url) {
  return new Promise((resolve,reject) => {
    const request = get(url,response => {
      response.on('error',reject);
      response.setEncoding('utf8');
      let buffered = '';
      const onData = chunk => {
        buffered += chunk;
        const newline = buffered.indexOf('\n');
        if ((newline < 0 ? buffered.length : newline) > 256) {
          response.destroy(new Error('First fixture row exceeded its size bound'));
          return;
        }
        if (newline >= 0) {
          response.removeListener('data',onData);
          response.pause();
          resolve({chunk:buffered.slice(0,newline+1),response});
        }
      };
      response.on('data',onData);
      response.once('end',() => reject(new Error('Response ended before its first row')));
    });
    request.on('error',reject);
    request.setTimeout(10_000,() => request.destroy(new Error('Timed out waiting for first row')));
  });
}

test('aborted real HTTP response cancels PostgreSQL FETCH and reuses clean one-slot pool',{timeout:65_000},async t => {
  const version = docker(['version','--format','{{.Server.Version}}']);
  assert.ok(Number.parseInt(version,10) >= 28,'Docker Engine 28+ for localhost publishing');
  const name = 'training-node-pg-cursor-'+randomUUID().replaceAll('-','');
  const adminPassword = randomBytes(24).toString('hex');
  const appPassword = randomBytes(24).toString('hex');
  let launched, admin, control, pool, server, testFailure;
  try {
    launched = docker(['run','--pull=never','--detach','--rm','--name',name,
      '--label','org.training.fixture='+name,'--publish','127.0.0.1::5432',
      '--env','POSTGRES_USER='+owner,'--env','POSTGRES_DB='+owner,'--env','POSTGRES_PASSWORD',
      '--env','POSTGRES_HOST_AUTH_METHOD=scram-sha-256','--memory','256m','--pids-limit','100',image],
    {...process.env,POSTGRES_PASSWORD:adminPassword},30_000);
    assert.match(launched,/^[0-9a-f]{64}$/u);
    const bindings = JSON.parse(docker(['inspect','--format','{{json .NetworkSettings.Ports}}',launched]));
    assert.deepEqual(Object.keys(bindings),['5432/tcp']);
    const binding = bindings['5432/tcp'];
    assert.equal(binding.length,1);
    assert.equal(binding[0].HostIp,'127.0.0.1');
    const port = Number(binding[0].HostPort);
    assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
    const config = {host:'127.0.0.1',port,database:owner,ssl:false,
      connectionTimeoutMillis:900,query_timeout:12_000};
    admin = await openAdmin({...config,user:owner,password:adminPassword});
    assert.equal((await admin.query('SHOW server_version_num')).rows[0].server_version_num,'170006');
    // DDL uses a generated hex secret and constant role name. Reader/controller are not privileged.
    await admin.query("CREATE ROLE "+role+" LOGIN PASSWORD '"+appPassword+"'");
    await admin.end();
    admin = null;
    control = new pg.Client({...config,user:role,password:appPassword,application_name:'training_cursor_control'});
    await control.connect();
    pool = new pg.Pool({...config,user:role,password:appPassword,application_name:application,max:1});
    const baselinePid = (await pool.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    let report;
    let outcome = new Promise(resolve => { report = resolve; });
    server = makeServer(pool,control,value => report(value));
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const url = 'http://127.0.0.1:'+server.address().port;
    const response = await fetch(url+'/short',{signal:AbortSignal.timeout(5_000)});
    assert.equal(response.status,200);
    assert.equal(await response.text(),'{"id":1}\n{"id":2}\n');
    assert.deepEqual(await outcome,{pid:baselinePid,code:undefined,message:undefined,rows:2,
      cancelSent:false,rolledBack:false,discarded:false});

    outcome = new Promise(resolve => { report = resolve; });
    const partial = await firstLine(url+'/slow');
    assert.equal(partial.chunk,'{"id":1}\n');
    await waitForBlockedFetch(control,baselinePid);
    partial.response.destroy();
    const ended = await outcome;
    assert.equal(ended.code,'57014');
    assert.match(ended.message,/user request/u); // Not the independent statement deadline.
    assert.deepEqual({...ended,message:undefined},{pid:baselinePid,code:'57014',message:undefined,rows:1,
      cancelSent:true,rolledBack:true,discarded:false});
    assert.deepEqual((await pool.query('SELECT pg_backend_pid() AS pid, 1 AS usable')).rows,
      [{pid:baselinePid,usable:1}]);
    assert.equal((await pool.query("SELECT count(*)::int AS cursors FROM pg_cursors WHERE name='shipment_rows'"))
      .rows[0].cursors,0);
    t.diagnostic('Observed real PgSleep during FETCH, HTTP disconnect, database user-request cancellation, closed cursor and same reusable backend.');
  } catch (error) {
    testFailure = error;
    throw error;
  } finally {
    try {
      try {
        if (server?.listening) {
          const closed = new Promise(resolve => server.close(resolve));
          server.closeAllConnections();
          await closed;
        }
        await pool?.end();
        await control?.end();
        await admin?.end();
      } finally {
        cleanup(name,launched);
      }
    } catch (cleanupError) {
      if (!testFailure) throw cleanupError;
      t.diagnostic('Fixture cleanup also failed: '+cleanupError.message);
    }
  }
});

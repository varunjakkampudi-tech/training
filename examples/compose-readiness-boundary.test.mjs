import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, get } from "node:http";
import { test } from "node:test";

async function fixture(t) {
  let ready = false;
  const server = createServer((req, res) => {
    assert.equal(req.url, "/ready");
    res.writeHead(ready ? 200 : 503);
    res.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return {
    port: server.address().port,
    setReady(value) { ready = value; },
  };
}

function getReadiness(port) {
  return new Promise((resolve, reject) => {
    const req = get({ hostname: "127.0.0.1", port, path: "/ready", agent: false }, (res) => {
      res.on("error", reject);
      res.on("end", () => resolve(res.statusCode));
      res.resume();
    });
    const timeout = setTimeout(() => req.destroy(new Error("probe timed out")), 1000);
    req.on("error", reject);
    req.on("close", () => clearTimeout(timeout));
  });
}

function createConsumer(port) {
  // The whole check gets at most two 1s probes; the caller supplies a retry delay.
  return async function read(waitBeforeRetry) {
    const attempts = [];
    for (let index = 0; index < 2; index += 1) {
      const status = await getReadiness(port);
      attempts.push(status);
      if (status === 200) return { ok: true, attempts };
      if (status !== 503 || index === 1) break;
      await waitBeforeRetry();
    }
    return { ok: false, attempts };
  };
}

test("a running HTTP listener can still fail its readiness check", async (t) => {
  const dep = await fixture(t);
  assert.equal(await getReadiness(dep.port), 503);
  dep.setReady(true);
  assert.equal(await getReadiness(dep.port), 200);
});

test("the same consumer caps retries during outage and recovers without restarting", async (t) => {
  const dep = await fixture(t);
  const read = createConsumer(dep.port);
  const unexpectedRetry = () => assert.fail("a ready dependency must not retry");

  dep.setReady(true);
  assert.deepEqual(await read(unexpectedRetry), { ok: true, attempts: [200] });
  dep.setReady(false);
  assert.deepEqual(await read(async () => {}), { ok: false, attempts: [503, 503] });
  assert.deepEqual(await read(async () => dep.setReady(true)), {
    ok: true, attempts: [503, 200],
  });
});

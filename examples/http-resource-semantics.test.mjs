import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";

async function fixture(t) {
  // Fixed synthetic representation: HTTP semantics, not a request-body parser.
  const items = new Map();
  let nextId = 0;
  const server = createServer({ rejectNonStandardBodyWrites: true }, async (req, res) => {
    const send = (status, value, headers = {}) => {
      if (value !== undefined) headers["Content-Type"] = "application/json";
      res.writeHead(status, headers);
      res.end(value === undefined || req.method === "HEAD" ? undefined : JSON.stringify(value));
    };
    if (req.url === "/tickets") {
      if (req.method === "GET" || req.method === "HEAD") return send(200, [...items.values()]);
      if (req.method === "POST") {
        const path = `/tickets/${++nextId}`;
        const ticket = { path, state: "open" };
        items.set(path, ticket);
        return send(201, ticket, { Location: path });
      }
      return send(405, { error: "method not allowed" }, { Allow: "GET, HEAD, POST" });
    }
    if (!/^\/tickets\/[1-9]\d*$/.test(req.url)) return send(404, { error: "not found" });
    if (!["GET", "HEAD", "PUT", "DELETE"].includes(req.method)) {
      return send(405, { error: "method not allowed" }, { Allow: "GET, HEAD, PUT, DELETE" });
    }
    if (!items.has(req.url)) return send(404, { error: "not found" });
    if (req.method === "DELETE") {
      items.delete(req.url);
      return send(204);
    }
    if (req.method === "PUT") {
      let body = "";
      try {
        req.setEncoding("utf8");
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 64) return send(413, { error: "body too large" });
        }
      } catch {
        return res.destroy();
      }
      if (body !== '{"state":"closed"}') return send(400, { error: "expected fixed replacement" });
      items.set(req.url, { path: req.url, state: "closed" });
    }
    return send(200, items.get(req.url));
  });
  const listening = once(server, "listening");
  server.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  }));
  await listening;
  const origin = `http://127.0.0.1:${server.address().port}`;
  return async (method, path, payload) => {
    const res = await fetch(new URL(path, origin), { method, body: payload, headers: payload === undefined ? {} : { "Content-Type": "application/json" }, signal: AbortSignal.timeout(3000) });
    const body = await res.text();
    return { status: res.status, headers: res.headers, body: body === "" ? undefined : JSON.parse(body) };
  };
}

test("POST returns a dereferenceable Location, and repeated POST creates distinct identities", async t => {
  const request = await fixture(t);
  const first = await request("POST", "/tickets");
  const second = await request("POST", "/tickets");
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  const path = first.headers.get("location");
  assert.match(path, /^\/tickets\/\d+$/);
  assert.notEqual(path, second.headers.get("location"));
  const read = await request("GET", path);
  assert.equal(read.status, 200);
  assert.deepEqual(read.body, first.body);
  assert.deepEqual((await request("GET", "/tickets")).body, [first.body, second.body]);
  const head = await request("HEAD", path);
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-type"), read.headers.get("content-type"));
  assert.equal(head.body, undefined);
  assert.deepEqual((await request("GET", path)).body, read.body);
});

test("repeat PUT and DELETE preserve intended effect despite different DELETE responses", async t => {
  const request = await fixture(t);
  const path = (await request("POST", "/tickets")).headers.get("location");
  for (let i = 0; i < 2; i++) {
    const put = await request("PUT", path, '{"state":"closed"}');
    assert.equal(put.status, 200);
    assert.deepEqual(put.body, { path, state: "closed" });
  }
  assert.deepEqual((await request("GET", "/tickets")).body, [{ path, state: "closed" }]);
  const removed = await request("DELETE", path);
  assert.equal(removed.status, 204);
  assert.equal(removed.body, undefined);
  assert.equal((await request("DELETE", path)).status, 404);
  assert.equal((await request("GET", path)).status, 404);
  assert.deepEqual((await request("GET", "/tickets")).body, []);
});

test("an unsupported method on the collection reports Allow, but an unknown route is 404", async t => {
  const request = await fixture(t);
  const wrongMethod = await request("DELETE", "/tickets");
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get("allow"), "GET, HEAD, POST");
  const wrongPath = await request("DELETE", "/not-a-route");
  assert.equal(wrongPath.status, 404);
  assert.equal(wrongPath.headers.get("allow"), null);
});

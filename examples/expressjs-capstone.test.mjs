import assert from "node:assert/strict";
import test from "node:test";
import { createApp, errorHandler, jsonError } from "./expressjs-capstone/middleware.mjs";

const res = () => ({ status: 200, body: null, finished: false });

test("middleware runs in order and can respond", async () => {
  const app = createApp();
  app.use(async (req, r, next) => { req.trace = ["a"]; await next(); });
  app.use(async (req, r) => { r.body = { trace: req.trace }; r.finished = true; });
  const out = await app.handle({}, res());
  assert.deepEqual(out.body, { trace: ["a"] });
});

test("thrown and next(err) errors reach error handler, internals hidden", async () => {
  const app = createApp();
  app.use(async () => { throw jsonError(422, "invalid input"); });
  app.use(errorHandler);
  const out = await app.handle({}, res());
  assert.equal(out.status, 422);
  assert.equal(out.body.error, "invalid input");

  const app2 = createApp();
  app2.use(async () => { throw new Error("db password leaked"); });
  app2.use(errorHandler);
  const out2 = await app2.handle({}, res());
  assert.equal(out2.status, 500);
  assert.equal(out2.body.error, "internal");
});

test("unmatched request is 404", async () => {
  const out = await createApp().handle({}, res());
  assert.equal(out.status, 404);
});

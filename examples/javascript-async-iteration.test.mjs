import test from "node:test";
import assert from "node:assert/strict";
import { findInPages, paginatedSource } from "./javascript-async-iteration.mjs";

const pages = [
  { cursor: "p1", items: [{ id: "a" }, { id: "b" }] },
  { cursor: "p2", items: [{ id: "wanted" }] },
  { cursor: "p3", items: [{ id: "never-read" }] },
];

test("break stops paging and awaits synthetic iterator cleanup", async () => {
  const read = [];
  const close = [];
  const found = await findInPages(paginatedSource(pages, close.push.bind(close)), "wanted", read.push.bind(read));
  assert.deepEqual(found, { id: "wanted" });
  assert.deepEqual(read.map((page) => page.cursor), ["p1", "p2"]);
  assert.deepEqual(close, [{ pagesRead: 2 }]);
});

test("normal exhaustion returns undefined and closes only through completion", async () => {
  const close = [];
  const found = await findInPages(paginatedSource(pages.slice(0, 1), close.push.bind(close)), "missing");
  assert.equal(found, undefined);
  assert.deepEqual(close, []);
});

test("a consumer error still closes iterator and preserves the consumer error", async () => {
  const close = [];
  const failure = new Error("consumer failed");
  const source = paginatedSource(pages, close.push.bind(close));
  await assert.rejects(findInPages(source, "missing", () => { throw failure; }), (error) => error === failure);
  assert.deepEqual(close, [{ pagesRead: 1 }]);
});

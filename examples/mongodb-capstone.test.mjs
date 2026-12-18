import assert from "node:assert/strict";
import test from "node:test";
import { keysetPage, salesByCategory } from "./mongodb-capstone/pipeline.mjs";

const orders = [
  { id: 1, status: "completed", items: [{ category: "books", price: 100, qty: 2 }, { category: "games", price: 500, qty: 1 }] },
  { id: 2, status: "cancelled", items: [{ category: "books", price: 100, qty: 9 }] },
  { id: 3, status: "completed", items: [{ category: "books", price: 100, qty: 1 }] },
];

test("aggregation groups completed sales only, sorted by revenue", () => {
  assert.deepEqual(salesByCategory(orders), [
    { category: "games", revenue: 500, units: 1, orderCount: 1 },
    { category: "books", revenue: 300, units: 3, orderCount: 2 },
  ]);
});

test("keyset pagination is stable across pages", () => {
  const docs = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, createdAt: 1000 + i }));
  const first = keysetPage(docs, { size: 2 });
  const second = keysetPage(docs, { after: first.next, size: 2 });
  assert.deepEqual(first.page.map((d) => d.id), [1, 2]);
  assert.deepEqual(second.page.map((d) => d.id), [3, 4]);
});

// All rows share one createdAt, so the id tiebreaker decides everything.
// Code-unit order is "10" < "2" < "A" < "B" < "a" < "b". Locale-aware
// ordering interleaves case ("a" before "B"), so mixing localeCompare in
// the sort with `>` in the cursor skips or repeats tied rows; paging
// through every tie must visit each row exactly once, in this order.
const tiedIds = ["b", "a", "B", "A", "2", "10"];
const codeUnitOrder = ["10", "2", "A", "B", "a", "b"];
const tiedDocs = tiedIds.map((id) => ({ id, createdAt: 1000 }));

test("tied createdAt with mixed-case ids pages in code-unit order, none skipped or repeated", () => {
  for (const size of [1, 2, 4]) {
    const seen = [];
    let after = null;
    for (let guard = 0; guard < 10; guard++) {
      const { page, next } = keysetPage(tiedDocs, { after, size });
      if (page.length === 0) break;
      seen.push(...page.map((d) => d.id));
      after = next;
    }
    assert.deepEqual(seen, codeUnitOrder, `page size ${size}`);
  }
});

test("cursor inside a tie resumes at the next id in the same ordering", () => {
  // After "B" comes "a" in code-unit order (uppercase before lowercase).
  const { page } = keysetPage(tiedDocs, { after: { createdAt: 1000, id: "B" }, size: 10 });
  assert.deepEqual(page.map((d) => d.id), ["a", "b"]);
  const before = keysetPage(tiedDocs, { after: { createdAt: 1000, id: "9" }, size: 10 });
  assert.deepEqual(before.page.map((d) => d.id), ["A", "B", "a", "b"]);
});

test("ties spanning a createdAt boundary keep one ordering", () => {
  const docs = [
    { id: "a", createdAt: 1001 },
    { id: "B", createdAt: 1000 },
    { id: "A", createdAt: 1001 },
    { id: "b", createdAt: 1000 },
  ];
  const first = keysetPage(docs, { size: 3 });
  assert.deepEqual(first.page.map((d) => d.id), ["B", "b", "A"]);
  const second = keysetPage(docs, { after: first.next, size: 3 });
  assert.deepEqual(second.page.map((d) => d.id), ["a"]);
});

test("cursor at or past the last row returns an empty page", () => {
  assert.deepEqual(keysetPage(tiedDocs, { after: { createdAt: 1000, id: "b" } }), { page: [], next: null });
  assert.deepEqual(keysetPage(tiedDocs, { after: { createdAt: 2000, id: "a" } }), { page: [], next: null });
  assert.deepEqual(keysetPage([], { size: 5 }), { page: [], next: null });
});

test("invalid page size is rejected instead of silently paging wrong", () => {
  for (const size of [0, -1, 1.5, Number.NaN]) {
    assert.throws(() => keysetPage(tiedDocs, { size }), /positive integer/);
  }
});

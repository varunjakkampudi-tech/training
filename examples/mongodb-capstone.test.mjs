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

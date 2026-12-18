// MongoDB capstone: aggregation-pipeline thinking in plain JS.
// $match early (index), $group with accumulators, $sort, $limit —
// the same stage order you would send to the server.

export function salesByCategory(orders, { minTotal = 0, top = 10 } = {}) {
  // $match: only completed orders (index on status + createdAt)
  const matched = orders.filter((o) => o.status === "completed");
  // $unwind items + $group by category
  const groups = new Map();
  for (const order of matched) {
    for (const item of order.items) {
      const g = groups.get(item.category) ?? { category: item.category, revenue: 0, units: 0, orders: new Set() };
      g.revenue += item.price * item.qty;
      g.units += item.qty;
      g.orders.add(order.id);
      groups.set(item.category, g);
    }
  }
  // $match on grouped total, $sort desc, $limit
  return [...groups.values()]
    .map((g) => ({ category: g.category, revenue: g.revenue, units: g.units, orderCount: g.orders.size }))
    .filter((g) => g.revenue >= minTotal)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, top);
}

// One explicit ordering for keyset pagination, used for BOTH the sort and
// the cursor predicate. Sort and cursor must agree exactly: sorting ids
// with localeCompare (locale/case-aware: "a" before "B") while testing the
// cursor with `>` (code-unit order: "B" before "a") makes tied rows fall
// between the two orderings and get skipped or repeated across pages.
// Here ids compare as strings by UTF-16 code unit (`<` / `>` on strings),
// so "10" < "2" < "A" < "B" < "a" < "b". Pick one id type in a real
// collection and index (createdAt, id) so the server applies this same
// order; BSON comparison across mixed types follows type order instead.
// (createdAt, id) must be unique per doc — a cursor cannot distinguish
// two docs with the identical sort key.
function compareIds(a, b) {
  const left = String(a);
  const right = String(b);
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareDocs(a, b) {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return compareIds(a.id, b.id);
}

export function keysetPage(docs, { after = null, size = 20 } = {}) {
  // Range/keyset pagination: stable and index-friendly, unlike skip.
  if (!Number.isSafeInteger(size) || size < 1) {
    throw new RangeError("size must be a positive integer");
  }
  const sorted = [...docs].sort(compareDocs);
  const start = after ? sorted.findIndex((d) => compareDocs(d, after) > 0) : 0;
  const from = start < 0 ? sorted.length : start;
  const page = sorted.slice(from, from + size);
  return { page, next: page.length ? { createdAt: page.at(-1).createdAt, id: page.at(-1).id } : null };
}

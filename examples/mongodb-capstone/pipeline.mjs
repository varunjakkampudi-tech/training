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

export function keysetPage(docs, { after = null, size = 20 } = {}) {
  // Range/keyset pagination: stable and index-friendly, unlike skip.
  const sorted = [...docs].sort((a, b) => a.createdAt - b.createdAt || String(a.id).localeCompare(String(b.id)));
  const start = after ? sorted.findIndex((d) => d.createdAt > after.createdAt || (d.createdAt === after.createdAt && String(d.id) > String(after.id))) : 0;
  const page = sorted.slice(start < 0 ? sorted.length : start, (start < 0 ? sorted.length : start) + size);
  return { page, next: page.length ? { createdAt: page.at(-1).createdAt, id: page.at(-1).id } : null };
}

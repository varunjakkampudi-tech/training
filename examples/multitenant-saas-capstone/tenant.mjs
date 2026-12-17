// Multi-tenant capstone core: tenant context from signed claims,
// scoped repository, quota, cross-tenant leak guard.
export function tenantContextFromClaims(claims) {
  // Tenant comes from signed token, never from URL/body supplied by client.
  if (!claims?.tenantId || !claims?.userId) throw new Error("missing tenant context");
  return Object.freeze({ tenantId: claims.tenantId, userId: claims.userId, roles: claims.roles ?? [] });
}

export function createScopedRepo(rows) {
  return {
    list(ctx) { return rows.filter((r) => r.tenantId === ctx.tenantId); },
    get(ctx, id) {
      const row = rows.find((r) => r.id === id && r.tenantId === ctx.tenantId);
      return row ?? null; // other tenant's row looks like not-found (no existence leak)
    },
    insert(ctx, row) {
      const stored = { ...row, tenantId: ctx.tenantId }; // server stamps tenant
      rows.push(stored);
      return stored;
    },
  };
}

export function createQuota({ limits }) {
  const usage = new Map();
  return function consume(ctx, units = 1) {
    const limit = limits[ctx.plan] ?? limits.free;
    const used = (usage.get(ctx.tenantId) ?? 0) + units;
    if (used > limit) return { allowed: false, used: used - units, limit };
    usage.set(ctx.tenantId, used);
    return { allowed: true, used, limit };
  };
}

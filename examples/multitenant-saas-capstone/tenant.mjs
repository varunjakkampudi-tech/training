// Multi-tenant capstone core: server-verified tenant context, scoped
// repository, quota, cross-tenant leak guard.
//
// One context shape everywhere: { tenantId, userId, roles, plan }, built
// only by tenantContextFromClaims from claims the server has verified
// (signature plus current membership, role and plan entitlement; a signed
// claim alone can be stale after revocation). Tenant never comes from a
// URL/body supplied by the client. Missing context fails closed: the
// repository and quota refuse to operate without it.

function isPresentId(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function tenantContextFromClaims(claims) {
  if (!claims || !isPresentId(claims.tenantId) || !isPresentId(claims.userId) ||
      !isPresentId(claims.plan)) {
    throw new Error("missing tenant context");
  }
  const roles = claims.roles ?? [];
  if (!Array.isArray(roles) || roles.some((r) => !isPresentId(r))) {
    throw new Error("missing tenant context");
  }
  return Object.freeze({
    tenantId: claims.tenantId,
    userId: claims.userId,
    roles: Object.freeze([...roles]),
    plan: claims.plan,
  });
}

function requireContext(ctx) {
  if (!ctx || !isPresentId(ctx.tenantId) || !isPresentId(ctx.userId) ||
      !isPresentId(ctx.plan)) {
    throw new Error("missing tenant context");
  }
  return ctx;
}

export function createScopedRepo(rows) {
  if (!Array.isArray(rows)) throw new Error("rows must be an array");
  return {
    list(ctx) {
      requireContext(ctx);
      return rows.filter((r) => r && r.tenantId === ctx.tenantId);
    },
    get(ctx, id) {
      requireContext(ctx);
      const row = rows.find((r) => r && r.id === id && r.tenantId === ctx.tenantId);
      return row ?? null; // other tenant's row looks like not-found (no existence leak)
    },
    insert(ctx, row) {
      requireContext(ctx);
      if (!row || typeof row !== "object") throw new Error("row required");
      const stored = { ...row, tenantId: ctx.tenantId }; // server stamps tenant
      rows.push(stored);
      return stored;
    },
  };
}

export function createQuota(input) {
  const limits = input?.limits;
  if (!limits || typeof limits !== "object" || Object.keys(limits).length === 0 ||
      Object.values(limits).some((v) => typeof v !== "number" || !Number.isFinite(v) || v < 0)) {
    throw new Error("valid quota limits required");
  }
  const usage = new Map();
  return function consume(ctx, units = 1) {
    requireContext(ctx); // no tenant context, no consumption
    const used = usage.get(ctx.tenantId) ?? 0;
    // Unknown plan or invalid units deny without consuming; there is no
    // silent fallback to another plan's limit.
    if (!Object.hasOwn(limits, ctx.plan)) {
      return { allowed: false, used, limit: 0, reason: "unknown-plan" };
    }
    const limit = limits[ctx.plan];
    if (typeof units !== "number" || !Number.isFinite(units) || units <= 0) {
      return { allowed: false, used, limit, reason: "invalid-units" };
    }
    if (used + units > limit) return { allowed: false, used, limit, reason: "quota-exceeded" };
    usage.set(ctx.tenantId, used + units);
    return { allowed: true, used: used + units, limit };
  };
}

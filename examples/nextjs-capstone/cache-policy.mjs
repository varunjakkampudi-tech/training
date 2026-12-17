// Next.js capstone: rendering + cache decision core.
// Models the decision a senior makes per route: static, ISR, dynamic,
// or private/no-store — with tags for on-demand revalidation.

export function decideRoute({ personalized = false, changesPerDay = 0, needsFresh = false, hasParams = false } = {}) {
  if (personalized || needsFresh) {
    return { mode: "dynamic", cache: "no-store", revalidate: 0, reason: "per-request data must not be shared-cached" };
  }
  if (changesPerDay === 0) {
    return { mode: "static", cache: "force-cache", revalidate: false, reason: "content never changes after build" };
  }
  const revalidate = Math.max(60, Math.floor(86400 / changesPerDay));
  return {
    mode: hasParams ? "isr-params" : "isr",
    cache: "force-cache",
    revalidate,
    reason: `regenerate at most every ${revalidate}s, plus on-demand tag revalidation`,
  };
}

export function tagFor(entity, id) {
  if (!entity || id === undefined || id === "") throw new Error("entity and id required");
  return `${entity}:${id}`;
}

export function invalidationsFor(event) {
  switch (event.type) {
    case "product-updated":
      return [tagFor("product", event.id), "product:list", "/products"];
    case "order-placed":
      return [tagFor("user-orders", event.userId), "/account/orders"];
    case "content-published":
      return ["content:list", `/blog/${event.slug}`];
    default:
      throw new Error(`unknown event ${event.type}`);
  }
}

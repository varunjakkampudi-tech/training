// AppSec capstone: authorization guard, safe fields, security headers.
//
// Assumption: `user` is an identity already authenticated and verified
// upstream (session/token checked server-side; id, tenantId and role come
// from server-side records or verified claims, never from client-supplied
// fields). This guard only authorizes that identity against a resource.
// Anything missing or malformed denies: absence of an id must never
// "match" absence of an owner or tenant.

function isPresentId(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function authorize(input) {
  const { user, resource, action } = input ?? {};
  if (!user || !isPresentId(user.id) || !isPresentId(user.tenantId)) {
    return { allow: false, status: 401, reason: "unauthenticated" };
  }
  if (!resource || !isPresentId(resource.ownerId) || !isPresentId(resource.tenantId)) {
    return { allow: false, status: 404, reason: "not-found" };
  }
  // Cross-tenant always denies, including for the owner id and for admins,
  // and hides existence.
  if (resource.tenantId !== user.tenantId) {
    return { allow: false, status: 404, reason: "not-found" }; // no existence leak
  }
  const owner = resource.ownerId === user.id;
  if (action === "read" && (owner || user.role === "admin")) return { allow: true };
  if (action === "write" && owner) return { allow: true };
  return { allow: false, status: 403, reason: "forbidden" };
}

const SAFE_FIELDS = ["name", "email", "bio"];
export function applyProfileUpdate(current, patch) {
  const next = { ...(current ?? {}) };
  for (const f of SAFE_FIELDS) if (patch && f in patch) next[f] = patch[f];
  return next; // role/isAdmin in patch ignored: mass-assignment guard
}

export function securityHeaders() {
  return {
    "Content-Security-Policy": "default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
}

export function sessionCookie(token) {
  return `session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/`;
}

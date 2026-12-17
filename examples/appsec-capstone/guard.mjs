// AppSec capstone: authorization guard, safe fields, security headers.
export function authorize({ user, resource, action }) {
  if (!user) return { allow: false, status: 401, reason: "unauthenticated" };
  if (!resource) return { allow: false, status: 404, reason: "not-found" };
  const owner = resource.ownerId === user.id;
  const sameTenant = resource.tenantId === user.tenantId;
  if (!sameTenant) return { allow: false, status: 404, reason: "not-found" }; // no existence leak
  if (action === "read" && (owner || user.role === "admin")) return { allow: true };
  if (action === "write" && owner) return { allow: true };
  return { allow: false, status: 403, reason: "forbidden" };
}

const SAFE_FIELDS = ["name", "email", "bio"];
export function applyProfileUpdate(current, patch) {
  const next = { ...current };
  for (const f of SAFE_FIELDS) if (f in patch) next[f] = patch[f];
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

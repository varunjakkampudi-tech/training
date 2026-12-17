// TypeScript capstone: typed API boundary with runtime validation.
// Erasable syntax only, so Node can run it directly with type stripping.
// Type-check with: npx tsc --noEmit --strict --target es2022 --module nodenext examples/typescript-capstone/api-client.ts

export type UserId = string & { readonly __brand: "UserId" };

export interface User {
  readonly id: UserId;
  name: string;
  email: string;
  role: "admin" | "member" | "viewer";
}

export type Result<T, E = string> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export type UserPatch = Partial<Omit<User, "id">>;
export type RolePermissions = Record<User["role"], readonly string[]>;
export type EventName = `user:${"created" | "updated" | "deleted"}`;

export const PERMISSIONS = {
  admin: ["read", "write", "delete"],
  member: ["read", "write"],
  viewer: ["read"],
} as const satisfies RolePermissions;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function parseUser(input: unknown): Result<User> {
  if (!isRecord(input)) return { ok: false, error: "user must be an object" };
  const { id, name, email, role } = input;
  if (typeof id !== "string" || id === "") return { ok: false, error: "id required" };
  if (typeof name !== "string" || name.trim() === "") return { ok: false, error: "name required" };
  if (typeof email !== "string" || !email.includes("@")) return { ok: false, error: "valid email required" };
  if (role !== "admin" && role !== "member" && role !== "viewer") {
    return { ok: false, error: "unknown role" };
  }
  return { ok: true, value: { id: id as UserId, name: name.trim(), email, role } };
}

export function can(user: User, action: string): boolean {
  return (PERMISSIONS[user.role] as readonly string[]).includes(action);
}

export function applyPatch(user: User, patch: UserPatch): User {
  return { ...user, ...patch, id: user.id };
}

export function describe(result: Result<User>): string {
  switch (result.ok) {
    case true:
      return `${result.value.name} (${result.value.role})`;
    case false:
      return `error: ${result.error}`;
    default: {
      const exhaustive: never = result;
      return exhaustive;
    }
  }
}

export async function fetchUser(
  id: UserId,
  fetcher: (url: string) => Promise<unknown>,
): Promise<Result<User>> {
  try {
    return parseUser(await fetcher(`/users/${encodeURIComponent(id)}`));
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : "fetch failed" };
  }
}

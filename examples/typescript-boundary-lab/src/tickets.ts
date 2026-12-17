export type Lane = "access" | "billing";

export type Ticket = Readonly<{
  id: string;
  lane: Lane;
  title: string;
}>;

export type IncidentTicket = Ticket & Readonly<{ incidentId: string }>;

export type Result<T, E extends string> =
  | { ok: true; value: T }
  | { ok: false; error: E };

export type TicketError =
  | "not-found"
  | "http"
  | "invalid-json"
  | "invalid-ticket";

export interface ResponseLike {
  readonly status: number;
  text(): Promise<string>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function decodeTicket(value: unknown): Result<Ticket, "invalid-ticket"> {
  if (!isRecord(value)) return { ok: false, error: "invalid-ticket" };

  if (!Object.hasOwn(value, "id") || !Object.hasOwn(value, "lane") || !Object.hasOwn(value, "title")) {
    return { ok: false, error: "invalid-ticket" };
  }

  const { id, lane, title } = value;
  if (
    typeof id !== "string" || id.trim() === "" ||
    (lane !== "access" && lane !== "billing") ||
    typeof title !== "string" || title.trim() === ""
  ) {
    return { ok: false, error: "invalid-ticket" };
  }

  // Copy only fields that were checked; do not return the untrusted input object.
  return {
    ok: true,
    value: { id: id.trim(), lane, title: title.trim() }
  };
}

export async function readTicket(response: ResponseLike): Promise<Result<Ticket, TicketError>> {
  if (response.status === 404) return { ok: false, error: "not-found" };
  if (response.status < 200 || response.status >= 300) return { ok: false, error: "http" };

  let payload: unknown;
  try {
    payload = JSON.parse(await response.text()) as unknown;
  } catch {
    return { ok: false, error: "invalid-json" };
  }

  const decoded = decodeTicket(payload);
  return decoded.ok ? decoded : { ok: false, error: decoded.error };
}

export type TicketHandler<T extends Ticket> = (ticket: T) => string;
export type TicketSource<T extends Ticket> = () => T;

export function findById<T extends Ticket>(
  tickets: ReadonlyMap<string, T>,
  id: string
): Result<T, "not-found"> {
  const value = tickets.get(id);
  return value === undefined
    ? { ok: false, error: "not-found" }
    : { ok: true, value };
}

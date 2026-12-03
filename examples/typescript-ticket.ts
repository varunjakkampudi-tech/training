type Ticket = { id: string; priority: "normal" | "urgent" };
type Result<T> = { ok: true; value: T } | { ok: false; reason: string };
type TicketScreen =
  | { status: "loading" }
  | { status: "ready"; ticket: Ticket }
  | { status: "failed"; reason: string };

function parseTicket(input: unknown): Result<Ticket> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, reason: "Expected an object" };
  }
  if (!("id" in input) || typeof input.id !== "string" || !input.id.trim()) {
    return { ok: false, reason: "Expected a non-empty id" };
  }
  if (!("priority" in input) || (input.priority !== "normal" && input.priority !== "urgent")) {
    return { ok: false, reason: "Unknown priority" };
  }
  return { ok: true, value: { id: input.id.trim(), priority: input.priority } };
}

function toScreen(input: unknown): TicketScreen {
  const result = parseTicket(input);
  return result.ok
    ? { status: "ready", ticket: result.value }
    : { status: "failed", reason: result.reason };
}

function label(screen: TicketScreen): string {
  switch (screen.status) {
    case "loading": return "Loading";
    case "ready": return screen.ticket.id + ": " + screen.ticket.priority;
    case "failed": return "Invalid ticket: " + screen.reason;
    default: {
      const unreachable: never = screen;
      throw new Error("Unhandled screen: " + JSON.stringify(unreachable));
    }
  }
}

const cases: ReadonlyArray<readonly [unknown, string]> = [
  [{ id: " T-17 ", priority: "urgent" }, "T-17: urgent"],
  [{ id: "T-18", priority: "normal" }, "T-18: normal"],
  [null, "Invalid ticket: Expected an object"],
  [[], "Invalid ticket: Expected an object"],
  [{ priority: "normal" }, "Invalid ticket: Expected a non-empty id"],
  [{ id: " ", priority: "normal" }, "Invalid ticket: Expected a non-empty id"],
  [{ id: 17, priority: "normal" }, "Invalid ticket: Expected a non-empty id"],
  [{ id: "T-17", priority: "critical" }, "Invalid ticket: Unknown priority"],
];
for (const [input, expected] of cases) {
  if (label(toScreen(input)) !== expected) throw new Error("Fixture mismatch: " + expected);
}
if (label({ status: "loading" }) !== "Loading") throw new Error("Loading label mismatch");
console.log("9 assertions passed");

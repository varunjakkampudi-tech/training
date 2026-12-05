type LookupResult<T> = { ok: true; value: T } | { ok: false; reason: string };

function findById<T extends { id: string }>(
  items: ReadonlyMap<string, T>, id: string,
): LookupResult<T> {
  const found = items.get(id);
  return found === undefined
    ? { ok: false, reason: "Not found" }
    : { ok: true, value: found };
}

type QueueTicket = { id: string; priority: "normal" | "urgent" };
const queue = new Map<string, QueueTicket>([["T-42", { id: "T-42", priority: "urgent" }]]);
const found = findById(queue, "T-42");
if (!found.ok || found.value.priority !== "urgent") throw new Error("Priority was lost");
const missing = findById(queue, "T-99");
if (missing.ok || missing.reason !== "Not found") throw new Error("Missing ticket was not rejected");

function checkCompileTime(): void {
  const invalid = new Map<string, { title: string }>();
  // @ts-expect-error The value has no id. The check fails if a future change accepts it.
  findById(invalid, "T-42");
  const array = ["one"];
  // @ts-expect-error An arbitrary array index can return undefined.
  const guaranteedString: string = array[42];
  // @ts-expect-error An optional property is not a declaration of explicit undefined.
  const explicitUndefined: { owner?: string } = { owner: undefined };
}
void checkCompileTime; // Type-check the negative examples, but do not run them.
console.log("2 runtime assertions passed");

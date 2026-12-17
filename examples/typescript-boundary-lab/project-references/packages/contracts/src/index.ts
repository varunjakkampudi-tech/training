export type WorkItem = Readonly<{
  id: string;
  status: "queued" | "done";
}>;

// @ts-expect-error A consumer cannot invent a new workflow state.
const invalidStatus: WorkItem["status"] = "blocked";
void invalidStatus;

export function labelWorkItem(item: WorkItem): string {
  return `${item.id}:${item.status}`;
}

import { labelWorkItem, type WorkItem } from "../../../packages/contracts/src/index.js";

const item: WorkItem = { id: "W-42", status: "queued" };
export const queuedWork: WorkItem = item;

console.log(labelWorkItem(queuedWork));

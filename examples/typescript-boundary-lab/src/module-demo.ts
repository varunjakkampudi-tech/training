import { labelIdentity, type TicketIdentity } from "./class-models.js";

export function moduleLabel(ticket: TicketIdentity): string {
  return labelIdentity(ticket);
}

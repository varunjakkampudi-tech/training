import { TicketCard, TicketRow, type TicketIdentity } from "./class-models.js";
import type { Coordinate, ReadonlyCoordinate, TicketPair } from "./collection-models.js";
import type { IncidentTicket, Lane, Ticket, TicketHandler, TicketSource } from "./tickets.js";
import { EmittedWorkStage, type WorkStage } from "./status-models.js";

const lanes = ["access", "billing"] as const;
function chooseLane<T extends string>(allowed: readonly T[], fallback: NoInfer<T>): T {
  if (!allowed.includes(fallback)) throw new RangeError("Lane is not allowed");
  return fallback;
}

chooseLane(lanes, "access");
// @ts-expect-error A fallback cannot widen the values inferred from the allowed tuple.
chooseLane(lanes, "internal");

declare const acceptsEveryTicket: TicketHandler<Ticket>;
declare const acceptsOnlyIncidents: TicketHandler<IncidentTicket>;
const safeNarrowSite: TicketHandler<IncidentTicket> = acceptsEveryTicket;
// @ts-expect-error A caller may supply an ordinary ticket to this handler.
const unsafeWideSite: TicketHandler<Ticket> = acceptsOnlyIncidents;

declare const returnsIncident: TicketSource<IncidentTicket>;
const safeWideResult: TicketSource<Ticket> = returnsIncident;
declare const returnsAnyTicket: TicketSource<Ticket>;
// @ts-expect-error The source does not promise incident metadata.
const unsafeNarrowResult: TicketSource<IncidentTicket> = returnsAnyTicket;

const ordinaryTicket: Ticket = { id: "T-1", lane: "access", title: "Restore login" };

const labels: readonly string[] = ["access", "billing"];
const mutableLabels: string[] = ["access"];
mutableLabels.push("billing");
// @ts-expect-error A readonly array view has no mutating push method.
labels.push("internal");
// @ts-expect-error A readonly array cannot promise the write capability of string[].
const mutableFromReadonly: string[] = labels;

const coordinate: Coordinate = [3, 4];
coordinate[0] = 5;
const readonlyCoordinate: ReadonlyCoordinate = coordinate;
// @ts-expect-error A readonly tuple blocks writes through this reference.
readonlyCoordinate[1] = 9;
// @ts-expect-error A two-position tuple cannot accept an extra third position.
const tooManyCoordinates: Coordinate = [1, 2, 3];

const ticketPair: TicketPair = [ordinaryTicket, ordinaryTicket];
// @ts-expect-error A fixed tuple requires both Ticket positions.
const shortTicketPair: TicketPair = [ordinaryTicket];

const card: TicketCard = new TicketCard("T-2", "Restore access");
const row: TicketRow = new TicketRow("T-3", "Review billing");
const identity: TicketIdentity = row;
const cardFromSameShape: TicketCard = row;
class PrivateCard implements TicketIdentity {
  private readonly brand = "card";
  constructor(readonly id: string, readonly title: string) {}
  identityKey(): string { return this.brand; }
}
class OtherPrivateCard implements TicketIdentity {
  private readonly brand = "card";
  constructor(readonly id: string, readonly title: string) {}
  identityKey(): string { return this.brand; }
}
// @ts-expect-error Private members with the same name must originate from the same class.
const incompatiblePrivateClass: PrivateCard = new OtherPrivateCard("T-4", "Different origin");

const unionStage: WorkStage = "queued";
const enumStage: EmittedWorkStage = EmittedWorkStage.Active;
// @ts-expect-error The union only admits its three literal members.
const unknownStage: WorkStage = "paused";
// @ts-expect-error A string literal is not a string enum member value.
const rawEnumStage: EmittedWorkStage = "active";

void [safeNarrowSite, unsafeWideSite, safeWideResult, unsafeNarrowResult, ordinaryTicket,
  mutableFromReadonly, tooManyCoordinates, shortTicketPair, card, row, identity,
  cardFromSameShape, incompatiblePrivateClass, unionStage, enumStage, unknownStage, rawEnumStage];

import type { Ticket } from "./tickets.js";

export type TicketPair = [first: Ticket, second: Ticket];
export type ReadonlyTicketPair = readonly [first: Ticket, second: Ticket];
export type Coordinate = [x: number, y: number];
export type ReadonlyCoordinate = readonly [x: number, y: number];

export function ticketCount(tickets: readonly Ticket[]): number {
  return tickets.length;
}

export function offset(point: ReadonlyCoordinate, delta: ReadonlyCoordinate): Coordinate {
  return [point[0] + delta[0], point[1] + delta[1]];
}

// These functions make the compile-time-only nature of readonly visible at runtime.
export function readOnlyArrayAlias(): readonly string[] {
  const mutable = ["access"];
  const view: readonly string[] = mutable;
  mutable.push("billing");
  return view;
}

export function readOnlyTupleAlias(): ReadonlyCoordinate {
  const mutable: Coordinate = [2, 4];
  const view: ReadonlyCoordinate = mutable;
  mutable[0] = 6;
  return view;
}

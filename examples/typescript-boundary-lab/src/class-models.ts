export interface TicketIdentity {
  readonly id: string;
  readonly title: string;
}

export class TicketCard {
  constructor(readonly id: string, readonly title: string) {}

  label(): string {
    return `${this.id}: ${this.title}`;
  }
}

// Same public instance shape as TicketCard; no inheritance is needed for compatibility.
export class TicketRow {
  constructor(readonly id: string, readonly title: string) {}

  label(): string {
    return `${this.id}: ${this.title}`;
  }
}

export function labelIdentity(ticket: TicketIdentity): string {
  return `${ticket.id}: ${ticket.title}`;
}

export function labelCard(card: TicketCard): string {
  return card.label();
}

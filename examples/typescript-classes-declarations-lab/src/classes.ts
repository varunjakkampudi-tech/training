export abstract class NotificationChannel {
  constructor(readonly name: string) {}

  abstract deliver(recipient: string, message: string): string;

  send(recipient: string, message: string): string {
    return `${this.name}: ${this.deliver(recipient, message)}`;
  }
}

export class EmailChannel extends NotificationChannel {
  private _sender = "mailto:system@example.test";

  constructor(name: string, sender: string | URL) {
    super(name);
    this.sender = sender;
  }

  get sender(): string {
    return this._sender;
  }

  set sender(value: string | URL) {
    const parsed = value instanceof URL ? value : new URL(value);
    if (parsed.protocol !== "mailto:") {
      throw new TypeError("sender must use the mailto: scheme");
    }
    this._sender = parsed.toString();
  }

  deliver(recipient: string, message: string): string {
    return `to=${recipient}; from=${this.sender}; body=${message.trim()}`;
  }
}

export class AuditedEmailChannel extends EmailChannel {
  override deliver(recipient: string, message: string): string {
    return `audit(${super.deliver(recipient, message)})`;
  }
}

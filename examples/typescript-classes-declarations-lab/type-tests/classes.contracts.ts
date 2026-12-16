import { AccountDirectory, type AccountRecord } from "../src/account-api.js";
import "../src/account-extension.js";
import { AuditedEmailChannel, EmailChannel, NotificationChannel } from "../src/classes.js";

const channel: NotificationChannel = new AuditedEmailChannel("alerts", "mailto:ops@example.test");
const output: string = channel.send("reader@example.test", "  ready  ");
const email = new EmailChannel("daily", "mailto:daily@example.test");
const senderRead: string = email.sender;
email.sender = new URL("mailto:changed@example.test");
// @ts-expect-error The setter accepts text or URL, not a boolean.
email.sender = false;
// @ts-expect-error An abstract base class describes a contract; it cannot be constructed.
new NotificationChannel("base");
// @ts-expect-error A concrete child must implement the abstract deliver method.
class MissingDelivery extends NotificationChannel {}
class InvalidOverride extends EmailChannel {
  // @ts-expect-error An override must remain assignable to the base method contract.
  override deliver(recipient: number, message: string): string { return String(recipient) + message; }
}
const record: AccountRecord = { id: "A-3", name: "Pia", tier: "priority" };
// @ts-expect-error The augmentation adds only the documented tier values.
const invalidRecord: AccountRecord = { id: "A-4", name: "Q", tier: "gold" };
const directory = new AccountDirectory([record]);
const description: string = directory.describeTier("A-3");
void [output, senderRead, MissingDelivery, InvalidOverride, invalidRecord, description];

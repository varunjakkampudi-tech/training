import assert from "node:assert/strict";
import test from "node:test";
import { AuditedEmailChannel, EmailChannel } from "../dist/standard/src/classes.js";
import { makeDirectory } from "../dist/standard/src/account-consumer.js";

test("abstract contract, derived override, and inherited send dispatch at runtime", () => {
  const channel = new AuditedEmailChannel("alerts", "mailto:ops@example.test");
  assert.match(channel.send("reader@example.test", " ready "), /^alerts: audit\(to=/);
  assert.match(channel.send("reader@example.test", " ready "), /body=ready\)$/);
});

test("accessor normalizes URL input and validates runtime values", () => {
  const channel = new EmailChannel("daily", "mailto:daily@example.test");
  channel.sender = new URL("mailto:changed@example.test");
  assert.equal(channel.sender, "mailto:changed@example.test");
  assert.throws(() => { channel.sender = "https://example.test"; }, /mailto:/);
});

test("module augmentation has a matching runtime implementation", () => {
  const directory = makeDirectory();
  assert.equal(directory.describeTier("A-1"), "priority");
  assert.equal(directory.describeTier("missing"), "unknown account or tier");
});

import assert from "node:assert/strict";
import test from "node:test";
import * as classModels from "../dist/class-models.js";
import * as statusModels from "../dist/status-models.js";

test("class instances and plain objects satisfy an interface by public shape", () => {
  const card = new classModels.TicketCard("T-2", "Restore access");
  const row = new classModels.TicketRow("T-3", "Review billing");
  assert.equal(classModels.labelIdentity(card), "T-2: Restore access");
  assert.equal(classModels.labelIdentity({ id: "T-4", title: "Manual record" }), "T-4: Manual record");
  assert.equal(classModels.labelCard(row), "T-3: Review billing");
});

test("literal unions erase while enums emit a JavaScript object", () => {
  assert.equal("WorkStage" in statusModels, false);
  assert.equal("EmittedWorkStage" in statusModels, true);
  assert.deepEqual(Object.values(statusModels.EmittedWorkStage), ["queued", "active", "complete"]);
  assert.equal(statusModels.isComplete("complete"), true);
  assert.equal(statusModels.isComplete("queued"), false);
});

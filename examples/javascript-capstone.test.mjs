import assert from "node:assert/strict";
import test from "node:test";
import { TaskEngine, TaskError } from "./javascript-capstone/tasks.mjs";

test("add validates input and deduplicates tags", () => {
  const engine = new TaskEngine();
  const task = engine.add("  Ship it  ", { tags: ["web", "web", "js"], priority: 5 });
  assert.equal(task.title, "Ship it");
  assert.deepEqual(task.tags, ["web", "js"]);
  assert.throws(() => engine.add(""), TaskError);
  assert.throws(() => engine.add("x", { priority: 9 }), TaskError);
});

test("status updates are immutable and validated with cause", () => {
  const engine = new TaskEngine();
  const task = engine.add("Write tests");
  const updated = engine.setStatus(task.id, "doing");
  assert.equal(task.status, "todo");
  assert.equal(updated.status, "doing");
  assert.throws(
    () => engine.setStatus(task.id, "nope"),
    (err) => err instanceof TaskError && err.cause instanceof RangeError,
  );
  assert.throws(() => engine.setStatus(999, "done"), TaskError);
});

test("grouping, ranking, and tag union", () => {
  const engine = new TaskEngine();
  const a = engine.add("A", { priority: 2, tags: ["js"] });
  engine.add("B", { priority: 5, tags: ["css"] });
  const c = engine.add("C", { priority: 5, tags: ["js", "html"] });
  engine.setStatus(c.id, "done");
  const groups = engine.byStatus();
  assert.equal(groups.todo.length, 2);
  assert.equal(groups.done.length, 1);
  assert.deepEqual(engine.topOpen(2).map((t) => t.title), ["B", "A"]);
  assert.deepEqual([...engine.tagsInUse()].sort(), ["css", "html", "js"]);
  engine.remove(a.id);
  assert.equal(engine.size, 2);
});

test("importAll collects successes and failures with allSettled", async () => {
  const engine = new TaskEngine();
  const { added, failures } = await engine.importAll(
    ["one", "", "three"],
    async (title) => title,
  );
  assert.equal(added.length, 2);
  assert.equal(failures.length, 1);
  assert.ok(failures[0] instanceof TaskError);
});

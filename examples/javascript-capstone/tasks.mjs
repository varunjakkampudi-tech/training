// JavaScript capstone: a dependency-free task engine.
// Demonstrates private class fields, Map/Set, immutable updates,
// Object.groupBy, custom errors with cause, Promise.allSettled,
// and iterator helpers. Run: node --test examples/javascript-capstone.test.mjs

export class TaskError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = "TaskError";
  }
}

const STATUSES = new Set(["todo", "doing", "done"]);

export class TaskEngine {
  #tasks = new Map();
  #nextId = 1;

  add(title, { tags = [], priority = 3 } = {}) {
    if (typeof title !== "string" || title.trim() === "") {
      throw new TaskError("title must be a non-empty string");
    }
    if (!Number.isInteger(priority) || priority < 1 || priority > 5) {
      throw new TaskError("priority must be an integer 1-5");
    }
    const task = Object.freeze({
      id: this.#nextId++,
      title: title.trim(),
      status: "todo",
      priority,
      tags: Object.freeze([...new Set(tags)]),
    });
    this.#tasks.set(task.id, task);
    return task;
  }

  #require(id) {
    const task = this.#tasks.get(id);
    if (!task) throw new TaskError(`unknown task id ${id}`);
    return task;
  }

  setStatus(id, status) {
    if (!STATUSES.has(status)) {
      throw new TaskError(`invalid status "${status}"`, {
        cause: new RangeError([...STATUSES].join("|")),
      });
    }
    const updated = Object.freeze({ ...this.#require(id), status });
    this.#tasks.set(id, updated);
    return updated;
  }

  remove(id) {
    this.#require(id);
    this.#tasks.delete(id);
  }

  get size() {
    return this.#tasks.size;
  }

  *#values() {
    yield* this.#tasks.values();
  }

  byStatus() {
    return Object.groupBy(this.#values(), (task) => task.status);
  }

  topOpen(limit = 5) {
    return Iterator.from(this.#values())
      .filter((task) => task.status !== "done")
      .toArray()
      .toSorted((a, b) => b.priority - a.priority || a.id - b.id)
      .slice(0, limit);
  }

  tagsInUse() {
    return new Set(Iterator.from(this.#values()).flatMap((task) => task.tags));
  }

  async importAll(records, loader = async (record) => record) {
    const settled = await Promise.allSettled(
      records.map(async (record) => this.add(await loader(record))),
    );
    return {
      added: settled.filter((r) => r.status === "fulfilled").map((r) => r.value),
      failures: settled
        .filter((r) => r.status === "rejected")
        .map((r) => r.reason),
    };
  }
}

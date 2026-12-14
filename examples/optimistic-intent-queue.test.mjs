import test from 'node:test';
import assert from 'node:assert/strict';

// One serialized write queue for one record. An intent is an absolute value,
// not a toggle, so reapplying it to an acknowledged snapshot is deterministic.
function createEditor(initial, write) {
  let confirmed = initial;
  const pending = [];

  async function drain() {
    while (pending.length) {
      const { value, finish } = pending[0];
      let outcome;
      try {
        confirmed = await write(value);
        outcome = 'saved';
      } catch {
        outcome = 'rejected';
      }
      pending.shift();
      finish(outcome);
    }
  }

  return {
    get displayed() { return pending.at(-1)?.value ?? confirmed; },
    edit(value) {
      return new Promise(finish => {
        pending.push({ value, finish });
        if (pending.length === 1) void drain();
      });
    },
  };
}

function controlledWrites() {
  const calls = [];
  return {
    calls,
    write: value => new Promise((resolve, reject) => calls.push({ value, resolve, reject })),
  };
}

test('a rejected first edit does not roll back a newer edit', async () => {
  const { calls, write } = controlledWrites();
  const editor = createEditor('Original', write);
  const first = editor.edit('Draft A');
  const next = editor.edit('Draft B');
  assert.equal(calls.length, 1);
  assert.equal(editor.displayed, 'Draft B');
  calls[0].reject(new Error('fixture: validation rejection'));
  assert.equal(await first, 'rejected');
  assert.equal(editor.displayed, 'Draft B');
  assert.equal(calls[1].value, 'Draft B');
  calls[1].resolve('Canonical B');
  assert.equal(await next, 'saved');
  assert.equal(editor.displayed, 'Canonical B');
});

test('if the newer edit fails, show the latest acknowledged value, not its optimistic predecessor', async () => {
  const { calls, write } = controlledWrites();
  const editor = createEditor('Original', write);
  const first = editor.edit('Draft A');
  const next = editor.edit('Draft B');
  calls[0].resolve('Canonical A');
  assert.equal(await first, 'saved');
  assert.equal(editor.displayed, 'Draft B');
  calls[1].reject(new Error('fixture: validation rejection'));
  assert.equal(await next, 'rejected');
  assert.equal(editor.displayed, 'Canonical A');
});

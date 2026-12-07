import assert from 'node:assert/strict';
import { test } from 'node:test';
import { weightedSchedule } from './weighted-schedule.mjs';

const job = (id, start, end, weight) => ({id, start, end, weight});

test('empty and zero-weight jobs can be skipped', () => {
  assert.deepEqual(weightedSchedule([]), {value: 0, jobIds: []});
  assert.deepEqual(weightedSchedule([job('a', -1, 1, 0)]), {value: 0, jobIds: []});
});

test('adjacency is valid; greedy earliest finish does not maximize weight', () => {
  const jobs = [job('A', 0, 2, 2), job('B', 2, 4, 2), job('C', 0, 4, 9), job('D', 4, 5, 3)];
  assert.deepEqual(weightedSchedule(jobs), {value: 12, jobIds: ['C', 'D']});
});

test('ties are deterministic across order and input remains unchanged', () => {
  const jobs = Object.freeze([Object.freeze(job('b', 1, 3, 5)), Object.freeze(job('a', 1, 3, 5))]);
  const expected = {value: 5, jobIds: ['a']};
  assert.deepEqual(weightedSchedule(jobs), expected);
  assert.deepEqual(weightedSchedule([...jobs].reverse()), expected);
});

test('rejects malformed intervals, duplicate IDs, and unsafe aggregate values', () => {
  for (const input of [null, [null], [job('a', 0, 0, 1)], [job('a', 2, 1, 1)],
    [job('a', 0.1, 2, 1)], [job('a', 0, 3, -1)], [job('a', 0, 3, 0.5)],
    [job('', 0, 3, 0)], [job('a', 0, 1, 1), job('a', 1, 2, 1)]]) {
    assert.throws(() => weightedSchedule(input), TypeError);
  }
  assert.throws(() => weightedSchedule([job('a', 0, 1, Number.MAX_SAFE_INTEGER), job('b', 1, 2, 1)]), RangeError);
  assert.equal(weightedSchedule([job('a', 0, 1, Number.MAX_SAFE_INTEGER), job('b', 0, 2, 1)]).value,
    Number.MAX_SAFE_INTEGER);
});

function disjoint(a, b) {
  return a.end <= b.start || b.end <= a.start;
}

function bruteForce(jobs) {
  let value = 0;
  for (let mask = 0; mask < 2 ** jobs.length; mask++) {
    const picked = jobs.filter((_, index) => mask & (1 << index));
    if (picked.every((a, i) => picked.slice(i + 1).every(b => disjoint(a, b)))) {
      value = Math.max(value, picked.reduce((sum, item) => sum + item.weight, 0));
    }
  }
  return value;
}

test('exhaustive oracle: all 4,096 datasets of six bounded interval shapes', () => {
  const shapes = [[0,1], [0,2], [0,3], [1,2], [1,3], [2,3]];
  for (let state = 0; state < 4 ** shapes.length; state++) {
    const jobs = shapes.flatMap(([start, end], i) => {
      const digit = Math.floor(state / 4 ** i) % 4;
      return digit ? [job(String(i), start, end, digit - 1)] : [];
    }).reverse();
    const result = weightedSchedule(jobs);
    assert.equal(result.value, bruteForce(jobs), `fixture ${state}`);
    const selected = result.jobIds.map(id => jobs.find(job => job.id === id));
    assert.equal(new Set(result.jobIds).size, result.jobIds.length);
    assert.ok(selected.every(Boolean));
    assert.equal(selected.reduce((value, job) => value + job.weight, 0), result.value);
    assert.ok(selected.every((a, i) => selected.slice(i + 1).every(b => a.end <= b.start)));
  }
});

// Teaching kernels: numeric array contracts are documented next to their lesson.
export function sortedPair(values, target) {
  let left = 0;
  let right = values.length - 1;
  while (left < right) {
    const sum = values[left] + values[right];
    if (sum === target) return [left, right];
    if (sum < target) left += 1;
    else right -= 1;
  }
  return null;
}

export function bestFixedWindow(values, width) {
  if (!Number.isInteger(width) || width < 1 || width > values.length) {
    throw new RangeError('invalid window width');
  }
  let sum = 0;
  for (let i = 0; i < width; i += 1) sum += values[i];
  let best = sum;
  for (let i = width; i < values.length; i += 1) {
    sum += values[i] - values[i - width];
    best = Math.max(best, sum);
  }
  return best;
}

export function prefixTotals(values) {
  const totals = [0];
  for (const value of values) totals.push(totals[totals.length - 1] + value);
  return totals;
}

export function firstFeasible(lo, hi, feasible) {
  if (
    !Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) ||
    lo < 0 || lo > hi || !feasible(hi)
  ) throw new RangeError('expected a nonnegative interval with feasible upper bound');
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (feasible(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

export function hasCycle(head) {
  let slow = head;
  let fast = head;
  while (fast?.next) {
    slow = slow.next;
    fast = fast.next.next;
    if (slow === fast) return true;
  }
  return false;
}

// Precondition: an acyclic list. Mutates links; the caller adopts the returned head.
export function reverseList(head) {
  let previous = null;
  let current = head;
  while (current) {
    const next = current.next;
    current.next = previous;
    previous = current;
    current = next;
  }
  return previous;
}

// Find a missing ID in 1..n. Duplicates are allowed. Does not mutate the input.
export function firstMissingId(values) {
  const slots = values.slice();
  for (let i = 0; i < slots.length;) {
    const value = slots[i];
    if (Number.isInteger(value) && value >= 1 && value <= slots.length && slots[value - 1] !== value) {
      [slots[value - 1], slots[i]] = [slots[i], slots[value - 1]];
    } else i += 1;
  }
  const index = slots.findIndex((value, i) => value !== i + 1);
  return index === -1 ? slots.length + 1 : index + 1;
}

export function nextStrictlyHigher(values) {
  const answer = Array(values.length).fill(-1);
  const pending = [];
  values.forEach((value, i) => {
    while (pending.length && values[pending[pending.length - 1]] < value) {
      answer[pending.pop()] = i;
    }
    pending.push(i);
  });
  return answer;
}

export function countFlags(mask) {
  if (typeof mask !== 'bigint' || mask < 0n) throw new RangeError('expected nonnegative BigInt');
  let count = 0;
  while (mask !== 0n) {
    mask &= mask - 1n;
    count += 1;
  }
  return count;
}

export function mergeWindows(windows, joinAdjacent = false) {
  const sorted = windows.map(([start, end]) => {
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) {
      throw new RangeError('expected a nonempty half-open interval');
    }
    return [start, end];
  }).sort(([a], [b]) => a - b);
  const merged = [];
  for (const [start, end] of sorted) {
    const last = merged[merged.length - 1];
    if (last && (start < last[1] || (joinAdjacent && start === last[1]))) {
      last[1] = Math.max(last[1], end);
    } else merged.push([start, end]);
  }
  return merged;
}

class MinHeap {
  constructor(compare, items = []) {
    this.compare = compare;
    this.items = [...items];
    for (let i = Math.floor(items.length / 2) - 1; i >= 0; i -= 1) this.down(i);
  }

  down(i) {
    const { items: a, compare } = this;
    while (2 * i + 1 < a.length) {
      let child = 2 * i + 1;
      if (child + 1 < a.length && compare(a[child + 1], a[child]) < 0) child += 1;
      if (compare(a[i], a[child]) <= 0) break;
      [a[i], a[child]] = [a[child], a[i]];
      i = child;
    }
  }

  push(value) {
    const { items: a, compare } = this;
    a.push(value);
    for (let i = a.length - 1; i > 0;) {
      const parent = Math.floor((i - 1) / 2);
      if (compare(a[parent], a[i]) <= 0) break;
      [a[parent], a[i]] = [a[i], a[parent]];
      i = parent;
    }
  }

  pop() {
    if (this.items.length <= 1) return this.items.pop();
    const first = this.items[0];
    this.items[0] = this.items.pop();
    this.down(0);
    return first;
  }
}

// Return earliest indices first among equal scores.
export function topKIndices(values, k) {
  if (!Number.isSafeInteger(k) || k < 0) throw new RangeError('invalid k');
  if (k === 0) return [];
  const leastFirst = (a, b) => a.value - b.value || b.index - a.index;
  const heap = new MinHeap(leastFirst);
  values.forEach((value, index) => {
    const entry = { value, index };
    if (heap.items.length < k) heap.push(entry);
    else if (leastFirst(entry, heap.items[0]) > 0) {
      heap.items[0] = entry;
      heap.down(0);
    }
  });
  return heap.items.sort((a, b) => leastFirst(b, a)).map(({ index }) => index);
}

// Caller guarantees ascending sources. Yield values lazily with stable source tie order.
export function* mergeSortedSources(sources) {
  const heads = sources.flatMap((values, source) =>
    values.length ? [{ value: values[0], source, offset: 0 }] : []);
  const heap = new MinHeap((a, b) => a.value - b.value || a.source - b.source, heads);
  while (heap.items.length) {
    const { value, source, offset } = heap.pop();
    yield value;
    if (offset + 1 < sources[source].length) {
      heap.push({ value: sources[source][offset + 1], source, offset: offset + 1 });
    }
  }
}

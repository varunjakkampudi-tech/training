/** Small, independently testable building blocks for a ticket-triage exercise. */
export function tallyLanes(records) {
  const seen = new Map();
  const counts = new Map();
  for (const {id,lane} of records) {
    if (seen.has(id)) {
      if (seen.get(id) !== lane) throw new Error('Conflicting lane for ticket '+id);
      continue;
    }
    seen.set(id,lane);
    counts.set(lane,(counts.get(lane) ?? 0)+1);
  }
  return counts;
}

export class LinkedQueue {
  #head = null;
  #tail = null;
  #size = 0;
  #capacity;

  constructor(capacity) {
    if (!Number.isSafeInteger(capacity) || capacity < 1) throw new RangeError('Expected positive capacity');
    this.#capacity = capacity;
  }

  get size() { return this.#size; }

  enqueue(value) {
    if (value === undefined) throw new TypeError('undefined is the empty result');
    if (this.#size === this.#capacity) return false;
    const node = {value,next:null};
    if (this.#tail === null) this.#head = node;
    else this.#tail.next = node;
    this.#tail = node;
    this.#size++;
    return true;
  }

  dequeue() {
    if (this.#head === null) return undefined;
    const {value,next} = this.#head;
    this.#head = next;
    this.#size--;
    if (next === null) this.#tail = null;
    return value;
  }
}

export function hasBalancedBrackets(text) {
  const closes = new Map([[')', '('], [']','['], ['}','{']]);
  const opens = new Set(closes.values());
  const stack = [];
  for (const character of text) {
    if (opens.has(character)) stack.push(character);
    else if (closes.has(character) && stack.pop() !== closes.get(character)) return false;
  }
  return stack.length === 0;
}

export function stableMergeSort(items, compare) {
  let current = items.slice();
  let next = new Array(current.length);
  for (let width = 1; width < current.length; width *= 2) {
    for (let start = 0; start < current.length; start += width * 2) {
      const mid = Math.min(start+width,current.length);
      const end = Math.min(start+width*2,current.length);
      let left = start;
      let right = mid;
      for (let out = start; out < end; out++) {
        // Choose the left item on a tie: it arrived earlier in the original order.
        if (right >= end || (left < mid && compare(current[left],current[right]) <= 0)) {
          next[out] = current[left++];
        } else next[out] = current[right++];
      }
    }
    [current,next] = [next,current];
  }
  return current;
}

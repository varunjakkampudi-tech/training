/** Strict probe input and request-independent closure lifecycle. */
export function reading(input) {
  if (typeof input === 'string') {
    if (input.length > 4 || input.trim() !== input || !/^(0|[1-9][0-9]{0,3})$/.test(input)) {
      throw new RangeError('expected canonical decimal from 0 to 9999');
    }
    input = Number(input);
  }
  if (!Number.isInteger(input) || input < 0 || input > 9999) {
    throw new RangeError('expected an integer from 0 to 9999');
  }
  return input === 0 ? 0 : input;
}

export function createReadingChannel() {
  const subscriptions=new Set();

  function watch(options,listener) {
    if (typeof listener !== 'function') throw new TypeError('expected a listener');
    // Capture the normalized primitive, not the caller's configuration object.
    let threshold=reading(options?.threshold);
    let deliver=listener;
    const consider=value=>{
      const limit=threshold; // Snapshot the comparison at publication time.
      if (value < limit) return null;
      return Promise.resolve().then(() => {
        if (deliver === null) return 'disposed';
        return Promise.resolve(deliver(Object.freeze({reading:value,threshold:limit})))
          .then(() => 'delivered');
      });
    };
    subscriptions.add(consider);
    return {
      setThreshold(input) {
        if (deliver === null) throw new Error('subscription disposed');
        threshold=reading(input);
      },
      dispose() {
        subscriptions.delete(consider);
        deliver=null;
      },
    };
  }

  async function publish(input) {
    const value=reading(input);
    const pending=[];
    for (const consider of subscriptions) {
      const scheduled=consider(value);
      if (scheduled) pending.push(scheduled);
    }
    return Promise.allSettled(pending);
  }

  return {watch,publish,subscriberCount:()=>subscriptions.size};
}

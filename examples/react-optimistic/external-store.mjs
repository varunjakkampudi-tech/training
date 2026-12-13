import {createElement, useEffect, useSyncExternalStore} from 'react';

export function makeStore(initialCount) {
  let snapshot = Object.freeze({count: initialCount});
  const listeners = new Set();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setCount(count) {
      if (Object.is(snapshot.count, count)) return;
      snapshot = Object.freeze({count});
      for (const listener of listeners) listener();
    },
    subscriberCount: () => listeners.size,
  };
}

export function Inventory({store, getServerSnapshot, recordCommit}) {
  const {count} = useSyncExternalStore(store.subscribe, store.getSnapshot, getServerSnapshot);
  useEffect(() => { recordCommit?.(count); }, [count, recordCommit]);
  return createElement('section', null,
    createElement('p', {id: 'inventory-count'}, 'Available: ' + count),
    createElement('button', {
      onClick: () => store.setCount(store.getSnapshot().count + 1),
      type: 'button',
    }, 'Receive one item'));
}

const version = 1;
const keyFor = (id) => `training:ticket-draft:v1:${id}`;

export function makeDraftStore(getStorage) {
  return {
    read({ id, revision }) {
      let raw;
      try {
        raw = getStorage().getItem(keyFor(id));
      } catch {
        return { state: 'unavailable' };
      }
      if (raw === null) return { state: 'empty' };
      try {
        const record = JSON.parse(raw);
        if (!record || record.version !== version || record.id !== id ||
          !Number.isSafeInteger(record.revision) || record.revision < 1 ||
          typeof record.text !== 'string') return { state: 'damaged' };
        return {
          state: record.revision === revision ? 'restored' : 'stale',
          text: record.text,
          revision: record.revision,
        };
      } catch {
        return { state: 'damaged' };
      }
    },

    write({ id, revision }, text) {
      try {
        getStorage().setItem(keyFor(id), JSON.stringify({ version, id, revision, text }));
        return true;
      } catch {
        return false;
      }
    },

    remove(id) {
      try {
        getStorage().removeItem(keyFor(id));
        return true;
      } catch {
        return false;
      }
    },
  };
}

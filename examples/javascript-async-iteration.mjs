// A deterministic synthetic paginated source; no network or database involved.
export function paginatedSource(pages, onClose = () => {}) {
  let index = 0;
  let closed = false;
  return {
    [Symbol.asyncIterator]() {
      return {
        async next() {
          if (closed || index >= pages.length) return { done: true, value: undefined };
          const value = pages[index++];
          await Promise.resolve();
          return { done: false, value };
        },
        async return() {
          if (!closed) {
            closed = true;
            await Promise.resolve();
            onClose({ pagesRead: index });
          }
          return { done: true, value: undefined };
        },
      };
    },
  };
}

export async function findInPages(source, wantedId, onPage = () => {}) {
  let found;
  for await (const page of source) {
    onPage(page);
    found = page.items.find((item) => item.id === wantedId);
    if (found) break;
  }
  return found;
}

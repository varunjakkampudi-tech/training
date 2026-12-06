// Debounce controls request volume; abort conserves work; a revision guard prevents stale paint.
export function bindTypeahead(input, {
  search, render, delayMs = 200,
  schedule = setTimeout, cancelTimer = clearTimeout,
}) {
  let disposed = false;
  let revision = 0;
  let timer = null;
  let active = null;

  function stopPending() {
    if (timer !== null) {
      cancelTimer(timer);
      timer = null;
    }
    if (active !== null) {
      const controller = active;
      active = null;
      controller.abort();
    }
  }

  function onInput() {
    if (disposed) return;
    const current = ++revision;
    const query = input.value.trim();
    const isCurrent = () => !disposed && revision === current;
    stopPending();
    if (!isCurrent()) return;
    if (!query) {
      render({ state: 'idle' });
      return;
    }

    render({ state: 'loading', query });
    if (!isCurrent()) return;
    timer = schedule(async () => {
      if (!isCurrent()) return;
      timer = null;
      const controller = new AbortController();
      active = controller;
      let update;
      try {
        const items = await search(query, { signal: controller.signal });
        update = { state: 'results', query, items };
      } catch {
        update = { state: 'error', query };
      } finally {
        if (active === controller) active = null;
      }

      // The service may have completed before cancellation, or ignored the signal.
      if (isCurrent() && !controller.signal.aborted) render(update);
    }, delayMs);
  }

  input.addEventListener('input', onInput);
  return function dispose() {
    if (disposed) return;
    disposed = true;
    revision += 1;
    input.removeEventListener('input', onInput);
    stopPending();
  };
}

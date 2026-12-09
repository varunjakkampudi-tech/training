// Debounce controls request volume; abort conserves work; a revision guard prevents stale paint.
export function bindTypeahead(input, {
  search, render, delayMs = 200,
  schedule = setTimeout, cancelTimer = clearTimeout,
}) {
  let disposed = false;
  let revision = 0;
  let timer = null;
  let active = null;
  let composing = false;
  let committedValue = null;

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

  function scheduleSearch() {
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

  function onCompositionStart() {
    if (disposed) return;
    composing = true;
    committedValue = null;
    revision++;
    stopPending();
    if (!disposed && composing) render({state:'idle'});
  }

  function onInput(event) {
    if (disposed || composing || event.isComposing) return;
    const repeatsCommit = committedValue !== null && input.value === committedValue;
    committedValue = null; // Consume at most the first non-composing follow-up input.
    if (!repeatsCommit) scheduleSearch();
  }

  function onCompositionEnd() {
    if (disposed || !composing) return;
    composing = false;
    committedValue = input.value;
    scheduleSearch();
  }

  function onBlur() {
    if (disposed) return;
    composing = false;
    committedValue = null;
    revision++;
    stopPending();
  }

  const handlers = [
    ['input',onInput],['compositionstart',onCompositionStart],
    ['compositionend',onCompositionEnd],['blur',onBlur],
  ];
  for (const [name,handler] of handlers) input.addEventListener(name,handler);

  return function dispose() {
    if (disposed) return;
    disposed = true;
    revision += 1;
    for (const [name,handler] of handlers) input.removeEventListener(name,handler);
    stopPending();
  };
}

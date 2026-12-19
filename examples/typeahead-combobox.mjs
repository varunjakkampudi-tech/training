import { bindTypeahead } from './cancelled-typeahead.mjs';

const input = document.getElementById('warehouse');
const list = document.getElementById('warehouses');
const status = document.getElementById('search-status');
let active = -1;
let items = [];
let dismissed = false;
let composing = false;

function highlight(index) {
  active = index;
  for (const [i, option] of Array.from(list.children).entries()) {
    option.setAttribute('aria-selected', String(i === index));
  }
  if (index < 0) input.removeAttribute('aria-activedescendant');
  else {
    const option = list.children[index];
    input.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView({ block: 'nearest' });
  }
}

function closeList() {
  highlight(-1);
  list.hidden = true;
  list.replaceChildren();
  input.setAttribute('aria-expanded', 'false');
  items = [];
}

function choose(index) {
  const selected = items[index];
  if (selected === undefined) return;
  dismissed = true;
  input.value = selected;
  closeList();
  status.textContent = selected + ' selected.';
}

input.addEventListener('input', event => { if (!composing && !event.isComposing) dismissed = false; });
input.addEventListener('compositionstart', () => { composing = true; dismissed = false; });
input.addEventListener('compositionend', () => {
  composing = false;
  if (document.activeElement === input) dismissed = false;
});
input.addEventListener('blur', () => {
  composing = false;
  dismissed = true;
  closeList();
  status.textContent = '';
});
input.addEventListener('keydown', event => {
  if (composing || event.isComposing) return;
  if (event.key === 'Escape' && (items.length || status.textContent === 'Searching…')) {
    event.preventDefault();
    dismissed = true;
    closeList();
    status.textContent = '';
    return;
  }
  if (list.hidden) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    const next = active < 0 ? (direction > 0 ? 0 : items.length - 1)
      : (active + direction + items.length) % items.length;
    highlight(next);
  } else if (event.key === 'Enter' && active >= 0) {
    event.preventDefault();
    choose(active);
  }
});
list.addEventListener('pointerdown', event => {
  if (event.target.closest('[role="option"]')) event.preventDefault();
});
list.addEventListener('click', event => {
  const option = event.target.closest('[role="option"]');
  if (option) choose(Number(option.dataset.index));
});

const dispose = bindTypeahead(input, {
  delayMs: 150,
  async search(query, { signal }) {
    const places = ['Alwar Warehouse','Alpha Depot','Aligarh Hub','Bengaluru Warehouse','Chennai Depot','Hyderabad Hub','Mumbai Warehouse','Pune Depot','Tanuku Hub','Vijayawada Warehouse'];
    await new Promise((resolve, reject) => { const t=setTimeout(resolve,120); signal?.addEventListener('abort',()=>{clearTimeout(t);reject(new DOMException('Aborted','AbortError'));},{once:true}); });
    const q = query.trim().toLowerCase();
    return places.filter(name => name.toLowerCase().includes(q));
  },
  render(update) {
    if (dismissed || document.activeElement !== input) return;
    closeList();
    if (update.state === 'idle') status.textContent = '';
    else if (update.state === 'loading') status.textContent = 'Searching…';
    else if (update.state === 'error') status.textContent = 'Search is unavailable. Try another search.';
    else {
      items = update.items;
      status.textContent = items.length ? items.length + ' matches.' : 'No matches.';
      if (!items.length) return;
      for (const [index, name] of items.entries()) {
        const option = document.createElement('li');
        option.id = 'warehouse-option-' + index;
        option.dataset.index = String(index);
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', 'false');
        option.textContent = name;
        list.append(option);
      }
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    }
  },
});

// Keep a bfcache-restored document usable; a true departure has no future consumer.
window.addEventListener('pagehide', event => {
  if (!event.persisted) dispose();
});

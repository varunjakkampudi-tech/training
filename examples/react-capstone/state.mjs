// React capstone state core: reducer + selectors + optimistic updates.
// The same logic a useReducer/useOptimistic UI would dispatch into,
// kept framework-free so it is unit-testable without a DOM.

export const initialState = { items: [], filter: "all", error: null };

export function reducer(state, action) {
  switch (action.type) {
    case "added":
      return { ...state, error: null, items: [...state.items, action.item] };
    case "toggled":
      return {
        ...state,
        items: state.items.map((item) =>
          item.id === action.id ? { ...item, done: !item.done, pending: false } : item,
        ),
      };
    case "optimistic-toggle":
      return {
        ...state,
        items: state.items.map((item) =>
          item.id === action.id ? { ...item, done: !item.done, pending: true } : item,
        ),
      };
    case "rollback":
      return {
        ...state,
        error: action.error,
        items: state.items.map((item) =>
          item.id === action.id ? { ...item, done: !item.done, pending: false } : item,
        ),
      };
    case "filter":
      return { ...state, filter: action.filter };
    case "removed":
      return { ...state, items: state.items.filter((item) => item.id !== action.id) };
    default:
      throw new Error(`unknown action ${action.type}`);
  }
}

export function visibleItems(state) {
  if (state.filter === "open") return state.items.filter((i) => !i.done);
  if (state.filter === "done") return state.items.filter((i) => i.done);
  return state.items;
}

export function counts(state) {
  return {
    total: state.items.length,
    open: state.items.filter((i) => !i.done).length,
    done: state.items.filter((i) => i.done).length,
  };
}

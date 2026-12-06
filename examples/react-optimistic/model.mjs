export const initialRows = [
  { id: 'A', label: 'Review refund', completed: false, pending: null, error: null },
  { id: 'B', label: 'Verify address', completed: false, pending: null, error: null },
];

export function visibleCompleted(row) {
  return row.pending?.next ?? row.completed;
}

export function boardReducer(rows, action) {
  return rows.map(row => {
    if (row.id !== action.id) return row;
    if (action.type === 'begin' && row.pending === null) {
      return { ...row, pending: { operationId: action.operationId, next: action.next }, error: null };
    }
    // An obsolete result must not settle a different or already-settled mutation.
    if (row.pending === null || row.pending.operationId !== action.operationId) return row;
    if (action.type === 'success') return { ...row, completed: action.completed, pending: null, error: null };
    if (action.type === 'failure') return { ...row, pending: null, error: 'Save failed. Try again.' };
    return row;
  });
}

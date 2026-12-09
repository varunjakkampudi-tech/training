const MAX_BUDGET = 4096;
const MAX_OPTIONS = 64;
const MAX_SCORE = 1_000_000;

export function validateMaintenanceOptions(options, budget) {
  if (!Array.isArray(options) || options.length > MAX_OPTIONS ||
      !Number.isSafeInteger(budget) || budget < 0 || budget > MAX_BUDGET) {
    throw new RangeError('expected an options array up to 64 and a budget in 0..4096');
  }
  // An equal duration/score pair at another index is a distinct job.
  for (const option of options) {
    if (!option || !Number.isSafeInteger(option.units) || option.units < 1 ||
        option.units > MAX_BUDGET || !Number.isSafeInteger(option.score) ||
        option.score < 0 || option.score > MAX_SCORE) {
      throw new RangeError('expected integer units in 1..4096 and score in 0..1000000');
    }
  }
}

export function bestMaintenanceScore(options, budget) {
  validateMaintenanceOptions(options, budget);
  const best = new Uint32Array(budget + 1);
  let updates = 0;
  for (const {units, score} of options) {
    for (let remaining = budget; remaining >= units; remaining--) {
      // Descending capacity reads a cell from the previous item, not this item.
      best[remaining] = Math.max(best[remaining], score + best[remaining - units]);
      updates++;
    }
  }
  return {score:best[budget], capacityCells:best.length, updates};
}

import {pathToFileURL} from 'node:url';
import {bestMaintenancePlan} from './maintenance-plan.mjs';
import {bestSparsePlan} from './maintenance-sparse-plan.mjs';

const jobs = pairs => pairs.map(([units, score]) => ({units, score}));

export function declaredCases() {
  return [
    {
      name: 'overlapping costs',
      budget: 4096,
      options: jobs(Array.from({length: 12}, () => [8, 1])),
      frontierLimit: 128
    },
    {
      name: 'distinct improving costs',
      budget: 511,
      options: jobs(Array.from({length: 9}, (_, i) => [2 ** i, 2 ** i])),
      frontierLimit: 128
    },
    {
      name: 'huge budget, four jobs',
      budget: 100_000_000_000,
      options: jobs([[40_000_000_000, 7], [20_000_000_000, 4],
        [60_000_000_000, 13], [120_000_000_000, 20]]),
      frontierLimit: 128
    }
  ];
}

export function runDeclaredCases() {
  return declaredCases().map(({name, options, budget, frontierLimit}) => {
    // The dense solver declares an input domain, not a crossover threshold.
    const dense = budget <= 4096 && options.every(({units}) => units <= 4096)
      ? bestMaintenancePlan(options, budget) : null;
    const sparse = bestSparsePlan(options, budget);
    let limitedSparse;
    try {
      limitedSparse = bestSparsePlan(options, budget, {frontierLimit});
    } catch (error) {
      if (!(error instanceof RangeError) ||
          error.message !== 'frontier limit exceeded; no exact result') throw error;
      limitedSparse = null;
    }
    return {name, budget, dense, sparse, frontierLimit, limitedSparse};
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.table(runDeclaredCases().map(({name, budget, dense, sparse, limitedSparse}) => ({
    shape: name,
    budget,
    denseStates: dense?.computedStates ?? 'out of scope',
    densePayloadBytes: dense ? 5 * dense.tableCellsPerField : 'out of scope',
    sparseCandidates: sparse.peakCandidates,
    sparseFrontier: sparse.peakFrontier,
    cap128: limitedSparse ? 'exact' : 'refused',
    selected: sparse.indices.join(',')
  })));
}

import { pathToFileURL } from 'node:url';

// Small JavaScript runtime details that change how DSA examples should be read.

export function mapObjectKeyLookup() {
  const key = { ticket: 'T-17' };
  const laneByTicket = new Map([[key, 'billing']]);
  return {
    sameObject: laneByTicket.get(key),
    sameShapeNewObject: laneByTicket.get({ ticket: 'T-17' }),
  };
}

export function setNumberSemantics() {
  return new Set([NaN, NaN, 0, -0]).size;
}

export function sortNumbersWithoutMutating(values) {
  return [...values].sort((left, right) => left - right);
}

export function exactIntegerBoundary() {
  const maxSafe = Number.MAX_SAFE_INTEGER;
  const minSafe = Number.MIN_SAFE_INTEGER;
  return {
    minSafe,
    maxSafe,
    lowerIsSafe: Number.isSafeInteger(minSafe - 1),
    upperIsSafe: Number.isSafeInteger(maxSafe + 1),
    positiveNeighborCollision: maxSafe + 1 === maxSafe + 2,
    negativeNeighborCollision: minSafe - 1 === minSafe - 2,
    bigintPositiveNeighborsDiffer: BigInt(maxSafe) + 1n !== BigInt(maxSafe) + 2n,
    bigintNegativeNeighborsDiffer: BigInt(minSafe) - 1n !== BigInt(minSafe) - 2n,
  };
}

export function recursiveSum(values, index = 0) {
  if (index === values.length) return 0;
  return values[index] + recursiveSum(values, index + 1);
}

export function iterativeSum(values) {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log('Map key identity:', mapObjectKeyLookup());
  console.log('Set SameValueZero size:', setNumberSemantics());
  console.log('Numeric sort:', sortNumbersWithoutMutating([8, 40, 5]));
  console.log('Safe integer boundary:', exactIntegerBoundary());
  console.log('Recursive / iterative sum:', recursiveSum([3, -2, 5]), iterativeSum([3, -2, 5]));
}

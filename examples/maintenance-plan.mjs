import {validateMaintenanceOptions} from './maintenance-budget.mjs';

export function bestMaintenancePlan(options,budget) {
  validateMaintenanceOptions(options,budget);
  const n=options.length;
  const width=budget+1;
  const scores=Array.from({length:n+1},()=>new Uint32Array(width));
  const counts=Array.from({length:n+1},()=>new Uint8Array(width));

  // Keep the best score and fewest selected indices in every suffix and budget cell.
  for(let i=n-1;i>=0;i--) {
    const {units,score}=options[i];
    for(let b=0;b<=budget;b++) {
      const skipScore=scores[i+1][b],skipCount=counts[i+1][b];
      const takeScore=b>=units ? score+scores[i+1][b-units] : -1;
      const takeCount=b>=units ? 1+counts[i+1][b-units] : 0;
      const use=takeScore>skipScore || (takeScore===skipScore && takeCount<skipCount);
      scores[i][b]=use?takeScore:skipScore;
      counts[i][b]=use?takeCount:skipCount;
    }
  }

  const indices=[];
  let remaining=budget;
  for(let i=0;i<n;i++) {
    const {units,score}=options[i];
    // Including i wins the remaining exact tie: the alternative starts later.
    if(remaining>=units &&
       score+scores[i+1][remaining-units]===scores[i][remaining] &&
       1+counts[i+1][remaining-units]===counts[i][remaining]) {
      indices.push(i);
      remaining-=units;
    }
  }
  return {score:scores[0][budget],used:budget-remaining,indices,
    tableCellsPerField:(n+1)*width,computedStates:n*width};
}

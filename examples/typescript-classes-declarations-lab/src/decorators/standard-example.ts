import { traceStandard } from "./standard-implementation.js";

export class StandardJob {
  @traceStandard
  run(job: string): string {
    return `standard:${job}`;
  }
}

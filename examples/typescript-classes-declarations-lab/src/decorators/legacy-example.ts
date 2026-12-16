import { traceLegacy } from "./legacy-implementation.js";

export class LegacyJob {
  @traceLegacy
  run(job: string): string {
    return `legacy:${job}`;
  }
}

import { traceLegacy } from "../src/decorators/legacy-implementation.js";

class LegacyProbe {
  @traceLegacy
  run(job: string): string { return `legacy:${job}`; }
}

void new LegacyProbe();

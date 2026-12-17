import { traceLegacy } from "../src/decorators/legacy-implementation.js";
import { traceStandard } from "../src/decorators/standard-implementation.js";

type StandardMethod = (
  value: (this: object, job: string) => string,
  context: ClassMethodDecoratorContext<object, (this: object, job: string) => string>,
) => void | ((this: object, job: string) => string);
type LegacyMethod = (target: object, key: string | symbol, descriptor: PropertyDescriptor) => void;

// @ts-expect-error Legacy decorators receive target/key/descriptor, not value/context.
const legacyAsStandard: StandardMethod = traceLegacy;
// @ts-expect-error Standard decorators receive value/context, not target/key/descriptor.
const standardAsLegacy: LegacyMethod = traceStandard;
void [legacyAsStandard, standardAsLegacy];

export const legacyTrace: string[] = [];

export function traceLegacy(
  _target: object,
  key: string | symbol,
  descriptor: PropertyDescriptor,
): void {
  const original = descriptor.value as (this: unknown, ...args: unknown[]) => unknown;
  descriptor.value = function (this: unknown, ...args: unknown[]): unknown {
    legacyTrace.push(String(key));
    return original.apply(this, args);
  };
}

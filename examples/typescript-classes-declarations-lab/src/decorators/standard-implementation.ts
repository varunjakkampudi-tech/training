export const standardTrace: string[] = [];

export function traceStandard<This, Args extends unknown[], Result>(
  method: (this: This, ...args: Args) => Result,
  context: ClassMethodDecoratorContext<This, (this: This, ...args: Args) => Result>,
): (this: This, ...args: Args) => Result {
  const name = String(context.name);
  return function (this: This, ...args: Args): Result {
    standardTrace.push(name);
    return method.apply(this, args);
  };
}

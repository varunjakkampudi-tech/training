// Focused teaching examples, deliberately not drop-in ECMAScript polyfills.
export function sparseMap(source, callback, thisArg = undefined) {
  if (source == null) throw new TypeError("source cannot be null or undefined");
  if (typeof callback !== "function") throw new TypeError("callback must be callable");
  const array = Object(source);
  const length = Math.min(Math.max(Number(array.length) || 0, 0), Number.MAX_SAFE_INTEGER);
  const output = new Array(length);
  for (let index = 0; index < length; index += 1) {
    if (index in array) output[index] = callback.call(thisArg, array[index], index, array);
  }
  return output;
}

export function teachingBind(target, thisArg, ...leadingArgs) {
  if (typeof target !== "function") throw new TypeError("target must be callable");
  function bound(...laterArgs) {
    const args = [...leadingArgs, ...laterArgs];
    if (new.target) {
      return Reflect.construct(target, args, new.target === bound ? target : new.target);
    }
    return Reflect.apply(target, thisArg, args);
  }
  // Allows the focused constructor example to demonstrate the target prototype.
  // This still omits native bound-function metadata and full exotic semantics.
  if (Object.hasOwn(target, "prototype")) bound.prototype = target.prototype;
  return bound;
}

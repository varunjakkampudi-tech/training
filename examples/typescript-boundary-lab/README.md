# TypeScript API boundary lab

This dependency-light project separates three claims:

1. `tsc` checks relationships among values TypeScript can see.
2. `decodeTicket` checks the shape and allowed literals of an `unknown` runtime value.
3. `readTicket` handles HTTP status, JSON parsing and payload validation as separate outcomes.

Types are erased from emitted JavaScript. A type annotation or `as Ticket` assertion cannot validate a server response. The tests deliberately include malformed JSON, a future lane, inherited fields, and non-success statuses.

## Run it

Requires Node.js 22+ and npm. The project pins TypeScript 7.0.2, the current stable compiler at the time this batch was audited ([official TypeScript 7 announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/), [published compiler versions](https://www.npmjs.com/package/typescript)). Install it once, then run both gates:

```sh
npm install
npm run typecheck
npm test
```

`typecheck` includes `@ts-expect-error` assertions for invalid lane inference and unsafe callback/provider variance. `test` compiles the source and runs Node's built-in test runner against the emitted JavaScript. A passing type check does not replace runtime tests.

## Collections, classes and runtime values

- `collection-models.ts` contrasts resizable homogeneous arrays with fixed-position tuples. The type tests reject writes through readonly views and wrong tuple lengths. Runtime tests prove that `readonly` is a compiler restriction, not `Object.freeze`: a mutable alias can still change the same array or tuple.
- `class-models.ts` shows a class instance and a plain object satisfying an interface from their public members. Two independent public-only classes are structurally compatible. A negative type assertion records the exception: private members with the same name must come from the same class declaration.
- `status-models.ts` compares a literal union with a string enum. Both constrain TypeScript callers, but only the enum exports a runtime object. Tests inspect actual ESM exports and `Object.values` after compilation.

## Module and configuration exercise

The project is an ESM package (`package.json` has `type: module`) compiled with `module` and `moduleResolution` set to `NodeNext`. In `src/module-demo.ts`, the `.js` import names the emitted runtime file; NodeNext resolves that path to the `.ts` source while compiling. The module test checks the config, inspects the emitted import, and executes the built module.

In a disposable copy, remove `.js` from that relative import and run `npm run check`. Restore it and rerun the checks. Then inspect the package and compiler settings together: module output and runtime package mode need to agree. The official [module reference](https://www.typescriptlang.org/docs/handbook/modules/reference.html) and [`module` option](https://www.typescriptlang.org/tsconfig/module.html) explain the NodeNext choices.

## Multi-project builds with project references

The standalone [`project-references` fixture](./project-references/README.md) adds a second professional module workflow without repeating the existing NodeNext or Bundler resolution lessons. It uses the same pinned TypeScript 7.0.2 compiler as this lab, builds a contracts project before its worker consumer with `tsc -b`, emits declarations and declaration maps, and runs the emitted Node ESM consumer.

From this directory, run `npm run check` to include its deterministic negative-before-build diagnostic, build graph, emitted declarations, runtime assertion, and up-to-date rebuild check. The fixture is self-contained; no dependency or shared compiler configuration is changed. See the [TypeScript project references handbook](https://www.typescriptlang.org/docs/handbook/project-references.html) and the [acceptance matrix](../../typescript-acceptance-matrix.md) for the gap audit and remaining proof requirements.

## Guided debugging sequence

1. Run the checks and read each error variant.
2. Change `readTicket` in a disposable copy to return `{ ok: true, value: JSON.parse(await response.text()) as Ticket }`. The compiler accepts the assertion; runtime tests expose the invalid trust boundary.
3. Pass an object with lane `"internal"`. Follow the runtime decoder and see that a value outside the finite domain is rejected.
4. Change the lane list in `contracts.typecheck.ts` from a readonly tuple to `string[]`. Observe that the compiler can no longer preserve the finite vocabulary. Keep the runtime membership check because values can still arrive dynamically.
5. Read `contracts.typecheck.ts` and remove one `@ts-expect-error` line at a time. The compiler reports the attempted readonly mutation, wrong tuple shape, invalid stage, and unsafe class assignment. Restore each assertion after observing it.
6. Reverse the `TicketHandler` assignment. `strictFunctionTypes` rejects a callback requiring incident-only fields where any ticket may be supplied. Reverse the `TicketSource` assignment and observe the output-side constraint.
7. Follow the module/config exercise above, restore the `.js` import, and run `npm run check`; report the type-check and runtime test results separately.

These exercises use local response doubles. They do not call a live API or test credentials, authorization, network failure policy, or a server's deployed schema.

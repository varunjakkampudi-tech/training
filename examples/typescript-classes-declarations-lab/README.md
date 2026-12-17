# TypeScript classes, declarations and decorators lab

This standalone project adds focused practice for class inheritance and abstraction, declaration files and module augmentation, and the two decorator modes. It does not repeat the repository’s API-boundary, variance, optional-field, arrays/tuples, or package-format labs.

## Pinned toolchain and checks

Requires Node.js 22+ and npm. The lockfile pins TypeScript 5.9.3. From the repository root, run a normal lockfile-based clean install; npm fetches the exact locked compiler package if it is not already cached:

```sh
npm ci --prefix examples/typescript-classes-declarations-lab --ignore-scripts --no-audit --no-fund
npm run check --prefix examples/typescript-classes-declarations-lab
```

After that install has populated the npm cache, you can repeat the clean install without network access using `npm ci --prefix examples/typescript-classes-declarations-lab --offline --ignore-scripts --no-audit --no-fund`. Offline mode fails when a required package is absent from the cache.

`check` performs both strict type-checks, builds both isolated configurations, and runs six Node tests against emitted JavaScript. The compiler-negative examples use `@ts-expect-error`; a green type-check proves each expected error was present. The runtime tests separately exercise behavior the compiler cannot prove.

## Abstract and derived classes

`src/classes.ts` models an abstract `NotificationChannel` with shared `send` behavior and an abstract `deliver` operation. `EmailChannel` implements the operation; `AuditedEmailChannel` overrides it and calls `super`. The compile-time examples cover abstract construction, a missing implementation, an incompatible override, and distinct accessor read/write types. A runtime test checks dynamic dispatch and validates the accessor’s `mailto:` scheme.

To inspect the diagnostics, remove the adjacent `@ts-expect-error` comments in a disposable copy and run `npm run typecheck`. Expected compiler diagnostics include TS2511 (abstract construction), TS2515 (missing abstract member), and TS2416 (incompatible override). Restore the comments and rerun both gates.

## Hand-authored declarations and module augmentation

`types/legacy-widget.d.ts` supplies a type contract for a JavaScript package with no declarations. `type-tests/declarations.contracts.ts` checks accepted and rejected callers; the declaration itself provides no runtime package. The compiler also emits `.d.ts` files for the TypeScript API in `src/account-api.ts`.

`src/account-extension.ts` augments named exports from `account-api.js`, then installs the matching runtime method. The consumer imports the extension. The tests inspect emitted declarations and call the installed method. If you remove the consumer’s side-effect import in a disposable copy, static augmentation remains visible because the file is in the TypeScript program, but runtime execution fails because the prototype implementation did not load.

Augmentation patches existing named exports; it does not add new top-level declarations or extend a default export. A declaration describes an API. It does not implement or validate runtime behavior.

## Standard and legacy decorators

The project pins both compiler modes to the same TypeScript version, but uses separate `tsconfig` files and output directories:

- `tsconfig.standard.json` sets `experimentalDecorators: false` and `emitDecoratorMetadata: false`. `traceStandard` receives a method value and `ClassMethodDecoratorContext`.
- `tsconfig.legacy.json` sets `experimentalDecorators: true` and `emitDecoratorMetadata: false`. `traceLegacy` receives the target, property key and descriptor.

The standard decorator wraps a method and records its name. The legacy decorator uses the older descriptor form. Runtime tests execute both emitted variants. `type-tests/decorator-compatibility.contracts.ts` verifies the signatures are not interchangeable. Parameter decorators, metadata emit, and framework dependency-injection conventions need separate compatibility work.

To see the incompatibility diagnostics, remove the two `@ts-expect-error` comments from `type-tests/decorator-compatibility.contracts.ts` and run the standard type-check. Restore them before running `npm run check`.

## Suggested debugging order

1. Run `npm run typecheck` and note that standard and legacy configs compile separately.
2. Remove one compile-error suppression at a time; identify the named contract and read the diagnostic before restoring it.
3. Run `npm test` and compare compiler results with emitted runtime behavior.
4. Inspect `dist/standard/src/account-api.d.ts` and `account-extension.d.ts`; compare generated declarations with the authored `types/legacy-widget.d.ts`.
5. Change a decorator configuration only in a disposable copy. Do not infer compatibility from a build that combines both modes.

## Interview questions

- When does an abstract class provide something an interface cannot? Shared implementation and state, along with required members.
- What does `override` add? A compile-time check; JavaScript dispatch and `super` determine runtime behavior.
- Does module augmentation add a runtime method? No. Load and implement the runtime change separately.
- Why keep decorator modes separate? They have different signatures, checking rules and emit. Match the project’s dependencies and compiler configuration.

## Benchmark syllabus mapping

The course comparison on `typescript.html` is mapped against these public outlines:

- [Udemy: Understanding TypeScript](https://www.udemy.com/course/understanding-typescript/)
- [Coursera: TypeScript Fundamentals: Core Types & Type System](https://www.coursera.org/learn/typescript-fundamentals)
- [Coursera: Learn TypeScript](https://www.coursera.org/learn/learn-typescript)
- [Coursera: Advanced TypeScript with OOP](https://www.coursera.org/learn/advanced-typescript-with-oop)
- [W3Schools TypeScript syllabus](https://www.w3schools.com/typescript/typescript_syllabus.php)
- [W3Schools decorators lesson](https://www.w3schools.com/typescript/typescript_decorators.php)

## Official TypeScript references

- [Handbook: classes, inheritance, abstract members and accessors](https://www.typescriptlang.org/docs/handbook/2/classes.html)
- [Handbook: declaration files](https://www.typescriptlang.org/docs/handbook/declaration-files/introduction.html)
- [Handbook: declaration merging and module augmentation](https://www.typescriptlang.org/docs/handbook/declaration-merging.html#module-augmentation)
- [TSConfig: `experimentalDecorators`](https://www.typescriptlang.org/tsconfig/experimentalDecorators.html)
- [Release notes: standard versus legacy decorators](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-0.html#differences-with-experimental-legacy-decorators)

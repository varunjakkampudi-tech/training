# Project references and build mode

This isolated two-project fixture teaches TypeScript's composite build graph. It uses the parent TypeScript boundary lab's locked TypeScript 7.0.2 installation and adds no dependency or shared configuration changes.

Install the locked compiler in the boundary lab first. From the repository root, run:

```sh
npm ci --prefix examples/typescript-boundary-lab --ignore-scripts --no-audit --no-fund
```

Then run the check from either supported working directory:

From `examples/typescript-boundary-lab`:

```sh
npm run check
```

Or from the repository root:

```sh
npm --prefix examples/typescript-boundary-lab run check
```

To run just the focused fixture after installing from the lab directory:

```sh
npx --no-install tsc -b project-references/tsconfig.json --pretty false --verbose
node --test tests/project-references.test.mjs
```

The boundary lab's `check` script also runs this test automatically. The repository root has no `package.json`, so run npm scripts with the lab as the working directory or pass its path with `--prefix`.

## What to observe

`packages/contracts` exports a type and a runtime function. `apps/worker` imports the contract source with a Node ESM `.js` specifier and has a project reference to the contracts project. The solution config builds both leaves in dependency order. Each leaf is `composite`, emits declarations and declaration maps, and records build state in its own `.tsbuildinfo` file.

The test starts clean and first invokes `tsc -p apps/worker/tsconfig.json`. That command must fail with TS6305 because a leaf compile does not build its referenced dependency. It then invokes `tsc -b tsconfig.json`, checks the dependency build and emitted declaration artifacts, and runs the compiled worker under Node. A second build checks that the graph is up to date.

## Diagnose the build graph

- TS6305 on the worker's imported contract before the first build means the dependency declaration has not been built. Run the solution with `tsc -b`.
- TS6307 means a composite project has source files that are not included in its `files` or `include` set. Check the leaf config and keep the project boundary explicit.
- A `rootDir` diagnostic means a project's inputs extend outside the configured source root. Compare the relative source layout, `rootDir`, and `outDir`; do not silence it with a cast.
- If the build passes but Node cannot find the dependency, compare the source `.js` specifier with the emitted directory tree. Project references affect TypeScript's build and declaration graph; they do not rewrite runtime import paths.
- If an unexpected leaf rebuilds, inspect `tsc -b --verbose` output and input timestamps before deleting `.tsbuildinfo`. Build info is a cache, not proof that the outputs are correct.

The fixture proves one local NodeNext ESM build graph. It does not benchmark build time, test watch mode/editor project-reference redirects, prescribe a monorepo layout, or verify bundlers. See the official [Project References Handbook](https://www.typescriptlang.org/docs/handbook/project-references.html), [`references`](https://www.typescriptlang.org/tsconfig/references.html), [`composite`](https://www.typescriptlang.org/tsconfig/composite.html), and [module configuration guidance](https://www.typescriptlang.org/docs/handbook/modules/guides/choosing-compiler-options.html). The [course acceptance matrix](../../../typescript-acceptance-matrix.md) records the broader syllabus gaps and proof requirements.

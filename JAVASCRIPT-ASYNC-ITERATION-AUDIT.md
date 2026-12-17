# JavaScript course verification map

Candidate base: `9f7f523e8db2968db1db9e5beb35878f44b4fccc` (`origin/main` on 2026-12-16). At that commit, `javascript.html` is exactly blob `21a944051b4215d066b7f6341bcdd1186e8f82a0`.

## Course topics and primary-source mapping

| Course claim/topic | Course location or evidence | Source of truth | Current evidence / remaining gap |
|---|---|---|---|
| Sparse array map skips absent indices; an indexed loop must test property presence to preserve holes | `javascript.html#polyfills`; `examples/javascript-language-boundaries.test.mjs` | [MDN Array.map](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/map); [ECMA-262 Array.prototype.map](https://tc39.es/ecma262/multipage/indexed-collections.html#sec-array.prototype.map) | Local Node tests compare callback indices and hole shape. The example is explicitly a bounded teaching core, not a complete spec polyfill. Cross-engine checks remain open. |
| A bound constructor target remains constructible; an arrow wrapper cannot be constructed | `javascript.html#polyfills`; `examples/javascript-language-boundaries.test.mjs` | [MDN Function.bind](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Function/bind); [ECMA-262 Bound Function Exotic Objects](https://tc39.es/ecma262/multipage/ordinary-and-exotic-objects-behaviours.html#sec-bound-function-exotic-objects) | Local tests cover call/partial arguments, `new`, `instanceof`, and an arrow target. The teaching implementation omits native bound-function metadata and exotic details. |
| `Promise.all` consumes sync iterables, resolves empty input, preserves iteration order and rejects on rejection | `javascript.html#javascript-promise-all-contract`; `examples/javascript-promise-all.test.mjs` | [MDN Promise.all](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise/all); [ECMA-262 Promise.all](https://tc39.es/ecma262/multipage/control-abstraction-objects.html#sec-promise.all) | Local Node tests cover `[]`, `[, 7]`, `Set`, rejection identity and reverse completion order. Course uses the native operation as the solution; it no longer teaches a `forEach`-based imitation. |
| Async iterator early exit calls and awaits iterator cleanup | `javascript.html#async-iteration-lab`; `examples/javascript-async-iteration.test.mjs` | [MDN for-await-of](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/for-await...of); [ECMA-262 AsyncIteratorClose](https://tc39.es/ecma262/multipage/abstract-operations.html#sec-asynciteratorclose) | Synthetic local source verifies early `break`, cleanup-before-return, normal exhaustion and consumer failure. No real database cursor, network pagination, browser `ReadableStream`, latency or production resource claim. |
| Async iteration is a sequence protocol, separate from existing request cancellation/typeahead and worker labs | `javascript.html#async-iteration-lab`, alongside existing `#typeahead-http-combobox`, `#worker-buffer-ownership`, `#cleanup-dual-failure` | [ECMA-262 async iterator interface](https://tc39.es/ecma262/multipage/control-abstraction-objects.html#sec-async-iterator-interface) | New fixture does not use `AbortSignal`, workers, DOM, HTTP or timers. It exercises iterator `next`/`return` only. |

## Public outlines and current official references

- [Coursera: Programming with JavaScript](https://www.coursera.org/learn/programming-with-javascript) — beginner language, arrays/objects/functions, paradigms, DOM, testing and project outline.
- [W3Schools: JavaScript syllabus](https://www.w3schools.com/js/js_syllabus.asp) — beginner outcomes and tutorial module outline.
- [MDN JavaScript Guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide) — language guide and reference separation.
- [ECMAScript Language Specification](https://tc39.es/ecma262/) — normative language semantics. Browser DOM, rendering, Fetch and network effects are host/web-platform behavior, not ECMAScript language semantics.

These outlines are breadth references; this patch closes only the specific sparse-map, bound-constructor, `Promise.all` iterable-contract and async-iterator cleanup gaps. It is not a full-course audit or completion approval.

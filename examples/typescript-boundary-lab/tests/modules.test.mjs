import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { moduleLabel } from "../dist/module-demo.js";

test("NodeNext package settings resolve source modules and emitted ESM paths", async () => {
  const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  const tsconfig = JSON.parse(await readFile(new URL("../tsconfig.json", import.meta.url), "utf8"));
  const emitted = await readFile(new URL("../dist/module-demo.js", import.meta.url), "utf8");

  assert.equal(packageJson.type, "module");
  assert.equal(tsconfig.compilerOptions.module, "NodeNext");
  assert.equal(tsconfig.compilerOptions.moduleResolution, "NodeNext");
  assert.match(emitted, /from ["']\.\/class-models\.js["']/);
  assert.equal(moduleLabel({ id: "T-5", title: "Typed module" }), "T-5: Typed module");
});

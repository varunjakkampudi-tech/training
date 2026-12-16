import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../dist/standard/", import.meta.url);
test("declaration emit retains public API and module augmentation contracts", async () => {
  const account = await readFile(new URL("src/account-api.d.ts", root), "utf8");
  const augmentation = await readFile(new URL("src/account-extension.d.ts", root), "utf8");
  const declaredConsumer = await readFile(new URL("type-tests/declarations.contracts.d.ts", root), "utf8");
  assert.match(account, /export declare class AccountDirectory/);
  assert.match(augmentation, /declare module "\.\/account-api\.js"/);
  assert.match(augmentation, /describeTier/);
  assert.match(declaredConsumer, /legacy-widget/);
});

import assert from "node:assert/strict";
import test from "node:test";
import { checkHtml } from "./accessibility-capstone/check.mjs";

test("accessible page passes", () => {
  const html = `<html lang="en"><body><main><label for="e">Email</label><input id="e" type="email"><button>Save</button></main></body></html>`;
  assert.deepEqual(checkHtml(html), { ok: true, issues: [] });
});

test("common failures reported", () => {
  const html = `<html><body><input type="text"><div onclick="go()">Go</div><button></button><a tabindex="3">x</a></body></html>`;
  const r = checkHtml(html);
  assert.equal(r.ok, false);
  assert.ok(r.issues.length >= 5);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const html = readFileSync(new URL("./web-platform-capstone/index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("./web-platform-capstone/styles.css", import.meta.url), "utf8");

test("capstone document structure is semantic and complete", () => {
  assert.match(html, /<!doctype html>/i);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /name="viewport"/);
  assert.equal((html.match(/<h1[ >]/g) || []).length, 1);
  for (const landmark of ["header", "nav", "main", "footer"]) {
    assert.match(html, new RegExp(`<${landmark}[ >]`), landmark);
  }
  assert.match(html, /class="skip" href="#main"/);
});

test("every form control is labelled and named", () => {
  const inputs = [...html.matchAll(/<input[^>]*>/g)].map((m) => m[0]);
  assert.ok(inputs.length >= 4);
  for (const input of inputs) {
    const id = input.match(/id="([^"]+)"/)?.[1];
    assert.ok(id, input);
    assert.match(input, /name="[^"]+"/, input);
    assert.ok(html.includes(`<label for="${id}">`), `label for ${id}`);
  }
  assert.match(html, /type="email"[^>]*autocomplete="email"/);
  assert.match(html, /<button type="submit">/);
});

test("table uses caption and scoped headers", () => {
  assert.match(html, /<caption>/);
  assert.match(html, /<th scope="col">/);
  assert.match(html, /<th scope="row">/);
});

test("css uses modern responsive and accessible techniques", () => {
  for (const needle of [
    "box-sizing: border-box",
    "@layer",
    "prefers-color-scheme",
    "prefers-reduced-motion",
    ":focus-visible",
    "grid-template-columns: repeat(auto-fit",
    "container-type: inline-size",
    "@container",
    "clamp(",
    "@media print",
    ":user-invalid",
  ]) {
    assert.ok(css.includes(needle), needle);
  }
  assert.ok(!css.includes("overflow-x: hidden"), "must not mask overflow");
});

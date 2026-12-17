import assert from "node:assert/strict";
import test from "node:test";
import { buildThemeTokens, contrastRatio, responsiveValue } from "./materialui-capstone/theme-tokens.mjs";

test("contrast ratio black on white is 21", () => {
  assert.ok(Math.abs(contrastRatio("#000000", "#ffffff") - 21) < 0.01);
});

test("theme tokens enforce AA text contrast and spacing scale", () => {
  const theme = buildThemeTokens({ primary: "#0855a0", background: "#ffffff", text: "#14213d" });
  assert.equal(theme.spacing(2), "16px");
  assert.throws(
    () => buildThemeTokens({ primary: "#0855a0", background: "#ffffff", text: "#bbbbbb" }),
    /below WCAG AA/,
  );
});

test("responsive values resolve by breakpoint", () => {
  const bp = { xs: 0, sm: 600, md: 900, lg: 1200, xl: 1536 };
  assert.equal(responsiveValue({ xs: 1, md: 3 }, 500, bp), 1);
  assert.equal(responsiveValue({ xs: 1, md: 3 }, 1000, bp), 3);
});

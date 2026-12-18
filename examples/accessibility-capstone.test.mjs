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

// Valid HTML must not be flagged just because of attribute order,
// quote style, letter case or where the text appears.
const validPages = {
  "unquoted and single-quoted attributes, upper-case tags":
    `<HTML LANG=en><BODY><MAIN><LABEL FOR='e'>Email</LABEL><INPUT ID=e TYPE=EMAIL><BUTTON>Save</BUTTON></MAIN></BODY></HTML>`,
  "spaces around = and > inside a quoted value":
    `<html data-note="a > b" lang = "en-IN"><body><main><label for = 'e'>Email</label><input type = "email" id = "e" title="2 > 1"><button aria-label = 'Save changes'></button></main></body></html>`,
  "implicit label wrapping the input":
    `<html lang="en"><body><main><label>Email <input type="email"></label><button>Save</button></main></body></html>`,
  "aria-labelledby and a role=main landmark":
    `<html lang="en"><body><div role="main"><span id="lbl">Email</span><input type="email" aria-labelledby="lbl"><button aria-labelledby="lbl"></button></div></body></html>`,
  "hidden, submit and image inputs named by type":
    `<html lang="en"><body><main><input type=HIDDEN name=token><input type="submit" value="Save"><input type='image' alt='Search'><button><img src="i.png" alt="Save"></button></main></body></html>`,
  "tabindex 0 and -1, data attributes and text mentioning handlers":
    `<html lang="en"><body><main><div data-onclick="go" data-tabindex="3" title="onclick and tabindex=&quot;3&quot; explained" tabindex="0">Card</div><a href="/x" tabindex='-1'>Skip</a><p>Never write tabindex="3" or &lt;div onclick&gt;.</p><button onclick="save()">Save</button></main></body></html>`,
  "bad markup inside comments and scripts is not real markup":
    `<html lang="en"><body><main><!-- <input type="text"><div onclick="x()"></div> --><script>const s = "<input><button></button>";</script><label for="e">Email</label><input id="e" type="email"><button>Save</button></main></body></html>`,
  "id with characters that are special in patterns":
    `<html lang="en"><body><main><label for="user.email:1">Email</label><input id="user.email:1" type="email"><button>Save</button></main></body></html>`,
};

for (const [name, html] of Object.entries(validPages)) {
  test(`valid HTML not flagged: ${name}`, () => {
    assert.deepEqual(checkHtml(html), { ok: true, issues: [] });
  });
}

test("empty names and placeholder-only inputs are still flagged", () => {
  const html = `<html lang=""><body><main><input type="email" placeholder="Email" aria-label="  "><button aria-label=""></button><button aria-labelledby="missing"></button></main></body></html>`;
  const r = checkHtml(html);
  assert.equal(r.ok, false);
  assert.ok(r.issues.some((i) => i.includes("missing lang")));
  assert.ok(r.issues.some((i) => i.includes("input without label")));
  assert.equal(r.issues.filter((i) => i.includes("button without accessible name")).length, 2);
});

test("positive tabindex is caught in every quote style", () => {
  for (const attr of [`tabindex="2"`, `tabindex='2'`, `tabindex=2`, `TABINDEX = "+2"`]) {
    const html = `<html lang="en"><body><main><a href="/x" ${attr}>x</a></main></body></html>`;
    assert.ok(checkHtml(html).issues.some((i) => i.includes("positive tabindex")), attr);
  }
});

test("landmark or label that only exists in a comment does not count", () => {
  const html = `<html lang="en"><body><!-- <main><label for="e">Email</label> --><input id="e" type="email"></body></html>`;
  const r = checkHtml(html);
  assert.ok(r.issues.some((i) => i.includes("missing main landmark")));
  assert.ok(r.issues.some((i) => i.includes("input without label")));
});

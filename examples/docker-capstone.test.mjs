import assert from "node:assert/strict";
import test from "node:test";
import { lintDockerfile } from "./docker-capstone/lint.mjs";

test("production Dockerfile passes", () => {
  const df = `FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
FROM node:22-alpine
WORKDIR /app
COPY --from=build /app ./
USER node
HEALTHCHECK CMD wget -qO- http://localhost:3000/health || exit 1
CMD ["node","server.js"]`;
  assert.deepEqual(lintDockerfile(df), { ok: true, issues: [] });
});

test("bad Dockerfile flagged", () => {
  const r = lintDockerfile("FROM node:latest\nENV API_SECRET=abc\nCOPY . .\nCMD node app.js");
  assert.equal(r.ok, false);
  assert.ok(r.issues.length >= 4);
});

import { readFileSync } from "node:fs";

const base = `FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
USER node
HEALTHCHECK CMD wget -qO- http://localhost:3000/health || exit 1
CMD ["node","server.js"]`;

test("build secret mount used in place passes", () => {
  const df = base.replace("USER node",
    "RUN --mount=type=secret,id=npmtoken NPM_TOKEN=$(cat /run/secrets/npmtoken) npm ci\nUSER node");
  assert.deepEqual(lintDockerfile(df), { ok: true, issues: [] });
});

test("copying a mounted build secret into the image is flagged", () => {
  for (const run of [
    "RUN --mount=type=secret,id=npmtoken cp /run/secrets/npmtoken ./.npmtoken",
    "RUN --mount=type=secret,id=npmtoken \\\n    cat /run/secrets/npmtoken > ./.npmtoken",
    "RUN --mount=type=secret,id=npmtoken tee ./.npmtoken < /run/secrets/npmtoken",
  ]) {
    const r = lintDockerfile(base.replace("USER node", `${run}\nUSER node`));
    assert.equal(r.ok, false, run);
    assert.ok(r.issues.some((i) => i.includes("mounted build secret")), run);
  }
});

test("secret in ARG without a value is flagged, lookalike names are not", () => {
  const flagged = lintDockerfile(base.replace("USER node", "ARG NPM_TOKEN\nUSER node"));
  assert.ok(flagged.issues.some((i) => i.includes("ENV/ARG")));
  const fine = lintDockerfile(base.replace("USER node", "ENV MONKEY=banana\nUSER node"));
  assert.deepEqual(fine, { ok: true, issues: [] });
});

// The lesson must state the mount guarantee accurately: the mount is
// not persisted, but the build process can still leak the secret, and
// a build secret is not a runtime secret.
test("lesson states the build-secret guarantee without overstating it", () => {
  const lesson = readFileSync(new URL("../docker.html", import.meta.url), "utf8");
  assert.ok(!lesson.includes("never stored in the image"));
  assert.ok(!lesson.includes("leaves no layer trace"));
  assert.ok(!lesson.includes("leave no layer"));
  assert.match(lesson, /does not write\s+#? ?the mount itself into the image layer or history/);
  assert.match(lesson, /could print, copy or send it out/);
  assert.match(lesson, /not available at run time|not a runtime secret/);
});

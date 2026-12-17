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

import test from "node:test";
import assert from "node:assert/strict";
import { errorRatio } from "./gcp-ratio-alignment.mjs";

const point = (revision, count, start = 0, end = 60) => ({ revision, count, start, end });
const sample = {
  revisions: ["stable", "candidate"],
  start: 0,
  end: 60,
  bad: [point("candidate", 2), point("stable", 0)],
  total: [point("stable", 100), point("candidate", 10)],
};

test("join by revision, then divide counts rather than averaging percentages", () => {
  assert.deepEqual(errorRatio(sample), {
    state: "observed", failures: 2, requests: 110, ratio: 2 / 110,
  });
});

test("same revision from an adjacent bucket is not the same population", () => {
  assert.deepEqual(errorRatio({ ...sample, bad: [
    point("candidate", 2, 60, 120), point("stable", 0),
  ] }), { state: "unknown" });
});

test("absent, duplicate or wrongly labeled evidence is not observed zero", () => {
  for (const bad of [
    [point("stable", 0)], [point("stable", 0), point("stable", 0), point("candidate", 2)],
    [point("stable", 0), point("unrelated", 2)], [point("stable", 0), point("candidate", 11)],
  ]) assert.deepEqual(errorRatio({ ...sample, bad }), { state: "unknown" });
});

test("a fully measured zero denominator differs from a measured zero error ratio", () => {
  const zero = [point("stable", 0), point("candidate", 0)];
  assert.deepEqual(errorRatio({ ...sample, bad: zero, total: zero }), { state: "no-traffic" });
  assert.deepEqual(errorRatio({ ...sample, bad: zero }), {
    state: "observed", failures: 0, requests: 110, ratio: 0,
  });
});

import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {dirname, resolve} from 'node:path';

const testDirectory = dirname(fileURLToPath(import.meta.url));
const courseRoot = resolve(testDirectory, '../..');
const courseHtml = readFileSync(resolve(courseRoot, 'react.html'), 'utf8');
const matrix = readFileSync(resolve(courseRoot, 'react-acceptance-matrix.md'), 'utf8');
const start = courseHtml.indexOf('<section id="react-interview-mock"');
const end = courseHtml.indexOf('<!-- INTERVIEW -->', start);
assert.ok(start >= 0 && end > start, 'timed mock section and following interview anchor exist');
const mock = courseHtml.slice(start, end);

test('mock references existing React anchors and fixtures, with keyboard-discoverable closed follow-ups', () => {
  const ids = new Set([...courseHtml.matchAll(/\bid="([^"]+)"/gu)].map(match => match[1]));
  assert.ok(ids.has('react-interview-mock-title'), 'section accessible name target exists');
  const localLinks = [...mock.matchAll(/href="([^"]+)"/gu)].map(match => match[1]);
  assert.ok(localLinks.length >= 10, 'mock should link to the named course sections and local evidence');

  for (const href of localLinks) {
    if (href.startsWith('#')) {
      assert.ok(ids.has(href.slice(1)), `missing course anchor ${href}`);
    } else if (href.startsWith('./')) {
      const filePath = resolve(courseRoot, href.split(/[?#]/u, 1)[0]);
      assert.ok(existsSync(filePath), `missing local fixture ${href}`);
    } else {
      assert.match(href, /^https:\/\//u, `unexpected mock link ${href}`);
    }
  }
  const batchBrowser = readFileSync(resolve(courseRoot, 'examples/react-optimistic/react-batch1.test.mjs'), 'utf8');
  const streamTest = readFileSync(resolve(courseRoot, 'examples/react-optimistic/streaming-ssr.test.mjs'), 'utf8');
  const hydrationTest = readFileSync(resolve(courseRoot, 'examples/react-optimistic/independent-roots.test.mjs'), 'utf8');
  assert.match(batchBrowser, /an obsolete slow Effect response cannot overwrite the newer selection/u);
  assert.match(batchBrowser, /nested Suspense reveals the profile before recommendations and handles rejected work/u);
  assert.match(streamTest, /stream SSR sends shell and Suspense fallback before the held boundary/u);
  assert.match(hydrationTest, /server and browser root prefixes preserve label targets and hydration/u);

  const followups = [...mock.matchAll(/<details class="qa" data-interview-followup="[^"]+"(?! open)>/gu)];
  assert.equal(followups.length, 5, 'five native closed interviewer follow-ups should be available');
  assert.match(mock, /<summary>Follow-up 1/u, 'follow-ups use native keyboard-operable summaries');
  assert.doesNotMatch(mock, /<table\b/u, 'scorecard uses wrapping lists instead of a fixed-width table');

  const minutes = [...mock.matchAll(/<li data-minutes="(\d+)"><time>/gu)].map(match => Number(match[1]));
  assert.deepEqual(minutes, [2, 4, 4, 4, 3, 1]);
  assert.equal(minutes.reduce((sum, value) => sum + value, 0), 18, 'bounded time plan totals 18 minutes');
});

test('scorecard maxima, pass gates, and worked examples add up exactly', () => {
  const rubric = [...mock.matchAll(/<section class="rubric-category" data-rubric-category="([^"]+)" data-max="(\d+)">([\s\S]*?)<\/section>/gu)];
  assert.equal(rubric.length, 5, 'five scoring dimensions should be present');
  let totalMaximum = 0;
  for (const [, category, maxText, body] of rubric) {
    const max = Number(maxText);
    const values = [...body.matchAll(/<li data-points="(\d+)">/gu)].map(match => Number(match[1]));
    assert.equal(max, 4, `${category} maximum`);
    assert.deepEqual(values, [0, 1, 2, 3, 4], `${category} evidence levels`);
    totalMaximum += max;
  }
  assert.equal(totalMaximum, 20);
  assert.match(mock, /at least 15\/20[\s\S]*at least 2\/4 in both React state\/Effect reasoning and async boundary\/error ownership/u);

  const examples = [...mock.matchAll(/<details class="qa" data-score-example="([^"]+)" data-total="(\d+)" data-pass-threshold="(\d+)">([\s\S]*?)<\/details>/gu)];
  assert.equal(examples.length, 2, 'one partial and one passing worked answer');
  const expectedCategories = ['evidence', 'effects', 'boundaries', 'experience', 'verification'];
  const calculated = new Map();
  for (const [, name, totalText, thresholdText, body] of examples) {
    const total = Number(totalText);
    const threshold = Number(thresholdText);
    const points = [...body.matchAll(/<li data-category="([^"]+)" data-earned="(\d+)" data-max="(\d+)">/gu)];
    assert.equal(total, 20);
    assert.equal(threshold, 15);
    assert.equal(points.length, 5, `${name} example category count`);
    assert.deepEqual(points.map(([, category]) => category), expectedCategories, `${name} category order`);
    const score = points.reduce((sum, [, , earnedText, maxText]) => {
      assert.equal(Number(maxText), 4, `${name} category maximum`);
      assert.ok(Number(earnedText) <= Number(maxText), `${name} awarded points stay within the category maximum`);
      return sum + Number(earnedText);
    }, 0);
    assert.match(body, new RegExp(`<strong>${score} \/ 20<\\/strong>`, 'u'), `${name} displayed arithmetic`);
    const summary = body.match(/<summary>([\s\S]*?)<\/summary>/u)?.[1] ?? '';
    assert.match(summary, new RegExp(`score ${score}/20`, 'u'), `${name} collapsed summary score`);
    const earned = new Map(points.map(([, category, earnedText]) => [category, Number(earnedText)]));
    const coreFloorsMet = (earned.get('effects') ?? 0) >= 2 && (earned.get('boundaries') ?? 0) >= 2;
    const passes = score >= threshold && coreFloorsMet;
    assert.match(summary, passes ? /\(passes\)/u : /\(does not pass\)/u, `${name} collapsed summary status`);
    if (!passes) {
      assert.ok(score < threshold || !coreFloorsMet, `${name} must fail the threshold or a required core floor`);
      assert.match(body, /misses the 15-point threshold and the 2-point boundary floor/u,
        `${name} explains why the score does not pass`);
    } else {
      assert.ok(score >= threshold && coreFloorsMet, `${name} meets the threshold and both core floors`);
      assert.match(body, /exceeds 15 and both required core floors/u, `${name} explains passing status`);
    }
    calculated.set(name, {score, coreFloorsMet, passes});
  }
  assert.deepEqual(calculated.get('partial'), {score: 8, coreFloorsMet: false, passes: false});
  assert.deepEqual(calculated.get('strong'), {score: 19, coreFloorsMet: true, passes: true});
  assert.match(mock, /data-category="effects" data-earned="4"[\s\S]*data-category="boundaries" data-earned="4"/u,
    'passing example meets both required core floors');
  assert.match(matrix, /This follow-up adds one original 18-minute troubleshooting round/u);
  assert.match(matrix, /worked 8\/20 and 19\/20 examples/u);
});

test('mock distinguishes client Suspense, local streamed SSR, RSC, hydration, and manual AT limits', () => {
  assert.match(mock, /ordinary Effect does not activate Suspense/u);
  assert.match(mock, /does not hydrate or implement RSC/u);
  assert.match(mock, /manual screen-reader behavior remains unverified/iu);
  assert.match(mock, /not a validated hiring rubric/u);
});

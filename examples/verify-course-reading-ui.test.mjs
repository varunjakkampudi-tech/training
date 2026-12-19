import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const browserModule = process.env.TRAINING_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.TRAINING_PLAYWRIGHT_MODULE)
  : new URL('./mui-settings/node_modules/playwright-core/index.mjs', import.meta.url);
const { chromium } = await import(browserModule.href);
const catalog = JSON.parse(await readFile(new URL('courses.json', root), 'utf8'));
const courses = catalog.sections.flatMap(({ courses }) => courses).filter(({ live }) => live);
assert.equal(courses.length, 34, 'Reassess the tested cohort when the public course set changes');

function launch(options = {}) {
  return chromium.launch({
    ...(process.env.TRAINING_CHROMIUM ? { executablePath: process.env.TRAINING_CHROMIUM } : {}),
    ...options,
  });
}
const lesson = (path) => new URL(path, root).href;

test('all listed courses retain their reading layout in responsive viewport and color-mode pairs',
  { timeout: 300_000 }, async (t) => {
    const browser = await launch();
    try {
      const viewportColorCases = [
        ['none', [320, 360, 390, 430, 768, 834, 900, 901, 1024, 1280, 1440, 1920]],
        ['active', [390, 1280]],
      ];
      const visualCaseCount = viewportColorCases.reduce((total, [, widths]) => total + widths.length, 0);
      for (const [forcedColors, widths] of viewportColorCases) {
        const context = await browser.newContext({ reducedMotion: 'reduce', forcedColors });
        await context.route(/^https?:/u, (route) => route.abort());
        const page = await context.newPage();
        const failures = [];
        for (const { id, href } of courses) {
          const errors = [];
          const onError = (error) => errors.push(error.message);
          page.on('pageerror', onError);
          for (const width of widths) {
            errors.length = 0;
            await page.setViewportSize({ width, height: 850 });
            await page.goto(lesson(href), { waitUntil: 'load' });
            const result = await page.evaluate(() => {
              const viewport = document.documentElement;
              const main = document.querySelector('main');
              const toggle = document.getElementById('menuBtn');
              const drawer = document.getElementById('sidebar');
              const active = toggle && getComputedStyle(toggle).display !== 'none';
              const drawerHandle = active ? toggle.getBoundingClientRect() : null;
              return {
                headings: document.querySelectorAll('h1').length,
                landmarks: document.querySelectorAll('main').length,
                viewportOverflow: viewport.scrollWidth - viewport.clientWidth,
                clipping: [viewport, document.body, main].some(el =>
                  el && ['hidden', 'clip'].includes(getComputedStyle(el).overflowX)),
                motion: getComputedStyle(viewport).scrollBehavior,
                readerOverlapBounds: (() => {
                  const outline = document.querySelector('.reader-outline');
                  const content = document.querySelector('main .content');
                  if (!outline || !content) return null;
                  const a = outline.getBoundingClientRect();
                  const b = content.getBoundingClientRect();
                  return { outlineRight: Math.round(a.right), contentLeft: Math.round(b.left),
                    contentRight: Math.round(b.right), mainLeft: Math.round(document.querySelector('main').getBoundingClientRect().left) };
                })(),
                readerHeaderOverlap: (() => {
                  const header = document.querySelector('.reader-header');
                  const bar = document.querySelector('.reader-bar');
                  if (!header || !bar) return 0;
                  const a = header.getBoundingClientRect();
                  const b = bar.getBoundingClientRect();
                  return a.bottom > b.top + 1 && a.top < b.bottom - 1
                    ? Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
                    : 0;
                })(),
                readerOverlap: (() => {
                  if (!document.body.classList.contains('reading-course')) return 0;
                  const outline = document.querySelector('.reader-outline');
                  if (!outline || innerWidth <= 900 || getComputedStyle(outline).display === 'none') return 0;
                  const content = document.querySelector('main .content');
                  if (!content) return 0;
                  const a = outline.getBoundingClientRect();
                  const b = content.getBoundingClientRect();
                  return a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1
                    ? Math.min(a.right, b.right) - Math.max(a.left, b.left)
                    : 0;
                })(),
                overflowSources: viewport.scrollWidth > viewport.clientWidth + 1
                  ? [...document.querySelectorAll('body *')].map(el => ({ el, bounds: el.getBoundingClientRect() }))
                    .filter(({ bounds }) => bounds.right > viewport.clientWidth + 1)
                    .sort((a, b) => b.bounds.right - a.bounds.right).slice(0, 6)
                    .map(({ el, bounds }) => ({ tag: el.tagName, id: el.id, className: String(el.className).slice(0, 60),
                      right: Math.round(bounds.right), width: Math.round(bounds.width),
                      scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, overflowX: getComputedStyle(el).overflowX }))
                  : [],
                readerToggleMissing: innerWidth <= 1100 && document.body.classList.contains('reading-course') && (() => {
                  const button = document.querySelector('.reader-header button[aria-controls="lesson-outline"]');
                  if (!button || getComputedStyle(button).display === 'none') return true;
                  const bounds = button.getBoundingClientRect();
                  return bounds.width < 44 || bounds.height < 44;
                })(),
                forced: matchMedia('(forced-colors: active)').matches,
                brokenDrawer: !!active && (getComputedStyle(drawer).visibility !== 'hidden' ||
                  toggle.getAttribute('aria-expanded') !== 'false' || drawerHandle.height < 44),
              };
            });
            if (result.headings !== 1 || result.landmarks !== 1 || result.viewportOverflow > 1 ||
              result.clipping || result.motion !== 'auto' || result.brokenDrawer ||
              result.readerOverlap > 1 || result.readerHeaderOverlap > 1 || result.readerToggleMissing ||
              result.forced !== (forcedColors === 'active') || errors.length) {
              failures.push({ id, width, forcedColors, result, errors });
            }
          }
          page.off('pageerror', onError);
        }
        assert.deepEqual(failures, []);
        await context.close();
      }
      t.diagnostic(browser.version() + `: ${courses.length} courses × ${visualCaseCount} viewport/color-mode cases, ${courses.length * visualCaseCount} loads.`);
    } finally {
      await browser.close();
    }
  });


test('shared reader lesson toggle opens and closes by keyboard on compact layouts',
  { timeout: 20_000 }, async () => {
    const browser = await launch();
    try {
      const context = await browser.newContext({ viewport: { width: 768, height: 850 }, reducedMotion: 'reduce' });
      await context.route(/^https?:/u, (route) => route.abort());
      const page = await context.newPage();
      await page.goto(lesson(courses[0].href), { waitUntil: 'load' });
      const toggle = page.locator('.reader-header button[aria-controls="lesson-outline"]');
      for (const width of [1024, 901, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 850 });
        await toggle.focus();
        assert.ok(await toggle.evaluate((el) => {
          const bounds = el.getBoundingClientRect();
          return getComputedStyle(el).display !== 'none' && bounds.width >= 44 && bounds.height >= 44;
        }), width + 'px: lesson toggle must be visible and have a 44px target');
        await page.keyboard.press('Enter');
        assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
        assert.ok(await page.locator('.reader-outline').evaluate((el) => el.classList.contains('reader-open')));
        await page.keyboard.press('Escape');
        assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
        assert.equal(await page.evaluate(() => document.activeElement.matches('.reader-header button[aria-controls="lesson-outline"]')), true);
      }
      await context.close();
    } finally {
      await browser.close();
    }
  });

test('all listed course headings reflow with Chromium’s doubled default text',
  { timeout: 90_000 }, async (t) => {
    // Chromium defaults to 16px. Test a larger browser font preference, not page zoom.
    const browser = await launch({ args: ['--blink-settings=defaultFontSize=32'] });
    try {
      const context = await browser.newContext({
        javaScriptEnabled: false, reducedMotion: 'reduce', offline: true,
      });
      await context.route(/^https?:/u, (route) => route.abort());
      const page = await context.newPage();
      const failures = [];
      for (const { id, href } of courses) {
        for (const width of [320, 1280]) {
          await page.setViewportSize({ width, height: 850 });
          const url = new URL(lesson(href));
          // A distinct query forces navigation even when a guide has set a fragment.
          url.searchParams.set('text-size-case', String(width));
          await page.goto(url.href, { waitUntil: 'domcontentloaded' });
          await page.waitForFunction(() => [...document.styleSheets].some(sheet => {
            try { return new URL(sheet.href).pathname.endsWith('/lesson-reflow.css'); }
            catch { return false; }
          }), null, { timeout: 5_000 });
          const result = await page.evaluate(() => {
            const root = document.documentElement;
            const heading = document.querySelector('h1');
            return {
              font: parseFloat(getComputedStyle(root).fontSize),
              pageOverflow: root.scrollWidth - root.clientWidth,
              headingOverflow: heading.scrollWidth - heading.clientWidth,
              contentOverflow: (() => {
                const content = document.querySelector('main .content');
                if (!content) return [];
                const edge = content.getBoundingClientRect().right;
                return [...content.querySelectorAll('*')].map(el => ({ el, box: el.getBoundingClientRect() }))
                  .filter(({ el, box }) => box.right > edge + 1 && ![...function* () {
                    for (let p = el.parentElement; p && p !== content; p = p.parentElement) yield p;
                  }()].some(p => ['auto','scroll'].includes(getComputedStyle(p).overflowX) &&
                    p.getBoundingClientRect().right <= edge + 1))
                  .sort((a, b) => b.box.right - a.box.right).slice(0, 6)
                  .map(({ el, box }) => ({ tag: el.tagName, id: el.id, className: String(el.className).slice(0, 50), text: el.textContent.trim().replace(/\\s+/gu, ' ').slice(0, 90),
                    right: Math.round(box.right), width: Math.round(box.width) }));
              })(),
              contentChildren: [...(document.querySelector('main .content')?.children || [])]
                .filter(el => el.scrollWidth > el.clientWidth + 1)
                .map(el => ({ tag: el.tagName, id: el.id, className: String(el.className).slice(0, 50),
                  width: el.clientWidth, scrollWidth: el.scrollWidth, right: Math.round(el.getBoundingClientRect().right) })),
              overflowSources: root.scrollWidth > root.clientWidth + 1
                ? [...document.querySelectorAll('body *')].map(el => ({ el, bounds: el.getBoundingClientRect() }))
                  .filter(({ bounds }) => bounds.right > root.clientWidth + 1)
                  .sort((a, b) => b.bounds.right - a.bounds.right).slice(0, 8)
                  .map(({ el, bounds }) => ({ tag: el.tagName, id: el.id,
                    className: String(el.className).slice(0, 60), right: Math.round(bounds.right),
                    width: Math.round(bounds.width), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
                    overflowX: getComputedStyle(el).overflowX,
                    parents: (() => { const out = []; let parent = el.parentElement; while (parent && out.length < 5) {
                      const box = parent.getBoundingClientRect(); const css = getComputedStyle(parent);
                      out.push({ tag: parent.tagName, id: parent.id, className: String(parent.className).slice(0, 50),
                        right: Math.round(box.right), width: Math.round(box.width), overflowX: css.overflowX,
                        scrollWidth: parent.scrollWidth, clientWidth: parent.clientWidth }); parent = parent.parentElement;
                    } return out; })() })) : [],
            };
          });
          if (result.font < 32 || result.pageOverflow > 1 || result.headingOverflow > 1) {
            failures.push({ id, width, ...result });
          }
        }
      }
      assert.deepEqual(failures, []);
      t.diagnostic(browser.version() + `: ${courses.length * 2} root-font/viewport cases.`);
    } finally {
      await browser.close();
    }
  });

test('mobile keyboard navigation, scroll areas and quiz disclosure stay usable',
  { timeout: 45_000 }, async () => {
    const browser = await launch();
    try {
      const context = await browser.newContext({ viewport: { width: 320, height: 840 }, reducedMotion: 'reduce' });
      await context.route(/^https?:/u, (route) => route.abort());
      await context.route('**/course-reader.js*', route => route.abort());
      const page = await context.newPage();

      await page.goto(lesson('javascript.html'));
      const toggle = page.locator('#menuBtn');
      await page.emulateMedia({ forcedColors: 'active' });
      await toggle.focus();
      assert.ok(await toggle.evaluate(el => {
        const style = getComputedStyle(el);
        return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2;
      }));
      await page.emulateMedia({ forcedColors: 'none' });
      await toggle.focus();
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => !!document.activeElement.closest('#sidebar')), false);
      await toggle.focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.getElementById('menuBtn').getAttribute('aria-expanded') === 'true');
      const scope = page.locator('#sidebar a[href="#scope"]');
      await scope.focus();
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'menuBtn');
      await page.waitForFunction(() => document.getElementById('menuBtn').getAttribute('aria-expanded') === 'false');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.getElementById('menuBtn').getAttribute('aria-expanded') === 'true');
      await scope.focus();
      assert.equal(await scope.evaluate(el => document.activeElement === el), true);
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.activeElement.id === 'scope');
      assert.match(page.url(), /#scope$/);
      assert.ok(await page.locator('#scope').evaluate((el) => el.getBoundingClientRect().top >= 65));
      await page.setViewportSize({ width: 1280, height: 840 });
      await scope.focus();
      assert.ok(await scope.evaluate(el => el === document.activeElement));
      await page.setViewportSize({ width: 320, height: 840 });
      await page.waitForFunction(() => document.activeElement.id === 'menuBtn');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false');

      async function checkScroll(selector) {
        const region = page.locator(selector);
        const i = await region.evaluateAll((nodes) =>
          nodes.findIndex(el => el.scrollWidth > el.clientWidth + 3 &&
            ['auto', 'scroll'].includes(getComputedStyle(el).overflowX) && el.tabIndex === 0));
        assert.ok(i >= 0, 'expected a keyboard-focusable scroll area: ' + selector);
        const box = region.nth(i);
        await box.scrollIntoViewIfNeeded();
        await box.focus();
        assert.ok(await box.evaluate(el => el === document.activeElement));
        await page.keyboard.press('ArrowRight');
        await page.waitForFunction(() => document.activeElement.scrollLeft > 0);
        assert.equal(await page.evaluate(() => scrollX), 0);
        assert.ok(await box.evaluate((el) => getComputedStyle(el).outlineStyle === 'solid'));
      }

      await page.goto(lesson('frontend-system-design.html'));
      await checkScroll('main .lesson-table-scroll');
      await page.goto(lesson('observability-sre.html'));
      await page.waitForFunction(() => [...document.querySelectorAll('main pre')].some((el) =>
        el.scrollWidth > el.clientWidth + 3 && el.tabIndex === 0));
      await checkScroll('main pre');
      await page.goto(lesson('backend-system-design.html'));
      await page.waitForFunction(() => [...document.querySelectorAll('main .diagram')].some((el) =>
        el.scrollWidth > el.clientWidth + 3 && el.tabIndex === 0));
      await checkScroll('main .diagram');

      await page.setViewportSize({ width: 1280, height: 840 });
      await page.goto(lesson('javascript.html'));
      assert.ok(await page.evaluate(() => {
        const paragraph = document.querySelector('#intro p');
        const parent = paragraph.closest('section');
        return parseFloat(getComputedStyle(paragraph).maxInlineSize) > 0 &&
          paragraph.getBoundingClientRect().width <= 72 * parseFloat(getComputedStyle(paragraph).fontSize) + 1;
      }));
      await page.goto(lesson('interview-practice.html'));
      const quiz = page.locator('main details').first();
      const summary = quiz.locator('summary');
      await summary.focus();
      await page.keyboard.press('Enter');
      assert.equal(await quiz.evaluate((el) => el.open), true);
      await page.keyboard.press('Enter');
      assert.equal(await quiz.evaluate((el) => el.open), false);
      await context.close();
    } finally {
      await browser.close();
    }
  });

test('AI course skip link, diagrams and interview answers are keyboard usable',
  { timeout: 20_000 }, async () => {
    const browser = await launch();
    try {
      const context = await browser.newContext({ viewport: { width: 320, height: 850 }, reducedMotion: 'reduce' });
      await context.route(/^https?:/u, (route) => route.abort());
      await context.route('**/course-reader.js*', route => route.abort());
      const page = await context.newPage();
      await page.goto(lesson('./ai-engineering.html'), { waitUntil: 'load' });
      await page.keyboard.press('Tab');
      assert.equal(await page.locator(':focus').textContent(), 'Skip to main content');
      await page.keyboard.press('Enter');
      assert.equal(await page.locator(':focus').getAttribute('id'), 'main');
      const diagram = page.locator('figure pre').first();
      assert.equal(await diagram.getAttribute('tabindex'), '0');
      assert.ok(await diagram.evaluate((el) => el.scrollWidth > el.clientWidth));
      await diagram.focus();
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() => document.activeElement.scrollLeft > 0);
      assert.equal(await page.evaluate(() => window.scrollX), 0);
      const question = page.locator('details summary').first();
      await question.focus();
      await page.keyboard.press('Space');
      assert.equal(await question.evaluate((el) => el.parentElement.open), true);
      await page.keyboard.press('Space');
      assert.equal(await question.evaluate((el) => el.parentElement.open), false);
    } finally {
      await browser.close();
    }
  });

test('script-disabled lessons retain their original topic links on compact screens',
  { timeout: 60_000 }, async (t) => {
    const browser = await launch();
    try {
      const context = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width: 320, height: 420 },
        reducedMotion: 'reduce',
      });
      await context.route(/^https?:/u, (route) => route.abort());
      const page = await context.newPage();
      const failures = [];
      let guides = 0;

      for (const { id, href } of courses) {
        await page.goto(lesson(href));
        const drawer = page.locator('#sidebar');
        if (await drawer.count() === 0) continue;
        guides++;
        const result = await page.evaluate(() => {
          const aside = document.getElementById('sidebar');
          const handle = document.getElementById('menuBtn');
          const filter = aside.querySelector('.search');
          const topics = aside.querySelectorAll('a[href^="#"]');
          const first = topics[0]?.getBoundingClientRect();
          const last = topics[topics.length - 1];
          const bounds = aside.getBoundingClientRect();
          return {
            scriptOff: matchMedia('(scripting: none)').matches,
            visible: getComputedStyle(aside).visibility === 'visible',
            nonOverlay: getComputedStyle(aside).position === 'static',
            noDrawerButton: getComputedStyle(handle).display === 'none',
            noFilter: !filter || getComputedStyle(filter).display === 'none',
            bounded: bounds.height <= innerHeight * .4,
            firstTopicVisible: !!first && first.height > 0 && first.bottom <= bounds.bottom,
            noHorizontalOverflow: document.documentElement.scrollWidth <= innerWidth + 1,
            overflowSources: document.documentElement.scrollWidth > innerWidth + 1
              ? [...document.querySelectorAll('body *')].map(el => ({ el, bounds: el.getBoundingClientRect() }))
                .filter(({ bounds }) => bounds.right > innerWidth + 1)
                .sort((a, b) => b.bounds.right - a.bounds.right).slice(0, 6)
                .map(({ el, bounds }) => ({ tag: el.tagName, id: el.id, className: String(el.className).slice(0, 60),
                  right: Math.round(bounds.right), width: Math.round(bounds.width), scrollWidth: el.scrollWidth,
                  clientWidth: el.clientWidth, overflowX: getComputedStyle(el).overflowX,
                  parents: (() => { const out = []; let parent = el.parentElement; while (parent && out.length < 5) {
                    const box = parent.getBoundingClientRect(); const css = getComputedStyle(parent);
                    out.push({ tag: parent.tagName, id: parent.id, className: String(parent.className).slice(0, 50),
                      right: Math.round(box.right), width: Math.round(box.width), overflowX: css.overflowX,
                      scrollWidth: parent.scrollWidth, clientWidth: parent.clientWidth }); parent = parent.parentElement;
                  } return out; })() })) : [],
            contentOverflow: (() => {
              const content = document.querySelector('main .content');
              if (!content) return [];
              const edge = content.getBoundingClientRect().right;
              return [...content.querySelectorAll('*')].map(el => ({ el, box: el.getBoundingClientRect() }))
                .filter(({ el, box }) => box.right > edge + 1 && ![...function* () {
                  for (let p = el.parentElement; p && p !== content; p = p.parentElement) yield p;
                }()].some(p => ['auto','scroll'].includes(getComputedStyle(p).overflowX) &&
                  p.getBoundingClientRect().right <= edge + 1))
                .sort((a, b) => b.box.right - a.box.right).slice(0, 6)
                .map(({ el, box }) => ({ tag: el.tagName, id: el.id, className: String(el.className).slice(0, 50),
                  right: Math.round(box.right), width: Math.round(box.width) }));
            })(),
            contentChildren: [...(document.querySelector('main .content')?.children || [])]
              .filter(el => el.scrollWidth > el.clientWidth + 1)
              .map(el => ({ tag: el.tagName, id: el.id, className: String(el.className).slice(0, 50),
                width: el.clientWidth, scrollWidth: el.scrollWidth, right: Math.round(el.getBoundingClientRect().right) })),
            topic: last?.getAttribute('href'),
          };
        });
        const { topic, ...conditions } = result;
        if (!topic || !Object.values(conditions).every(Boolean)) {
          failures.push({ id, ...result });
          continue;
        }

        const link = drawer.locator('a[href^="#"]').last();
        await link.focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction((fragment) => location.hash === fragment, topic, { timeout: 5_000 });
        if (new URL(page.url()).hash !== topic || !(await page.evaluate((fragment) => {
          const target = document.getElementById(fragment.slice(1));
          const bounds = target?.getBoundingClientRect();
          return !!bounds && bounds.top < innerHeight && bounds.bottom > 0;
        }, topic))) {
          failures.push({ id, topic, reached: page.url() });
        }
      }

      assert.equal(guides, 19, 'Reassess the affected sidebar cohort when guides change');
      assert.deepEqual(failures, []);
      t.diagnostic(browser.version() + ': native fragment navigation on all 19 listed sidebar guides at 320 × 420.');
      await context.close();
    } finally {
      await browser.close();
    }
  });

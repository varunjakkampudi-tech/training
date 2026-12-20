import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from "node:url";

const browserModule = process.env.TRAINING_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.TRAINING_PLAYWRIGHT_MODULE)
  : new URL("./mui-settings/node_modules/playwright-core/index.mjs", import.meta.url);
const {chromium, firefox, webkit} = await import(browserModule.href);

const available = {chromium, firefox, webkit};
const engine = process.env.TRAINING_ENGINE ?? 'chromium';
assert.ok(Object.hasOwn(available,engine), 'TRAINING_ENGINE must be chromium, firefox or webkit');
assert.ok(!process.env.TRAINING_CHROMIUM || engine === 'chromium',
  'TRAINING_CHROMIUM is only supported for the chromium engine');

const root = new URL('../',import.meta.url);
const catalog = JSON.parse(await readFile(new URL('courses.json',root),'utf8'));
const courses = catalog.sections.flatMap(section => section.courses).filter(course => course.live);
assert.equal(courses.length,34,'Reassess the measured cohort if the catalog changes');
assert.equal(new Set(courses.map(course => course.id)).size,courses.length,'Course IDs must be unique');
assert.equal(new Set(courses.map(course => course.href)).size,courses.length,'Course URLs must be unique');
for (const {href} of courses) assert.match(href,/^\.\/[a-z0-9-]+\.html$/u,'Expected a flat local lesson URL');

test('all listed guides reflow without page overflow and retain usable local scroll',
  {timeout:150000}, async (t) => {
    const browser = await available[engine].launch({
      ...(process.env.TRAINING_CHROMIUM ? {executablePath:process.env.TRAINING_CHROMIUM} : {}),
      ...(engine === 'chromium' ? {chromiumSandbox:false} : {}),
    });
    try {
      const context = await browser.newContext({javaScriptEnabled:false, viewport:{width:320,height:800},
        reducedMotion:'reduce'});
      // This is an offline audit of the published source files, not an external font/site probe.
      await context.route(/^https?:/u,route => route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      const problems = [];
      for (const {id,href} of courses) {
        await page.setViewportSize({width:320,height:800});
        await page.goto(new URL(href,root).href,{waitUntil:'load'});
        const info = await page.evaluate(() => {
          const scrollers = [...document.querySelectorAll('.lesson-table-scroll')];
          return {
            h1:document.querySelectorAll('h1').length,
            main:document.querySelectorAll('main').length,
            style:[...document.styleSheets].some(sheet => {
              try { return new URL(sheet.href).pathname.endsWith('/lesson-reflow.css'); }
              catch { return false; }
            }),
            tableCount:document.querySelectorAll('main table').length,
            wrappers:[...document.querySelectorAll('main table')].filter(table => {
              const region = table.closest('.lesson-table-scroll, .table-scroll, [role="region"][tabindex]') || table;
              const style = getComputedStyle(region);
              return ['auto','scroll'].includes(style.overflowX) &&
                region.getBoundingClientRect().width <= document.querySelector('main').getBoundingClientRect().width + 1;
            }).length,
            clipped:[document.documentElement,document.body,document.querySelector('main')].some(el =>
              el && ['hidden','clip'].includes(getComputedStyle(el).overflowX)),
          };
        });
        if (!info.style || info.h1 !== 1 || info.main !== 1 || info.clipped ||
            info.tableCount !== info.wrappers) problems.push({id,info});
        for (const width of [320,1280]) {
          await page.setViewportSize({width,height:800});
          const excess = await page.evaluate(() => document.documentElement.scrollWidth -
            document.documentElement.clientWidth);
          if (excess > 1) problems.push({id,width,excess});
        }
      }
      assert.deepEqual(problems,[]);
      await page.setViewportSize({width:320,height:800});
      await page.goto(new URL('frontend-system-design.html',root).href,{waitUntil:'load'});
      const scrollable = page.locator('.lesson-table-scroll');
      const index = await scrollable.evaluateAll(nodes => nodes.findIndex(el => el.scrollWidth > el.clientWidth + 2));
      assert.ok(index >= 0,'Expected a wide semantic table');
      const tableRegion = scrollable.nth(index);
      assert.equal(await tableRegion.getByRole('table').count(),1);
      assert.equal(await tableRegion.getAttribute('tabindex'),'0');
      await tableRegion.scrollIntoViewIfNeeded();
      await tableRegion.focus();
      assert.ok(await tableRegion.evaluate(el => document.activeElement === el));
      await page.keyboard.press('ArrowRight');
      const until = performance.now()+1500;
      let shifted = 0;
      while (!shifted && performance.now() < until) {
        shifted = await tableRegion.evaluate(el => el.scrollLeft);
        if (!shifted) await wait(30);
      }
      assert.ok(shifted > 0,'ArrowRight should scroll the focused table region');
      assert.equal(await page.evaluate(() => window.scrollX),0);
      assert.ok(await tableRegion.evaluate(el => {
        const style = getComputedStyle(el);
        return style.outlineStyle === 'solid' && Number.parseFloat(style.outlineWidth) > 0 &&
          el.getAttribute('aria-label')?.trim().length > 0;
      }), 'The focused scroll region should be visible and named');
      await page.goto(new URL('observability-sre.html',root).href,{waitUntil:'load'});
      const code = page.locator('pre').filter({hasText:'docker pull'}).first();
      assert.ok(await code.evaluate(el => el.scrollWidth > el.clientWidth + 2 &&
        ['auto','scroll'].includes(getComputedStyle(el).overflowX)));
      // A real failure control in the disposable browser; original course sources stay untouched.
      // Removing lesson-reflow.css alone no longer creates page overflow in any
      // engine, because course-reader.css and ui-standard.css also constrain
      // pre/table width. So make the overflow deliberate and measurable: inject
      // a known 1000px-wide probe, prove the same scrollWidth measurement used
      // above reports it, then remove the probe and prove the page returns to
      // its pre-probe excess. This behaves identically in Chromium, Firefox
      // and WebKit instead of depending on incidental unstyled overflow.
      const control = await page.evaluate(() => {
        document.querySelector('link[href="./lesson-reflow.css"]')?.remove();
        const excess = () => document.documentElement.scrollWidth -
          document.documentElement.clientWidth;
        const baselineExcess = excess();
        const probe = document.createElement('div');
        probe.id = 'reflow-overflow-control';
        probe.setAttribute('aria-hidden', 'true');
        probe.style.cssText = 'width:1000px;max-width:none;height:1px;flex:none;';
        document.body.append(probe);
        const measured = {
          baselineExcess,
          clientWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
          probeWidth: probe.getBoundingClientRect().width,
        };
        probe.remove();
        measured.restoredExcess = excess();
        return measured;
      });
      assert.ok(control.probeWidth >= 1000,
        'Control probe must keep its deliberate 1000px width: ' + JSON.stringify(control));
      assert.ok(control.scrollWidth > control.clientWidth + 100 &&
        control.scrollWidth - control.clientWidth > control.baselineExcess + 100,
        'Control must demonstrate true page overflow: ' + JSON.stringify(control));
      assert.ok(Math.abs(control.restoredExcess - control.baselineExcess) <= 1,
        'Removing the control probe must restore the baseline excess: ' +
        JSON.stringify(control));
      const enhanced = await browser.newContext({viewport:{width:320,height:800},reducedMotion:'reduce'});
      try {
        await enhanced.route(/^https?:/u,route => route.abort());
        const withJs = await enhanced.newPage();
        withJs.setDefaultTimeout(12000);
        const errors = [];
        withJs.on('pageerror', error => errors.push(error.message));
        for (const {id,href} of courses) {
          await withJs.goto(new URL(href,root).href,{waitUntil:'load'});
          assert.ok(await withJs.evaluate(() => document.documentElement.scrollWidth <=
            document.documentElement.clientWidth + 1), id + ': overflow with JavaScript enabled');
        }
        assert.deepEqual(errors,[]);
      } finally {
        await enhanced.close();
      }
      t.diagnostic(engine + ' ' + browser.version() + ': ' + courses.length +
        ' listed lessons, 320/1280 CSS px JS disabled, 320px JS enabled, named/focused semantic table keyboard scroll, deliberate 1000px overflow control.');
    } finally {
      await browser.close();
    }
  });

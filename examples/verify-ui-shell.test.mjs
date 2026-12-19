import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const browserModule = process.env.TRAINING_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.TRAINING_PLAYWRIGHT_MODULE)
  : new URL('./mui-settings/node_modules/playwright-core/index.mjs', import.meta.url);
const { chromium } = await import(browserModule.href);
const route = (file) => new URL(file, root).href;
const hubRoutes = ['index.html', 'learning-path.html', 'practice.html', 'interview-practice.html', 'syllabus-audit.html'];
const widths = [1440, 768, 720, 390, 320];

test('reference LMS shell reflows across home, path, practice, interview and syllabus audit',
  { timeout: 180_000 }, async (t) => {
    const browser = await chromium.launch({
      ...(process.env.TRAINING_CHROMIUM ? { executablePath: process.env.TRAINING_CHROMIUM } : {}),
    });
    const failures = [];
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      page.on('pageerror', error => failures.push({ type: 'pageerror', message: String(error) }));
      page.on('console', message => {
        if (message.type() === 'error') failures.push({ type: 'console', message: message.text() });
      });
      for (const file of hubRoutes) {
        for (const width of widths) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(route(file), { waitUntil: 'load' });
          await page.waitForFunction(() => document.body.classList.contains('ui-app') &&
            !!document.querySelector('#ui-bottom-nav'), null, { timeout: 5000 });
          const state = await page.evaluate(() => {
            const rect = element => {
              const r = element?.getBoundingClientRect();
              return r ? { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right),
                bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) } : null;
            };
            const sidebar = document.querySelector('#ui-sidebar');
            const bottom = document.querySelector('#ui-bottom-nav');
            const main = document.querySelector('main');
            const header = document.querySelector('body > header');
            const metrics = [...document.querySelectorAll('.ui-stat strong')].map(node => node.textContent);
            return {
              width: innerWidth,
              documentWidth: document.documentElement.scrollWidth,
              clientWidth: document.documentElement.clientWidth,
              overflowing: [...document.querySelectorAll('body *')].map(element => {
                const r = element.getBoundingClientRect();
                const style = getComputedStyle(element);
                return { tag: element.tagName.toLowerCase(), id: element.id, className: typeof element.className === 'string' ? element.className.slice(0, 60) : '',
                  left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), overflowX: style.overflowX };
              }).filter(item => item.right > innerWidth + 1 && item.left < innerWidth).sort((a, b) => b.right - a.right).slice(0, 6),
              main: rect(main),
              header: rect(header),
              sidebar: { ...rect(sidebar), display: getComputedStyle(sidebar).display },
              bottom: { ...rect(bottom), display: getComputedStyle(bottom).display },
              mainHeadings: document.querySelectorAll('body > header h1, main h1').length,
              sidebarLinks: [...document.querySelectorAll('#ui-sidebar-nav a')].map(link => ({
                label: link.textContent.trim(), hasIcon: !!link.querySelector('svg')
              })),
              metrics,
              cards: document.querySelectorAll('#sections .card').length,
              bodyBottomPadding: parseFloat(getComputedStyle(document.body).paddingBottom)
            };
          });
          const prefix = file + ' at ' + width + 'px';
          assert.equal(state.documentWidth <= state.clientWidth + 1, true, prefix + ': no page-wide horizontal overflow; offenders=' + JSON.stringify(state.overflowing));
          assert.equal(state.mainHeadings, 1, prefix + ': one main heading');
          assert.equal(state.sidebarLinks.length, 6, prefix + ': all six navigation destinations are present');
          assert.equal(state.sidebarLinks.every(link => link.hasIcon && !/undefined/i.test(link.label)), true,
            prefix + ': every navigation destination has a valid icon and label');
          if (width > 900) {
            assert.equal(state.sidebar.display !== 'none', true, prefix + ': desktop navigation rail is visible');
            assert.equal(state.sidebar.width, 256, prefix + ': navigation rail matches the reference width');
            assert.equal(state.main.left >= state.sidebar.right - 1, true, prefix + ': main content clears the rail');
          } else {
            assert.equal(state.sidebar.display, 'none', prefix + ': navigation rail collapses on compact screens');
            assert.equal(state.bottom.display !== 'none', true, prefix + ': mobile navigation is visible');
            assert.equal(state.bodyBottomPadding >= state.bottom.height - 1, true, prefix + ': mobile navigation does not cover page content');
          }
          if (file === 'index.html') {
            assert.equal(state.metrics[0], '34', prefix + ': course total comes from the live catalog');
            assert.equal(state.metrics[1], '8', prefix + ': subject-area total comes from the live catalog');
            assert.equal(state.metrics[2].replace(/[,.]/g, ''), '1062', prefix + ': lesson total comes from the live catalog');
            assert.equal(state.metrics[3], '28h', prefix + ': reading-time estimate comes from the live catalog');
            assert.equal(state.cards, 34, prefix + ': all course cards are present');
          }
        }
      }
      assert.deepEqual(failures, [], 'hub pages should not emit browser errors');
      t.diagnostic('5 hub routes × 4 reference viewport widths; 20 rendered layouts checked.');
    } finally {
      await browser.close();
    }
  });

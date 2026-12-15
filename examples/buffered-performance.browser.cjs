const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

test('buffered observation restores a measure emitted before instrumentation loads', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><title>Local user timing exercise</title>');
    const result = await page.evaluate(async () => {
      performance.mark('route:start');
      performance.measure('route:early', 'route:start');
      const observe = (buffered) => new Promise((resolve, reject) => {
        const entries = [];
        const observer = new PerformanceObserver(list => {
          entries.push(...list.getEntries().map(entry => entry.name));
          if (!entries.includes('route:late')) return;
          clearTimeout(timeout);
          observer.disconnect();
          resolve(entries);
        });
        const timeout = setTimeout(() => {
          observer.disconnect();
          reject(new Error('No final measure delivered'));
        }, 3000);
        observer.observe({ type: 'measure', buffered });
      });
      const buffered = observe(true);
      const liveOnly = observe(false);
      performance.measure('route:late', 'route:start');
      const reports = await Promise.all([buffered, liveOnly]);
      performance.clearMarks('route:start');
      for (const name of ['route:early', 'route:late']) performance.clearMeasures(name);
      return { reports, remaining: performance.getEntriesByType('measure').length };
    });
    assert.deepEqual(result, {
      reports: [['route:early', 'route:late'], ['route:late']],
      remaining: 0
    });
  } finally { await browser.close(); }
});

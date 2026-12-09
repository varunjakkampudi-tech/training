import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { contrast } from './contrast.mjs';
import { startLab } from './serve.mjs';

const MIN_NON_TEXT = 3;
const lab = await startLab();
try {
  const browser = await chromium.launch({
    ...(process.env.TRAINING_CHROME ? { executablePath: process.env.TRAINING_CHROME } : { channel: 'chrome' }),
    chromiumSandbox: true,
  });
  try {
    for (const width of [320, 900]) {
      // These probes intentionally use physical 1x samples of this fixture.
      const context = await browser.newContext({
        viewport: { width, height: 720 }, deviceScaleFactor: 1, reducedMotion: 'reduce',
      });
      await context.route('**/*', route =>
        route.request().url().startsWith(lab.url) ? route.continue() : route.abort());
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(5000);
      await page.goto(new URL('#mode=dark', lab.url).href);
      const edit = page.getByRole('button', { name: 'Edit display name' });
      await edit.waitFor();
      const measurements = [];
      const focus = locator => locator.evaluate(el => document.activeElement === el);
      const field = () => page.locator('.MuiOutlinedInput-root');
      const outline = () => page.locator('.MuiOutlinedInput-notchedOutline');

      async function pixels(locator, offsets) {
        const box = await locator.boundingBox();
        assert.ok(box, 'expected visible measurable component');
        const x = Math.round(box.x), y = Math.round(box.y + box.height / 2);
        const png = await page.screenshot({ animations: 'disabled', scale: 'css' });
        return page.evaluate(async ({ png, points }) => {
          const image = await createImageBitmap(new Blob(
            [Uint8Array.from(atob(png), char => char.charCodeAt(0))], { type: 'image/png' },
          ));
          try {
            const canvas = document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = image.height;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(image, 0, 0);
            return points.map(([px, py]) => {
              if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) {
                throw new Error('Probe outside screenshot');
              }
              const [r, g, b, a] = ctx.getImageData(px, py, 1, 1).data;
              if (a !== 255) throw new Error('Expected composited opaque sample');
              return 'rgb(' + [r,g,b].join(', ') + ')';
            });
          } finally {
            image.close();
          }
        }, { png: png.toString('base64'), points: offsets.map(dx => [x + dx, y]) });
      }

      function passes(label, foreground, adjacent) {
        const value = contrast(foreground, [adjacent]);
        assert.ok(value >= MIN_NON_TEXT, label + ': ' + value.toFixed(3) + ':1');
        measurements.push(label + '=' + value.toFixed(2));
      }

      const [fill, surface] = await pixels(edit, [8, -8]);
      passes('primary button shape vs surrounding paper', fill, surface);
      const [before] = await pixels(edit, [-4]);
      await page.keyboard.press('Tab');
      assert.ok(await focus(edit));
      const [ring, nearby] = await pixels(edit, [-4, -8]);
      passes('keyboard open-button ring vs paper', ring, nearby);
      passes('keyboard open-button ring vs same pre-focus pixel', ring, before);
      assert.equal(await edit.evaluate(el => getComputedStyle(el).outlineWidth), '2px');

      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Edit workspace profile' });
      const input = dialog.getByRole('textbox', { name: 'Display name' });
      await input.waitFor();
      assert.ok(await focus(input));
      const [inputRing, paper] = await pixels(field(), [-4, -8]);
      passes('keyboard text-field ring vs dialog paper', inputRing, paper);
      const cancel = dialog.getByRole('button', { name: 'Cancel' });
      await page.keyboard.press('Tab');
      assert.ok(await focus(cancel));
      const [boundary, outside, inside] = await pixels(field(), [0, -8, 4]);
      passes('resting input border vs outside', boundary, outside);
      passes('resting input border vs inside', boundary, inside);
      const [cancelRing, cancelPaper] = await pixels(cancel, [-4, -8]);
      passes('keyboard cancel ring vs dialog paper', cancelRing, cancelPaper);
      await page.keyboard.press('Tab');
      const save = dialog.getByRole('button', { name: 'Save name' });
      assert.ok(await focus(save));
      const [saveRing, savePaper] = await pixels(save, [-4, -8]);
      passes('keyboard save ring vs dialog paper', saveRing, savePaper);
      await page.keyboard.press('Enter');
      assert.ok(await focus(input));
      assert.equal(await input.getAttribute('aria-invalid'), 'true');
      assert.equal(await dialog.getByRole('alert').textContent(), 'Enter a display name.');
      const [invalid, invalidInside] = await pixels(field(), [0, 4]);
      passes('focused invalid input border vs inside', invalid, invalidInside);
      await page.keyboard.press('Tab');
      const [invalidRest, invalidOutside] = await pixels(field(), [0, -8]);
      passes('resting invalid input border vs outside', invalidRest, invalidOutside);

      // Deliberately remove a boundary and a ring, independently, in this disposable page.
      await outline().evaluate(el => { el.style.borderColor = 'transparent'; });
      const [faded, fadedAdjacent] = await pixels(field(), [0, -8]);
      assert.ok(contrast(faded, [fadedAdjacent]) < MIN_NON_TEXT, 'missing boundary should fail the threshold');
      await outline().evaluate(el => { el.style.removeProperty('border-color'); });
      await cancel.evaluate(el => { el.style.outlineColor = 'transparent'; });
      const [hiddenRing, hiddenAdjacent] = await pixels(cancel, [-4, -8]);
      assert.ok(contrast(hiddenRing, [hiddenAdjacent]) < MIN_NON_TEXT, 'unpainted focus ring should fail');
      assert.ok(await focus(cancel), 'a focused DOM node alone cannot prove a visible indicator');
      await cancel.evaluate(el => { el.style.removeProperty('outline-color'); });
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      assert.ok(await focus(edit));
      const [restored, restoredAdjacent] = await pixels(edit, [-4, -8]);
      passes('restored keyboard focus ring vs paper', restored, restoredAdjacent);
      assert.deepEqual(errors, []);
      console.log('PASS on Chrome ' + browser.version() + ' at ' + width + 'px: ' + measurements.join(', '));
      console.log('PASS: transparent border and transparent focus-ring negative controls.');
      await context.close();
    }
  } finally {
    await browser.close();
  }
} finally {
  await lab.close();
}

import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { contrast } from './contrast.mjs';
import { startLab } from './serve.mjs';

const lab = await startLab();
try {
  const browser = await chromium.launch({
    ...(process.env.TRAINING_CHROME ? { executablePath: process.env.TRAINING_CHROME } : { channel: 'chrome' }),
    chromiumSandbox: true,
  });
  try {
    for (const [width, mode] of [[320, 'light'], [900, 'dark']]) {
      const context = await browser.newContext({
        viewport: { width, height: 720 }, deviceScaleFactor: 1,
        forcedColors: 'active', reducedMotion: 'reduce',
      });
      try {
        await context.route('**/*', route =>
          route.request().url().startsWith(lab.url) ? route.continue() : route.abort());
        const page = await context.newPage();
        page.setDefaultTimeout(5000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(new URL('#mode=' + mode + '&states=disabled', lab.url).href);
        assert.ok(await page.evaluate(() => matchMedia('(forced-colors: active)').matches));
        const edit = page.getByRole('button', { name: 'Edit display name' });
        await edit.waitFor();
        const disabled = page.getByRole('button', { name: 'Export unavailable' });
        const focused = locator => locator.evaluate(el => el === document.activeElement);

        async function readPaint(picture, points = null, row = null) {
          return page.evaluate(async ({ png, row, points }) => {
            const bmp = await createImageBitmap(new Blob([
              Uint8Array.from(atob(png), character => character.charCodeAt(0)),
            ], { type: 'image/png' }));
            try {
              const canvas = document.createElement('canvas');
              canvas.width = bmp.width;
              canvas.height = bmp.height;
              const ctx = canvas.getContext('2d');
              ctx.drawImage(bmp, 0, 0);
              const color = data => 'rgb(' + [...data].slice(0, 3).join(', ') + ')';
              if (!points) {
                // For these text-only crops, get the two most frequent fully painted
                // colors from the inner pixels. No computed palette assumptions.
                const pixels = ctx.getImageData(2, 2, canvas.width - 4, canvas.height - 4).data;
                const weights = new Map();
                for (let i = 0; i < pixels.length; i += 4) {
                  if (pixels[i + 3] !== 255) continue;
                  const key = color(pixels.subarray(i, i + 4));
                  weights.set(key, (weights.get(key) ?? 0) + 1);
                }
                return [...weights].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([key]) => key);
              }
              return points.map(point => {
                if (point < 0 || point >= canvas.width || row < 0 || row >= canvas.height) {
                  throw new Error('Sample outside the screenshot');
                }
                const data = ctx.getImageData(point, row, 1, 1).data;
                if (data[3] !== 255) throw new Error('Expected composited opaque pixel');
                return color(data);
              });
            } finally {
              bmp.close();
            }
          }, { png: picture.toString('base64'), row, points });
        }

        async function around(locator, offsets) {
          const box = await locator.boundingBox();
          assert.ok(box);
          const x = Math.round(box.x), y = Math.round(box.y + box.height / 2);
          return readPaint(await page.screenshot({ animations: 'disabled', scale: 'css' }),
            offsets.map(dx => x + dx), y);
        }

        async function checkText(locator, message) {
          const [background, ink] = await readPaint(await locator.screenshot({ scale: 'css' }));
          assert.ok(ink, message + ': expected foreground pixels');
          const ratio = contrast(ink, [background]);
          assert.ok(ratio >= 4.5, message + ': ' + ratio.toFixed(2) + ':1');
          return ratio;
        }

        const compareLeft = async (locator, offset) => {
          const [mark, background] = await around(locator, [offset, -8]);
          return contrast(mark, [background]);
        };
        const checkPaint = async (locator, offset, name) => {
          const ratio = await compareLeft(locator, offset);
          assert.ok(ratio >= 3, name + ' vs surroundings: ' + ratio.toFixed(2) + ':1');
          return ratio.toFixed(2);
        };

        const boundary = await checkPaint(edit, 0, 'contained button border');
        // Remove the border geometrically; forced colors may replace CSS colors.
        await edit.evaluate(el => { el.style.borderWidth = '0'; });
        assert.ok(await compareLeft(edit, 0) < 3, 'the missing boundary should fail');
        await edit.evaluate(el => { el.style.removeProperty('border-width'); });

        assert.ok(await disabled.isDisabled());
        assert.equal(await disabled.evaluate(el => el.matches(':disabled')), true);
        const [enabledMark] = await around(edit, [0]);
        const [disabledMark, disabledSurface] = await around(disabled, [0, -8]);
        assert.notEqual(disabledMark, disabledSurface, 'disabled outline still has paint in this palette');
        assert.notEqual(disabledMark, enabledMark, 'disabled outline differs in this emulated palette');
        await page.keyboard.press('Tab');
        assert.ok(await focused(edit));
        const editFocus = await checkPaint(edit, -4, 'open-button focus ring');
        await page.keyboard.press('Tab');
        assert.equal(await focused(disabled), false, 'native disabled button is skipped');
        // Refocus the first control using the keyboard, not a pointer action.
        if (!await focused(edit)) await page.keyboard.press('Tab');
        assert.ok(await focused(edit));
        await page.keyboard.press('Enter');

        const dialog = page.getByRole('dialog', { name: 'Edit workspace profile' });
        const input = dialog.getByRole('textbox', { name: 'Display name' });
        const field = dialog.locator('.MuiOutlinedInput-root');
        const label = dialog.locator('label[for="display-name"]');
        await input.waitFor();
        assert.ok(await focused(input));
        assert.ok(await label.isVisible());
        const labelRatio = await checkText(label, 'label paint');
        await checkPaint(dialog, 0, 'dialog boundary');
        const inputFocus = await checkPaint(field, -4, 'text-field focus ring');
        await field.evaluate(el => { el.style.outlineWidth = '0'; });
        assert.ok(await focused(input));
        assert.ok(await compareLeft(field, -4) < 3, 'DOM focus does not prove that a ring is painted');
        await field.evaluate(el => { el.style.removeProperty('outline-width'); });

        const cancel = dialog.getByRole('button', { name: 'Cancel' });
        const save = dialog.getByRole('button', { name: 'Save name' });
        await page.keyboard.press('Tab');
        assert.ok(await focused(cancel));
        await checkPaint(cancel, -4, 'cancel focus ring');
        await checkPaint(field, 0, 'resting text-field boundary');
        await page.keyboard.press('Tab');
        assert.ok(await focused(save));
        await checkPaint(save, -4, 'save focus ring');
        await page.keyboard.press('Enter');

        const alert = dialog.getByRole('alert');
        assert.equal(await input.getAttribute('aria-invalid'), 'true');
        assert.equal(await input.evaluate(el => document.getElementById(el.getAttribute('aria-describedby')).textContent),
          'Enter a display name.');
        assert.equal(await alert.textContent(), 'Enter a display name.');
        const errorRatio = await checkText(alert, 'non-color error message paint');
        assert.ok(await focused(input));
        assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        assert.ok(await focused(edit));
        await checkPaint(edit, -4, 'restored open-button focus ring');
        assert.deepEqual(errors, []);
        console.log('PASS Chromium ' + browser.version() + ', forced colors, ' + mode + ', ' + width + 'px: ' +
          'button border ' + boundary + ':1, open/input rings ' + editFocus + '/' + inputFocus +
          ':1, label/error text ' + labelRatio.toFixed(2) + '/' + errorRatio.toFixed(2) +
          ':1; disabled skipped, both paint controls fail as expected.');
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  await lab.close();
}

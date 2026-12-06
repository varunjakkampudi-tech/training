import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startLab } from './serve.mjs';

const lab = await startLab();
try {
  const browser = await chromium.launch({
    ...(process.env.TRAINING_CHROME ? { executablePath: process.env.TRAINING_CHROME } : { channel: 'chrome' }),
    chromiumSandbox: true,
  });
  try {
    const context = await browser.newContext({ viewport: { width: 320, height: 720 }, reducedMotion: 'reduce' });
    await context.route('**/*', route => route.request().url().startsWith(lab.url) ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(5000);
    await page.goto(lab.url);
    const edit = page.getByRole('button', { name: 'Edit display name' });
    await edit.waitFor();
    const focus = locator => locator.evaluate(el => el === document.activeElement);
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const layout = () => page.getByTestId('settings-layout').evaluate(el => {
      const css = getComputedStyle(el);
      return { columns: css.gridTemplateColumns.split(' ').length, gap: css.columnGap };
    });
    assert.deepEqual(await layout(), { columns: 1, gap: '16px' });
    assert.ok(await fits());
    assert.deepEqual(await edit.evaluate(el => {
      const style = getComputedStyle(el);
      return [style.backgroundColor, style.color, style.minHeight];
    }), ['rgb(22, 67, 111)', 'rgb(255, 255, 255)', '44px']);
    await page.keyboard.press('Tab');
    assert.ok(await focus(edit));
    assert.equal(await edit.evaluate(el => getComputedStyle(el).outlineStyle), 'solid');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Edit workspace profile' });
    const input = dialog.getByRole('textbox', { name: 'Display name' });
    await input.waitFor();
    assert.ok(await focus(input));
    assert.ok(await fits());
    const paper = await dialog.boundingBox();
    assert.ok(paper.x >= 0 && paper.x + paper.width <= 320);
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
    const described = locator => locator.evaluate(el =>
      document.getElementById(el.getAttribute('aria-describedby'))?.textContent);
    assert.equal(await dialog.getAttribute('aria-modal'), 'true');
    assert.equal(await described(dialog), 'Choose a display name for this demo.');
    await input.fill('   ');
    await page.keyboard.press('Enter');
    assert.equal(await dialog.getByRole('alert').textContent(), 'Enter a display name.');
    assert.equal(await input.getAttribute('aria-invalid'), 'true');
    assert.equal(await described(input), 'Enter a display name.');
    assert.ok(await focus(input));
    assert.ok(await fits());
    for (const direction of ['Tab', 'Shift+Tab']) {
      for (let step = 0; step < 5; step++) {
        await page.keyboard.press(direction);
        assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)));
      }
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await focus(edit));
    assert.equal(await page.getByRole('status').textContent(), 'No display name saved.');
    await page.keyboard.press('Enter');
    await input.fill('  Ada  ');
    await page.keyboard.press('Enter');
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await focus(edit));
    assert.equal(await page.getByRole('status').textContent(), 'Saved display name: Ada');
    for (const [width, expected] of [[719, { columns: 1, gap: '16px' }], [720, { columns: 2, gap: '24px' }]]) {
      await page.setViewportSize({ width, height: 720 });
      assert.deepEqual(await layout(), expected);
      assert.ok(await fits());
    }
    assert.deepEqual(errors, []);
    console.log('PASS on Chrome ' + browser.version() + ': theme, 320px reflow, 719/720px boundary, label/error, keyboard and save/cancel.');
  } finally {
    await browser.close();
  }
} finally {
  await lab.close();
}

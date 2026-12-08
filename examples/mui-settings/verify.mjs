import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startLab } from './serve.mjs';
import { contrast, measureSolidText } from './contrast.mjs';

assert.equal(contrast('rgb(0, 0, 0)', ['rgb(255, 255, 255)']), 21);
assert.equal(contrast('rgb(255, 255, 255)', ['rgb(255, 255, 255)']), 1);
assert.ok(contrast('rgba(0, 0, 0, 0.5)', ['rgb(255, 255, 255)']) < 4.5);
const white = 'rgb(255, 255, 255)';
const halfBlack = 'rgba(0, 0, 0, 0.5)';
assert.equal(contrast(white, [white, halfBlack, halfBlack]),
  contrast(white, [white, 'rgba(0, 0, 0, 0.75)']));
assert.equal(contrast(white, [white, halfBlack, 'rgb(0, 0, 0)']), 21);
assert.throws(() => contrast('rgb(256, 0, 0)', [white]), RangeError);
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
    const measured = [];
    async function checkContrast(label, locator) {
      const ratio = await measureSolidText(locator);
      assert.ok(ratio >= 4.5, label + ' contrast: ' + ratio.toFixed(2) + ':1');
      measured.push(label + '=' + ratio.toFixed(2));
    }
    await checkContrast('default button', edit);
    await edit.hover();
    await page.waitForFunction(() => {
      const button = document.querySelector('main button');
      return button && getComputedStyle(button).backgroundColor !== 'rgb(22, 67, 111)';
    });
    await edit.evaluate(el => Promise.allSettled(el.getAnimations()
      .filter(animation => animation.transitionProperty === 'background-color')
      .map(animation => animation.finished)));
    await checkContrast('hovered button', edit);
    await page.mouse.move(0, 0);
    await page.waitForFunction(() => {
      const button = document.querySelector('main button');
      return button && getComputedStyle(button).backgroundColor === 'rgb(22, 67, 111)';
    });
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
    await checkContrast('focused button', edit);
    assert.equal(await edit.evaluate(el => getComputedStyle(el).outlineStyle), 'solid');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Edit workspace profile' });
    const input = dialog.getByRole('textbox', { name: 'Display name' });
    await input.waitFor();
    assert.ok(await focus(input));
    await checkContrast('dialog description', dialog.getByText('Choose a display name for this demo.'));
    await checkContrast('field help', dialog.getByText('Required. Maximum 40 characters.'));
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
    await checkContrast('invalid field help', dialog.getByRole('alert'));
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
    const status = page.getByRole('status');
    await checkContrast('saved status', status);
    // Negative control in this disposable browser only, not in the fixture theme.
    await status.evaluate(el => { el.style.color = '#eee'; });
    assert.ok(await measureSolidText(status) < 4.5, 'low-contrast paint control was missed');
    await status.evaluate(el => { el.style.removeProperty('color'); });
    assert.deepEqual(errors, []);
    console.log('PASS: seven targeted text contrast pairs and one failing paint control: ' + measured.join(', '));
    console.log('PASS on Chrome ' + browser.version() + ': theme, 320px reflow, 719/720px boundary, label/error, keyboard and save/cancel.');
  } finally {
    await browser.close();
  }
} finally {
  await lab.close();
}

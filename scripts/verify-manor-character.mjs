// Real app evidence. Supply an existing Playwright install; this script installs nothing.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
const baseline = process.argv.includes('--baseline');
const checksOnly = process.argv.includes('--checks-only');
if (baseline && checksOnly) throw new Error('Use either --baseline or --checks-only, not both.');
const outputRoot = process.env.BOOBUG_OUTPUT_DIR ?? process.env.KIROCREW_SCRATCH;
if (!outputRoot) throw new Error('Set BOOBUG_OUTPUT_DIR to a writable output directory.');
const output = path.resolve(outputRoot, 'manor-character');
await mkdir(output, { recursive: true });
const { chromium } = await import(process.env.BOOBUG_PLAYWRIGHT ?? 'playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  if (!checksOnly) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 },
      ...(baseline ? {} : { recordVideo: { dir: output, size: { width: 1280, height: 800 } } }),
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const files = async target => target.evaluate(async () => {
      const entry = performance.getEntriesByType('resource').filter(item =>
        /\/src\/state\/app-store\.ts(?:\?|$)/.test(item.name)).at(-1);
      const { store } = await import(entry.name);
      return store.getState().files.map(file => ({ id: file.id, text: file.text }));
    });
    try {
      await page.goto(process.env.BOOBUG_URL ?? 'http://127.0.0.1:5191/');
      await page.getByRole('button', { name: 'Edit room', exact: true }).waitFor({ timeout: 45000 });
      await page.getByRole('button', { name: 'Focus game', exact: true }).click();
      const viewport = page.getByRole('region', { name: '3D manor controls', exact: true });
      await viewport.focus();
      await page.mouse.move(610, 480);
      for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -120);
      await page.waitForTimeout(900);
      await page.screenshot({ path: path.join(output, baseline ? 'before.png' : 'after.png') });
      if (!baseline) {
        const original = await files(page);
        await viewport.press('Escape');
        await page.getByRole('button', { name: 'Wardrobe', exact: true }).click();
        const wardrobe = page.getByRole('dialog', { name: 'Character wardrobe', exact: true });
        await wardrobe.waitFor();
        await page.waitForTimeout(900);
        const position = () => page.locator('.minimap-player').evaluate(element =>
          [element.getAttribute('cx'), element.getAttribute('cy')]);
        const fixedPosition = await position();
        await page.screenshot({ path: path.join(output, 'wardrobe.png') });
        await wardrobe.getByRole('button', { name: 'Preview walk', exact: true }).click();
        await page.waitForFunction(() =>
          document.querySelector('.manor-viewport')?.dataset.characterMotion === 'walk');
        await page.waitForTimeout(1000);
        await wardrobe.getByRole('button', { name: 'Preview run', exact: true }).click();
        await page.waitForFunction(() =>
          document.querySelector('.manor-viewport')?.dataset.characterMotion === 'run');
        await page.waitForTimeout(1000);
        await wardrobe.getByRole('button', { name: 'Preview cast', exact: true }).click();
        await page.waitForTimeout(1200);
        await wardrobe.getByLabel('Cloth palette', { exact: true }).selectOption('moss');
        await wardrobe.getByLabel('Headwear', { exact: true }).selectOption('none');
        await wardrobe.getByRole('button', { name: 'Preview rest', exact: true }).click();
        await page.waitForTimeout(250);
        await page.screenshot({ path: path.join(output, 'uncovered.png') });
        await wardrobe.getByRole('button', { name: 'Reset outfit', exact: true }).click();
        assert.deepEqual(await position(), fixedPosition, 'Motion preview never moves the player');
        await wardrobe.getByRole('button', { name: 'Done', exact: true }).click();
        await page.waitForFunction(() => document.activeElement?.textContent === 'Wardrobe');
        await viewport.focus();
        await page.keyboard.down('KeyW');
        await page.waitForFunction(() =>
          document.querySelector('.manor-viewport')?.dataset.characterMotion === 'walk',
        undefined, { timeout: 4000 });
        await page.waitForTimeout(450);
        await page.keyboard.down('Shift');
        await page.waitForFunction(() =>
          document.querySelector('.manor-viewport')?.dataset.characterMotion === 'run',
        undefined, { timeout: 4000 });
        await page.waitForTimeout(400);
        await page.keyboard.up('Shift');
        await page.keyboard.up('KeyW');
        await page.waitForTimeout(700);
        await page.waitForFunction(() =>
          document.querySelector('.manor-viewport')?.dataset.characterMotion === 'idle');
        assert.notDeepEqual(await position(), fixedPosition, 'Actual keyboard travel moves the player');
        await page.screenshot({ path: path.join(output, 'play.png') });
        assert.deepEqual(await files(page), original, 'Costume and preview never edit code');
      }
      assert.deepEqual(errors, []);
      console.log('PASS', baseline ? 'baseline character captured' : 'character loaded');
    } catch (error) {
      await page.screenshot({ path: path.join(output, 'failure.png') });
      console.error(errors);
      throw error;
    } finally {
      await context.close();
      if (!baseline) console.log('VIDEO', await page.video().path());
    }
  }

  if (!baseline) {
    const checks = await browser.newContext({ viewport: { width: 600, height: 800 },
      reducedMotion: 'reduce' });
    const small = await checks.newPage();
    const checkErrors = [];
    small.on('pageerror', error => checkErrors.push(error.message));
    try {
      await small.goto(process.env.BOOBUG_URL ?? 'http://127.0.0.1:5191/');
      await small.getByRole('button', { name: 'Wardrobe', exact: true })
        .waitFor({ timeout: 45000 });
      await small.getByRole('button', { name: 'Focus game', exact: true }).click();
      await small.getByRole('button', { name: 'Wardrobe', exact: true }).click();
      const dialog = small.getByRole('dialog', { name: 'Character wardrobe', exact: true });
      const box = await dialog.boundingBox();
      assert(box && box.x >= 0 && box.x + box.width <= 600 && box.y + box.height <= 800);
      await dialog.getByLabel('Cloth palette', { exact: true }).selectOption('ember');
      await dialog.getByLabel('Headwear', { exact: true }).selectOption('hood');
      await dialog.getByLabel('Lantern', { exact: true }).uncheck();
      await small.waitForTimeout(500);
      await small.screenshot({ path: path.join(output, 'narrow-reduced.png') });
      await dialog.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      await small.waitForFunction(() => document.activeElement?.textContent === 'Wardrobe');
      assert.equal(await small.getByRole('button', { name: 'Wardrobe', exact: true })
        .evaluate(element => document.activeElement === element), true);
      await small.reload();
      await small.getByRole('button', { name: 'Wardrobe', exact: true })
        .waitFor({ timeout: 45000 });
      await small.getByRole('button', { name: 'Wardrobe', exact: true }).click();
      assert.equal(await dialog.getByLabel('Cloth palette', { exact: true }).inputValue(), 'ember');
      assert.equal(await dialog.getByLabel('Headwear', { exact: true }).inputValue(), 'hood');
      assert.equal(await dialog.getByLabel('Lantern', { exact: true }).isChecked(), false);
      await small.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (key === 'boobug.character-style.v1') throw new DOMException('Blocked', 'SecurityError');
          return original.call(this, key, value);
        };
      });
      await dialog.getByLabel('Cloth palette', { exact: true }).selectOption('plum');
      await small.getByText('Outfit applies now. Browser storage is unavailable.',
        { exact: true }).waitFor();
      assert.equal(await dialog.getByLabel('Cloth palette', { exact: true }).inputValue(), 'plum');
      await dialog.getByRole('button', { name: 'Done', exact: true }).click();
      await small.getByRole('button', { name: 'START DEBUG', exact: true }).click();
      const manor = small.getByRole('region', { name: 'Haunted manor', exact: true });
      await manor.getByRole('button', { name: 'Play trace', exact: true }).click();
      await small.waitForFunction(() =>
        Number(document.querySelector('.manor-viewport')?.dataset.shownStep) > 0);
      await manor.getByRole('button', { name: 'Wardrobe', exact: true }).click();
      const pausedStep = await small.locator('.manor-viewport').getAttribute('data-shown-step');
      await small.waitForTimeout(350);
      assert.equal(await small.locator('.manor-viewport').getAttribute('data-shown-step'), pausedStep);
      await dialog.getByRole('button', { name: 'Preview cast', exact: true }).click();
      await small.waitForTimeout(80);
      await dialog.getByRole('button', { name: 'Done', exact: true }).click();
      await small.waitForFunction(() =>
        document.querySelector('.manor-viewport')?.dataset.characterMotion === 'idle');
      assert.equal(await manor.getByRole('button', { name: 'Play trace', exact: true })
        .getAttribute('aria-pressed'), 'false');
      await manor.getByRole('button', { name: 'Back one step', exact: true }).click();
      await small.waitForTimeout(250);
      assert(Number(await small.locator('.manor-viewport').getAttribute('data-shown-step')) <
        Number(pausedStep), 'Rewind still works after wardrobe');
      assert.deepEqual(checkErrors, []);
      console.log('PASS 600px/reduced motion, Escape focus, persistence, blocked storage, trace pause/rewind');
    } finally {
      await checks.close();
    }
  }
} finally {
  await browser.close();
}

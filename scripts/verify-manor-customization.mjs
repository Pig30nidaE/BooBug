// Exercise the real app and models. Reuse an installed Playwright; install nothing.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
const outputRoot = process.env.BOOBUG_OUTPUT_DIR ?? process.env.KIROCREW_SCRATCH;
if (!outputRoot) throw new Error('Set BOOBUG_OUTPUT_DIR or KIROCREW_SCRATCH.');
const output = path.resolve(outputRoot, 'manor-customization');
await mkdir(output, { recursive: true });
const baseline = process.argv.includes('--baseline');
const checksOnly = process.argv.includes('--checks-only');
const { chromium } = await import(process.env.BOOBUG_PLAYWRIGHT ?? 'playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const url = process.env.BOOBUG_URL ?? 'http://127.0.0.1:5192/';
const storageKey = 'boobug.character-style.v2';
const files = async page => page.evaluate(async () => {
  const entry = performance.getEntriesByType('resource').filter(item =>
    /\/src\/state\/app-store\.ts(?:\?|$)/.test(item.name)).at(-1);
  const { store } = await import(entry.name);
  return store.getState().files.map(file => ({ id: file.id, text: file.text }));
});
async function open(page) {
  await page.goto(url);
  await page.getByRole('button', { name: 'Wardrobe', exact: true }).waitFor({ timeout: 45000 });
  const focus = page.getByRole('button', { name: 'Focus game', exact: true });
  if (await focus.isVisible()) await focus.click();
  await page.getByRole('button', { name: 'Wardrobe', exact: true }).click();
  return page.getByRole('dialog', { name: 'Character wardrobe', exact: true });
}
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 },
    ...(!checksOnly && !baseline ? { recordVideo: { dir: output,
      size: { width: 1280, height: 800 } } } : {}),
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    let dialog = await open(page);
    const original = await files(page);
    if (baseline) {
      await page.screenshot({ path: path.join(output, 'baseline.png') });
    } else {
      await dialog.getByRole('button', { name: /^Plague doctor$/ }).click();
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(output, 'doctor-front.png') });
      assert.equal(await page.evaluate(key => localStorage.getItem(key), storageKey), null,
        'Preview does not persist');
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await page.getByRole('button', { name: 'Wardrobe', exact: true }).click();
      assert.equal(await dialog.getByRole('button', { name: /^Lantern keeper$/ })
        .getAttribute('aria-pressed'), 'true');
      await dialog.getByRole('button', { name: /^Plague doctor$/ }).click();
      await dialog.getByRole('button', { name: 'Preview walk', exact: true }).click();
      await page.waitForFunction(() =>
        document.querySelector('.manor-viewport')?.dataset.characterMotion === 'walk');
      await page.waitForTimeout(1400);
      await dialog.getByRole('button', { name: 'Rotate right', exact: true }).click();
      await dialog.getByRole('button', { name: 'Rotate right', exact: true }).click();
      await page.waitForTimeout(650);
      await page.screenshot({ path: path.join(output, 'doctor-side-walk.png') });
      await dialog.getByRole('button', { name: 'Preview run', exact: true }).click();
      await page.waitForFunction(() =>
        document.querySelector('.manor-viewport')?.dataset.characterMotion === 'run');
      await page.waitForTimeout(1600);
      await dialog.getByRole('button', { name: 'Preview rest', exact: true }).click();
      await dialog.getByRole('button', { name: 'Outfit', exact: true }).click();
      await dialog.getByRole('button', { name: 'Top hat', exact: true }).click();
      await dialog.getByRole('button', { name: 'Obsidian beak', exact: true }).click();
      await dialog.getByRole('button', { name: 'Colors', exact: true }).click();
      await dialog.getByRole('button', { name: 'Cloth palette: Mulberry wine', exact: true }).click();
      await dialog.getByRole('button', { name: 'Body skin: Umber', exact: true }).click();
      await dialog.getByRole('button', { name: 'Saved looks', exact: true }).click();
      await dialog.getByLabel('Name this look', { exact: true }).fill('Midnight rounds');
      await dialog.getByRole('button', { name: 'Save look', exact: true }).click();
      await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
      const applied = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
      assert.equal(applied.active.character, 'plague-doctor');
      assert.equal(applied.active.hat, 'top-hat');
      assert.equal(applied.active.mask, 'obsidian-beak');
      assert.equal(applied.active.skin, 'umber');
      assert.equal(applied.looks[0].name, 'Midnight rounds');
      await dialog.getByRole('button', { name: 'Outfit', exact: true }).click();
      await dialog.getByRole('button', { name: 'No mask', exact: true }).click();
      await dialog.press('Escape');
      await page.getByRole('button', { name: 'Wardrobe', exact: true }).click();
      await dialog.getByRole('button', { name: 'Outfit', exact: true }).click();
      assert.equal(await dialog.getByRole('button', { name: 'Obsidian beak', exact: true })
        .getAttribute('aria-pressed'), 'true', 'Cancel restores the last Apply');
      await page.reload();
      await page.getByRole('button', { name: 'Wardrobe', exact: true })
        .waitFor({ timeout: 45000 });
      await page.getByRole('button', { name: 'Wardrobe', exact: true }).click();
      await dialog.getByRole('button', { name: 'Saved looks', exact: true }).click();
      await dialog.getByText('Midnight rounds', { exact: true }).waitFor();
      assert.deepEqual(await files(page), original, 'Cosmetics never edit source files');
      await dialog.getByRole('button', { name: 'Character', exact: true }).click();
      await dialog.getByRole('button', { name: 'Restore character outfit', exact: true }).click();
      await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
      await page.waitForTimeout(450);
      await page.screenshot({ path: path.join(output, 'wardrobe.png') });
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await page.getByRole('region', { name: '3D manor controls', exact: true }).focus();
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(450);
      await page.keyboard.down('Shift');
      await page.waitForTimeout(600);
      await page.keyboard.up('Shift');
      await page.keyboard.up('KeyW');
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(output, 'play.png') });
      assert.deepEqual(errors, []);
      console.log('PASS doctor parts, motion, draft/cancel/apply, saved look, reload, source isolation');
    }
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'failure.png') });
    throw error;
  } finally {
    await context.close();
    if (page.video()) console.log('VIDEO', await page.video().path());
  }
  if (!baseline) {
    const narrow = await browser.newContext({ viewport: { width: 600, height: 800 },
      reducedMotion: 'reduce' });
    const small = await narrow.newPage();
    try {
      const dialog = await open(small);
      await dialog.getByRole('button', { name: /^Plague doctor$/ }).click();
      const box = await dialog.boundingBox();
      assert(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 600 &&
        box.y + box.height <= 800, 'Narrow dialog stays onscreen');
      await small.keyboard.press('Tab');
      assert(await dialog.evaluate(element => element.contains(document.activeElement)));
      await small.screenshot({ path: path.join(output, 'narrow.png') });
      await small.evaluate(() => {
        const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
          if (key === 'boobug.character-style.v2') throw new DOMException('Blocked', 'SecurityError');
          return save.call(this, key, value);
        };
      });
      await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
      await dialog.getByText(/storage.*unavailable|could not.*save|cannot.*save/i).waitFor();
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await small.getByRole('button', { name: 'Wardrobe', exact: true }).click();
      assert.equal(await dialog.getByRole('button', { name: /^Plague doctor$/ })
        .getAttribute('aria-pressed'), 'true');
      await dialog.press('Escape');
      await small.waitForFunction(() => document.activeElement ===
        document.querySelector('.manor-wardrobe-toggle'));
      assert.equal(await small.getByRole('button', { name: 'Wardrobe', exact: true })
        .evaluate(element => document.activeElement === element), true);
      await small.getByRole('button', { name: 'Call map', exact: true }).click();
      await small.getByRole('button', { name: 'Explore manor', exact: true }).click();
      await small.getByRole('button', { name: 'Wardrobe', exact: true })
        .waitFor({ timeout: 45000 });
      await small.getByRole('button', { name: 'Wardrobe', exact: true }).click();
      assert.equal(await dialog.getByRole('button', { name: /^Plague doctor$/ })
        .getAttribute('aria-pressed'), 'true', 'Failed persistence survives view remount');
      await dialog.getByRole('button', { name: /^Lantern keeper$/ }).click();
      await dialog.getByRole('button', { name: 'Preview walk', exact: true }).click();
      await small.locator('.manor-viewport canvas').evaluate(canvas => {
        const gl = canvas.getContext('webgl2');
        const extension = gl?.getExtension('WEBGL_lose_context');
        if (!extension) throw new Error('Context-loss simulation unavailable');
        extension.loseContext();
      });
      await small.getByRole('alert').filter({ hasText: 'The 3D manor could not open.' }).waitFor();
      await small.screenshot({ path: path.join(output, 'recovery.png') });
      await small.getByRole('button', { name: 'Try again', exact: true }).click();
      await small.getByRole('button', { name: 'Wardrobe', exact: true })
        .waitFor({ timeout: 45000 });
      await small.getByRole('button', { name: 'Wardrobe', exact: true }).click();
      assert.equal(await dialog.getByRole('button', { name: /^Plague doctor$/ })
        .getAttribute('aria-pressed'), 'true', 'Recovery discards an unapplied draft');
      assert.equal(await dialog.getByRole('button', { name: 'Preview rest', exact: true })
        .getAttribute('aria-pressed'), 'true');
      await dialog.press('Escape');
      await small.getByRole('button', { name: 'START DEBUG', exact: true }).click();
      const manor = small.getByRole('region', { name: 'Haunted manor', exact: true });
      await manor.getByRole('button', { name: 'Play trace', exact: true }).click();
      await small.waitForFunction(() =>
        Number(document.querySelector('.manor-viewport')?.dataset.shownStep) > 0);
      await manor.getByRole('button', { name: 'Wardrobe', exact: true }).click();
      const step = await small.locator('.manor-viewport').getAttribute('data-shown-step');
      await small.waitForTimeout(300);
      assert.equal(await small.locator('.manor-viewport').getAttribute('data-shown-step'), step);
      await dialog.press('Escape');
      await manor.getByRole('button', { name: 'Back one step', exact: true }).click();
      await small.waitForTimeout(200);
      assert(Number(await small.locator('.manor-viewport').getAttribute('data-shown-step')) <
        Number(step), 'Rewind still works after wardrobe');
      console.log('PASS narrow/reduced motion, focus, blocked storage/remount, context recovery, trace');
    } catch (error) {
      await small.screenshot({ path: path.join(output, 'narrow-failure.png') });
      throw error;
    } finally { await narrow.close(); }
  }
} finally { await browser.close(); }

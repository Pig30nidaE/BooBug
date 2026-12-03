import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CHARACTERS, CHARACTER_SKINS } from '../src/state/character-style.ts';

const outputRoot = process.env.BOOBUG_OUTPUT_DIR ?? process.env.KIROCREW_SCRATCH;
if (!outputRoot) throw new Error('Set BOOBUG_OUTPUT_DIR or KIROCREW_SCRATCH.');
const output = path.resolve(outputRoot, 'manor-roster');
await mkdir(output, { recursive: true });
const { chromium } = await import(process.env.BOOBUG_PLAYWRIGHT ?? 'playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const url = process.env.BOOBUG_URL ?? 'http://127.0.0.1:5192/';
const gameplay = process.argv.includes('--play');
const recording = process.argv.includes('--record') || gameplay;
const key = 'boobug.character-style.v2';
const report = [];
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
    ...(recording ? { recordVideo: { dir: output, size: { width: 1280, height: 800 } } } : {}),
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    const dialog = await open(page);
    let forward = true;
    for (const character of CHARACTERS) {
      await dialog.getByRole('button', { name: 'Character', exact: true }).click();
      await dialog.getByRole('button', { name: character.name, exact: true }).click();
      await dialog.getByRole('button', { name: 'Restore character outfit', exact: true }).click();
      if (gameplay) {
        await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
        await dialog.press('Escape');
        await page.getByRole('region', { name: '3D manor controls', exact: true }).focus();
        const direction = forward ? 'KeyW' : 'KeyS';
        forward = !forward;
        await page.keyboard.down(direction);
        await page.waitForTimeout(450);
        await page.keyboard.down('Shift');
        await page.waitForTimeout(650);
        await page.keyboard.up('Shift');
        await page.keyboard.up(direction);
        await page.waitForTimeout(150);
        await page.getByRole('button', { name: 'Wardrobe', exact: true }).click();
        continue;
      }
      await dialog.getByRole('button', { name: 'Preview walk', exact: true }).click();
      await page.waitForFunction(() =>
        document.querySelector('.manor-viewport')?.dataset.characterMotion === 'walk');
      await page.waitForTimeout(recording ? 850 : 250);
      if (recording) {
        await dialog.getByRole('button', { name: 'Preview run', exact: true }).click();
        await page.waitForTimeout(850);
        continue;
      }
      await dialog.getByRole('button', { name: 'Preview rest', exact: true }).click();
      await dialog.locator('.wardrobe-content').evaluate(element => { element.scrollTop = 0; });
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(output, character.id + '.png') });
      await dialog.getByRole('button', { name: 'Colors', exact: true }).click();
      for (const skin of character.skins) {
        await dialog.getByRole('button', {
          name: 'Body skin: ' + CHARACTER_SKINS[skin].label, exact: true,
        }).click();
        await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
        const document = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
        assert.equal(document.active.character, character.id);
        assert.equal(document.active.skin, skin);
      }
      await dialog.getByRole('button', { name: 'Outfit', exact: true }).click();
      const coatButtons = dialog.getByRole('group', { name: 'Coat', exact: true })
        .getByRole('button');
      assert.equal(await coatButtons.count(), character.coats.length);
      for (let index = 0; index < await coatButtons.count(); index++) {
        await coatButtons.nth(index).click();
        assert.equal(await coatButtons.nth(index).getAttribute('aria-pressed'), 'true');
      }
      const hats = dialog.getByRole('group', { name: 'Headwear', exact: true })
        .getByRole('button');
      assert.equal(await hats.count(), character.hats.length);
      for (let index = 0; index < await hats.count(); index++) {
        await hats.nth(index).click();
        assert.equal(await hats.nth(index).getAttribute('aria-pressed'), 'true');
      }
      if (character.id === 'clockwork-doll' || character.id === 'stitched-doll') {
        await hats.nth(0).click();
        await dialog.getByRole('button', { name: 'Rotate right', exact: true }).click();
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(output, character.id + '-hat.png') });
        await dialog.getByRole('button', { name: 'Rotate left', exact: true }).click();
      }
      await dialog.getByRole('button', { name: 'Character', exact: true }).click();
      await dialog.getByRole('button', { name: 'Restore character outfit', exact: true }).click();
      await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
      await dialog.press('Escape');
      await page.getByRole('region', { name: '3D manor controls', exact: true }).focus();
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(200);
      await page.keyboard.down('Shift');
      await page.waitForTimeout(250);
      await page.keyboard.up('Shift');
      await page.keyboard.up('KeyW');
      await page.getByRole('button', { name: 'Wardrobe', exact: true }).click();
      report.push(character.id + ': body, skins, fitted coats, Apply, actual keyboard movement');
    }
    if (!recording) {
      await dialog.getByRole('button', { name: 'Character', exact: true }).click();
      await dialog.getByRole('button', { name: 'Favorite Bigfoot', exact: true }).click();
      await dialog.getByRole('button', { name: 'Favorites', exact: true }).click();
      assert.equal(await dialog.locator('.wardrobe-character-card').count(), 1);
      await dialog.getByRole('button', { name: 'Bigfoot', exact: true }).click();
      await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
      await dialog.getByRole('button', { name: 'Favorites', exact: true }).click();
      await dialog.getByLabel('Find a character', { exact: true }).fill('clockwork');
      await dialog.getByRole('button', { name: 'Clockwork doll', exact: true }).waitFor();
      assert.equal(await dialog.locator('.wardrobe-character-card').count(), 1);
      await dialog.getByLabel('Find a character', { exact: true }).fill('');
      await dialog.getByRole('button', { name: 'Manor light', exact: true }).click();
      await page.waitForFunction(() =>
        document.querySelector('.manor-viewport')?.dataset.wardrobeLighting === 'manor');
      assert.equal(await page.locator('.manor-viewport').getAttribute('data-wardrobe-lighting'),
        'manor');
      await dialog.getByRole('button', { name: 'Game scale', exact: true }).click();
      await page.waitForFunction(() =>
        document.querySelector('.manor-viewport')?.dataset.wardrobeScale === 'game');
      assert.equal(await page.locator('.manor-viewport').getAttribute('data-wardrobe-scale'), 'game');
      await page.screenshot({ path: path.join(output, 'game-scale.png') });
      await dialog.press('Escape');
      await page.reload();
      await page.getByRole('button', { name: 'Wardrobe', exact: true }).waitFor({ timeout: 45000 });
      await page.getByRole('button', { name: 'Wardrobe', exact: true }).click();
      assert.equal(await dialog.getByRole('button', { name: 'Bigfoot', exact: true })
        .getAttribute('aria-pressed'), 'true');
      assert.equal(await dialog.getByRole('button', { name: 'Favorite Bigfoot', exact: true })
        .getAttribute('aria-pressed'), 'true');
      await page.setViewportSize({ width: 600, height: 800 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await dialog.getByRole('button', { name: 'Ghost keeper', exact: true }).click();
      await page.waitForTimeout(400);
      const bounds = await dialog.boundingBox();
      assert(bounds && bounds.x >= 0 && bounds.y >= 0 &&
        bounds.x + bounds.width <= 600 && bounds.y + bounds.height <= 800);
      await page.screenshot({ path: path.join(output, 'narrow.png') });
      for (let index = 0; index < 45; index++) {
        await page.keyboard.press('Tab');
        assert(await dialog.evaluate(root => root.contains(document.activeElement)));
      }
      report.push('search, favorites, reload, lighting, game scale, narrow/reduced motion, focus');
      assert.deepEqual(errors, []);
      await writeFile(path.join(output, 'checks.json'), JSON.stringify({ report, errors }, null, 2));
      console.log('PASS', report.length, 'roster checks');
    }
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'failure.png') });
    throw error;
  } finally {
    await context.close();
    if (page.video()) console.log('VIDEO', await page.video().path());
  }
} finally { await browser.close(); }

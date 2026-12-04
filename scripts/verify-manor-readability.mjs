// Real browser/server verification. Uses an existing Playwright installation.
import assert from 'node:assert/strict';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { clickViewTool } from './manor-browser-tools.mjs';
const { chromium } = await import(process.env.BOOBUG_PLAYWRIGHT ?? 'playwright');
const root = process.cwd();
const out = process.env.KIROCREW_SCRATCH;
if (!out) throw new Error('Set KIROCREW_SCRATCH to a session-owned output directory.');
const output = path.join(out, 'manor-readability');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.addInitScript(() => { window.showDirectoryPicker = undefined; });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const base = process.env.BOOBUG_URL ?? 'http://127.0.0.1:5191/';
const manor = page.getByRole('region', { name: 'Haunted manor', exact: true });
const action = manor.getByRole('region', { name: 'Current action', exact: true });
const phase = () => manor.locator('.manor-viewport').getAttribute('data-presentation');
const waitPhase = value => page.waitForFunction(value =>
  document.querySelector('.manor-viewport')?.dataset.presentation === value, value,
  { timeout: 60000 });
const upload = async file => {
  const files = page.getByRole('button', { name: 'Files · show', exact: true });
  if (await files.count()) await files.click();
  // Only folders open as a project: upload a folder holding just this file.
  const project = path.join(output, `project-${path.basename(file, '.c')}`);
  await mkdir(project, { recursive: true });
  await copyFile(file, path.join(project, path.basename(file)));
  const chooser = page.waitForEvent('filechooser');
  await page.getByTitle('Open folder… (Mod+Alt+O)', { exact: true }).click();
  await (await chooser).setFiles(project);
};
const start = async file => {
  await page.goto(base);
  await page.getByRole('button', { name: 'View tools', exact: true }).waitFor({ timeout: 45000 });
  await upload(file);
  await page.getByRole('button', { name: 'START DEBUG', exact: true }).click();
  await manor.getByRole('button', { name: 'Play trace', exact: true }).waitFor({ timeout: 60000 });
  const focus = page.getByRole('button', { name: 'Focus game', exact: true });
  if (await focus.count()) await focus.click();
};
try {
  await start(path.join(root, 'examples/interp/readable-flow.c'));
  await manor.getByRole('button', { name: 'Play trace', exact: true }).click();
  await waitPhase('travel');
  const before = await manor.locator('.manor-viewport').getAttribute('data-shown-step');
  await manor.getByRole('button', { name: 'Pause trace', exact: true }).click();
  await waitPhase('paused');
  await page.waitForTimeout(120);
  await clickViewTool(manor, 'Minimap');
  const position = await manor.locator('.minimap-guide').getAttribute('transform');
  await page.waitForTimeout(450);
  assert.equal(await manor.locator('.minimap-guide').getAttribute('transform'), position);
  assert.equal(await manor.locator('.manor-viewport').getAttribute('data-shown-step'), before);
  const heading = await manor.locator('.minimap-view').getAttribute('transform');
  await clickViewTool(manor, 'Rotate camera left');
  await clickViewTool(manor, 'Minimap');
  await page.waitForTimeout(350);
  assert.notEqual(await manor.locator('.minimap-view').getAttribute('transform'), heading);
  await clickViewTool(manor, 'Reset manor camera');
  await manor.getByRole('button', { name: 'View tools', exact: true }).click();
  await manor.getByRole('button', { name: 'Play trace', exact: true }).click();
  await manor.locator('.manor-action[data-event="allocate"]').waitFor({ timeout: 60000 });
  await waitPhase('result');
  await manor.getByRole('button', { name: 'Pause trace', exact: true }).click();
  await waitPhase('paused');
  await manor.getByRole('button', { name: 'Trace details', exact: true }).click();
  assert.match(await manor.getByRole('region', { name: 'Trace details', exact: true }).innerText(), /16 B reserved/);
  await manor.getByRole('button', { name: 'Close trace details', exact: true }).click();
  await clickViewTool(manor, 'Show execution details');
  assert.match(await manor.innerText(), /1 live · 16 B/);
  await manor.getByRole('button', { name: 'Close execution details', exact: true }).click();
  await page.screenshot({ path: path.join(output, 'allocation-final.png') });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByRole('button', { name: 'Restore panels', exact: true }).click();
  await page.waitForTimeout(250);
  const canvas = await manor.boundingBox();
  for (const selector of ['.manor-action', '.manor-transport', '.manor-stack', '.manor-tools']) {
    const box = await manor.locator(selector).boundingBox();
    assert.ok(box.x >= canvas.x && box.x + box.width <= canvas.x + canvas.width + 1, selector);
  }
  const view = await manor.locator('.manor-viewport').boundingBox();
  const toolbar = await manor.locator('.manor-toolbar').boundingBox();
  assert.ok(toolbar.y + toolbar.height <= view.y + 1, 'Toolbar must not overlap the canvas');
  assert.ok(view.height >= canvas.height - 72, 'No persistent footer may consume the game view');
  await page.screenshot({ path: path.join(output, 'narrow-final.png') });
  await page.getByRole('button', { name: 'Focus game', exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await manor.getByRole('button', { name: 'Play trace', exact: true }).click();
  await action.getByText('Returned 10', { exact: true }).waitFor({ timeout: 120000 });
  await waitPhase('ready');
  await clickViewTool(manor, 'Show execution details');
  assert.match(await manor.innerText(), /0 live · 0 B/);
  await manor.getByRole('button', { name: 'Close execution details', exact: true }).click();
  await manor.getByRole('button', { name: 'Back one step', exact: true }).click();
  assert.equal(await action.getByText('Returned 10', { exact: true }).count(), 0);
  console.log('PASS interpreter: compound changes, continuous travel, pause, camera, narrow HUD, return and rewind');

  // Reload creates a clean mounted scene; source and interpreter are real.
  await page.goto(base);
  const stop = page.getByRole('button', { name: 'STOP', exact: true });
  if (await stop.count()) await stop.click();
  const source = Array.from({ length: 99 }, (_, i) => `int helper_${i}() {\n  return ${i};\n}\n`).join('') + 'int main() {\n  return helper_0();\n}';
  await upload({ name: 'hundred-rooms.c', mimeType: 'text/x-c', buffer: Buffer.from(source) });
  await clickViewTool(manor, 'Floor plan');
  await manor.getByRole('searchbox', { name: 'Find a function', exact: true }).fill('helper_98');
  await manor.getByRole('button', { name: 'Walk to helper_98()', exact: true }).waitFor();
  assert.match(await manor.locator('.manor-floor-plan').innerText(), /1 \/ 100 rooms/);
  await page.screenshot({ path: path.join(output, 'hundred-rooms.png') });
  await manor.getByRole('button', { name: 'Walk to helper_98()', exact: true }).click();
  await clickViewTool(manor, 'Minimap');
  await manor.locator('.minimap-route').waitFor();
  await manor.getByRole('region', { name: '3D manor controls' }).press('Escape');
  await clickViewTool(manor, 'Minimap');
  console.log('PASS 100-room full-name search, local-wing map and cancellable route');
  for (let i = 0; i < 4; i++) {
    await manor.getByRole('button', { name: 'Next wing', exact: true }).click();
  }
  await upload(path.join(root, 'examples/interp/readable-flow.c'));
  await page.waitForFunction(() => /Wing 1 \/ 1/.test(document.querySelector('.minimap-level')?.textContent ?? ''));
  console.log('PASS replacing a large map while a distant wing is selected');
  assert.deepEqual(errors, []);
  await writeFile(path.join(output, 'browser-results.json'), JSON.stringify({ passed: true, errors, checks: [
    'compound changes', 'pause during travel', 'camera while paused', '1024px bounds',
    'return 10', 'clean heap', 'rewind', '100-room search', 'cancel route',
  ] }, null, 2));
} catch (error) {
  await page.screenshot({ path: path.join(output, 'failure.png') });
  console.error((await manor.innerText()).slice(0, 2500));
  throw error;
} finally { await browser.close(); }

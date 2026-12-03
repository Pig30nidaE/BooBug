// Record a real UI edit/apply/play flow with the repository's C example.
import assert from 'node:assert/strict';
import { copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { openViewTools } from './manor-browser-tools.mjs';
const outputRoot = process.env.BOOBUG_OUTPUT_DIR ?? process.env.KIROCREW_SCRATCH;
if (!outputRoot) throw new Error('Set BOOBUG_OUTPUT_DIR to a writable output directory.');
const output = path.resolve(outputRoot, 'manor-coding-loop');
await mkdir(output, { recursive: true });
const { chromium } = await import(process.env.BOOBUG_PLAYWRIGHT ?? 'playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 },
    recordVideo: { dir: output, size: { width: 1280, height: 800 } } });
  await context.addInitScript(() => { window.showDirectoryPicker = undefined; });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(process.env.BOOBUG_URL ?? 'http://127.0.0.1:5191/');
    await page.getByRole('button', { name: 'View tools', exact: true }).waitFor({ timeout: 45000 });
    // Only folders open as a project: upload a folder holding just this example.
    const project = path.join(output, 'project');
    await mkdir(project, { recursive: true });
    await copyFile(path.resolve('examples/interp/readable-flow.c'),
      path.join(project, 'readable-flow.c'));
    const chooser = page.waitForEvent('filechooser');
    await page.getByTitle('Open folder… (Mod+Alt+O)', { exact: true }).click();
    await (await chooser).setFiles(project);
    await page.getByRole('button', { name: 'START DEBUG', exact: true }).click();
    const manor = page.getByRole('region', { name: 'Haunted manor', exact: true });
    await openViewTools(manor);
    await manor.getByRole('combobox', { name: 'Playback speed', exact: true }).selectOption('4');
    await manor.getByRole('button', { name: 'Edit room', exact: true }).click();
    const bench = page.getByRole('region', { name: 'Coding workbench', exact: true });
    await bench.getByRole('spinbutton', { name: 'input initial value', exact: true }).fill('4');
    await page.screenshot({ path: path.join(output, 'draft-final.png') });
    await bench.getByRole('button', { name: 'Apply changes', exact: true }).click();
    await bench.getByText('No draft changes', { exact: true }).waitFor();
    await bench.getByRole('button', { name: 'Close workbench', exact: true }).click();
    await manor.getByRole('button', { name: 'Play trace', exact: true }).click();
    await manor.getByText('Returned 12', { exact: true }).waitFor({ timeout: 60000 });
    await page.waitForFunction(() => document.querySelector('.manor-viewport')?.dataset.presentation === 'ready');
    await page.screenshot({ path: path.join(output, 'result-final.png') });
    assert.deepEqual(errors, []);
    console.log('PASS real example: input 3 → 4, apply, memory, calls, free, return 12');
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'recording-failure.png') });
    console.error((await page.locator('body').innerText()).slice(0, 6000));
    console.error(errors);
    throw error;
  } finally {
    await context.close();
    console.log('VIDEO', await page.video().path());
  }
} finally {
  await browser.close();
}

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { clickViewTool } from './manor-browser-tools.mjs';

const output = process.env.BOOBUG_OUTPUT_DIR ?? process.env.KIROCREW_SCRATCH;
if (!output) throw new Error('Set BOOBUG_OUTPUT_DIR or KIROCREW_SCRATCH.');
await mkdir(output, { recursive: true });
const { chromium } = await import(process.env.BOOBUG_PLAYWRIGHT ?? 'playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(process.env.BOOBUG_URL ?? 'http://127.0.0.1:5193/');
  await page.getByRole('button', { name: 'View tools', exact: true }).waitFor({ timeout: 45000 });
  const focus = page.getByRole('button', { name: 'Focus game', exact: true });
  if (await focus.isVisible()) await focus.click();
  await clickViewTool(page, 'Wardrobe');
  const dialog = page.getByRole('dialog', { name: 'Character wardrobe', exact: true });
  await dialog.getByRole('button', { name: 'Character', exact: true }).click();
  await dialog.getByRole('button', { name: 'Plague doctor', exact: true }).click();
  await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
  assert.equal(await page.locator('.manor-hotbar:visible').count(), 0);
  await page.screenshot({ path: path.join(output, 'wardrobe-integration.png') });
  await dialog.press('Escape');
  console.log('PASS wardrobe applies without overlapping the code hotbar');

  const source = 'int main() {\n  int input = 3;\n  int output = input + 2;\n  return output;\n}\n';
  await page.evaluate(async text => {
    const { actions, whenRestored } = await import('/src/state/app-store.ts');
    await whenRestored;
    actions.openProject({ name: 'verify-project', access: 'readonly', notice: null,
        entries: [{ path: 'main.c', text: text }] }, null);
  }, source);
  const read = () => page.evaluate(async () => {
    const { store } = await import('/src/state/app-store.ts');
    const state = store.getState();
    return {
      source: state.session?.source, selected: state.session?.selected,
      text: state.files.find(file => file.id === state.openFileId)?.text,
      exit: state.session?.log.at(-1)?.returnValue,
      native: state.native.status, recorded: state.session?.sourceFiles,
    };
  });
  async function until(predicate) {
    for (let attempt = 0; attempt < 300; attempt++) {
      const state = await read();
      if (predicate(state)) return state;
      await page.waitForTimeout(100);
    }
    assert.fail(JSON.stringify(await read()));
  }
  const manor = page.getByRole('region', { name: 'Haunted manor', exact: true });
  await clickViewTool(manor, 'Floor plan');
  await manor.getByRole('button', { name: 'Walk to main()', exact: true }).click();
  const hotbar = manor.getByRole('toolbar', { name: 'Code spell hotbar', exact: true });
  await hotbar.getByTitle('Configure & place Chest (1)', { exact: true }).click();
  await manor.getByRole('textbox', { name: 'Variable name', exact: true }).fill('mergedValue');
  await manor.getByRole('textbox', { name: 'Initial value', exact: true }).fill('9');
  await manor.getByRole('button', { name: 'Place', exact: true }).click();
  await until(state => state.text?.includes('int mergedValue = 9;'));
  await hotbar.getByRole('button', { name: /Undo/ }).click();
  await until(state => state.text === source);
  await hotbar.getByRole('button', { name: /Redo/ }).click();
  await until(state => state.text?.includes('int mergedValue = 9;'));
  await hotbar.getByRole('button', { name: /Undo/ }).click();
  await until(state => state.text === source);
  console.log('PASS flow-room code placement, undo and redo');

  await page.locator('.btn-run').click();
  await page.waitForFunction(() =>
    document.querySelector('.mode-pill')?.textContent === 'DEBUG · PLAY', null, { timeout: 30000 });
  assert.equal((await read()).source, source);
  assert.ok((await read()).recorded?.length);
  assert.equal(await manor.getAttribute('data-room-flow'), 'true');
  assert.equal(await page.locator('.manor-viewport').getAttribute('data-view'), 'orbit');
  await manor.getByRole('button', { name: 'Step in', exact: true }).click();
  await until(state => state.selected > 0);
  console.log('PASS live LLDB start and step preserve the accepted source');

  const pausedStep = (await read()).selected;
  await manor.getByRole('button', { name: 'Inspect values', exact: true }).click();
  await manor.getByRole('region', { name: 'Frame values', exact: true }).waitFor();
  assert.equal((await read()).selected, pausedStep, 'Inspection does not execute code');
  await manor.getByRole('button', { name: 'Close execution details', exact: true }).click();
  await page.locator('.manor-viewport').focus();
  await page.keyboard.press('KeyW');
  await page.waitForFunction(() => document.querySelector('.mode-pill')?.textContent === 'DEBUG · EXPLORE');
  await page.screenshot({ path: path.join(output, 'room-flow-exploration.png') });
  await manor.getByRole('button', { name: 'Focus execution', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.mode-pill')?.textContent === 'DEBUG · PLAY');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal((await read()).selected, pausedStep, 'Refocusing does not advance live LLDB');
  await page.screenshot({ path: path.join(output, 'room-flow-integration.png') });
  console.log('PASS room-flow inspection, manual exploration and execution refocus');

  await clickViewTool(page, 'Edit room');
  const workbench = page.getByRole('region', { name: 'Coding workbench', exact: true });
  const input = workbench.getByRole('spinbutton', { name: 'input initial value', exact: true });
  await input.fill('4');
  assert.equal((await read()).source, source);
  await workbench.getByRole('button', { name: 'Discard draft', exact: true }).click();
  assert.equal((await read()).text, source);
  await input.fill('5');
  await workbench.getByRole('button', { name: 'Apply and run again', exact: true }).click();
  await until(state => state.source?.includes('input = 5') && state.native === 'idle');
  await page.screenshot({ path: path.join(output, 'coding-integration.png') });
  console.log('PASS discard and native apply');
  await workbench.getByRole('button', { name: 'Close workbench', exact: true }).click();
  const next = page.getByRole('button', { name: 'Next change', exact: true });
  const previous = (await read()).selected;
  await next.click();
  await until(state => state.selected > previous);
  console.log('PASS Next change advances live LLDB');
  await manor.getByRole('button', { name: 'Run to end', exact: true }).click();
  await until(state => state.exit === 7);
  console.log('PASS native exit value 7');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

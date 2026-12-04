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
    const { executionRun } = await import('/src/state/session-actions.ts');
    const state = store.getState();
    const session = executionRun(state).session;
    return {
      source: session?.source, selected: session?.selected,
      text: state.files.find(file => file.id === state.openFileId)?.text,
      exit: session?.log.at(-1)?.returnValue,
      native: state.native.status, recorded: session?.sourceFiles,
      mode: state.mode, owner: state.debugFileId, active: state.openFileId, tabs: state.openTabs,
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
  const canvasSize = () => page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const host = document.querySelector('.manor-viewport');
    const canvas = host.querySelector('canvas');
    return [host.clientWidth, host.clientHeight, canvas.width, canvas.height];
  });
  const codeToolsButton = manor.getByRole('button', { name: 'Code tools', exact: true });
  await clickViewTool(manor, 'Floor plan');
  await manor.getByRole('button', { name: 'Walk to main()', exact: true }).click();
  const hotbar = manor.getByRole('toolbar', { name: 'Code spell hotbar', exact: true });
  await hotbar.waitFor();
  const fullCanvas = await canvasSize();
  await codeToolsButton.click();
  assert.equal(await hotbar.count(), 0);
  assert.deepEqual(await canvasSize(), fullCanvas);
  await codeToolsButton.click();
  await hotbar.waitFor();
  assert.deepEqual(await canvasSize(), fullCanvas);
  await hotbar.getByTitle('Configure & place Chest (1)', { exact: true }).click();
  await manor.getByRole('textbox', { name: 'Variable name', exact: true }).waitFor();
  assert.deepEqual(await canvasSize(), fullCanvas, 'The composer must not resize the game');
  await manor.getByRole('textbox', { name: 'Variable name', exact: true }).fill('mergedValue');
  await manor.getByRole('textbox', { name: 'Initial value', exact: true }).fill('9');
  await manor.getByRole('button', { name: 'Place', exact: true }).click();
  assert.deepEqual(await canvasSize(), fullCanvas, 'Placing code must not resize the game');
  await until(state => state.text?.includes('int mergedValue = 9;'));
  await hotbar.getByRole('button', { name: /Undo/ }).click();
  await until(state => state.text === source);
  await hotbar.getByRole('button', { name: /Redo/ }).click();
  await until(state => state.text?.includes('int mergedValue = 9;'));
  await hotbar.getByRole('button', { name: /Undo/ }).click();
  await until(state => state.text === source);
  await page.getByRole('button', { name: 'Code panel · show', exact: true }).click();
  await hotbar.getByTitle('Configure & place Block (7)', { exact: true }).click();
  await manor.locator('.manor-range').waitFor();
  assert.equal(await page.locator('.manor-workspace > .dock').count(), 0, 'The range picker stays above the game');
  assert.deepEqual(await canvasSize(), fullCanvas);
  await manor.locator('.manor-range').getByRole('button', { name: 'Cancel', exact: true }).click();
  await manor.locator('.manor-offer').click();
  await manor.getByRole('textbox', { name: 'Edit C line', exact: true }).waitFor();
  assert.deepEqual(await canvasSize(), fullCanvas);
  await manor.getByRole('button', { name: 'Close code preview', exact: true }).click();
  assert.deepEqual(await canvasSize(), fullCanvas);
  console.log('PASS flow-room code placement, undo and redo');

  // Real movement through the doorway, including the optional editing panel.
  const stableUntilRoom = async label => {
    const sizes = await page.evaluate(async label => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const host = document.querySelector('.manor-viewport');
      const canvas = host.querySelector('canvas');
      const sizes = new Set();
      const deadline = performance.now() + 20000;
      for (;;) {
        sizes.add([host.clientWidth, host.clientHeight, canvas.width, canvas.height].join('x'));
        if (document.querySelector('.manor-location')?.textContent === label) return [...sizes];
        if (performance.now() >= deadline) throw new Error(`Did not reach ${label}`);
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
    }, label);
    assert.equal(sizes.length, 1, `Canvas resized at a doorway: ${sizes.join(', ')}`);
    return sizes[0];
  };
  await codeToolsButton.click();
  for (const codeTools of [false, true]) {
    await clickViewTool(manor, 'Floor plan');
    await manor.getByRole('button', { name: 'Walk to main()', exact: true }).click();
    await manor.locator('.manor-viewport').press('KeyF');
    await clickViewTool(manor, 'Entry corridor');
    if (codeTools) await codeToolsButton.click();
    const outside = await stableUntilRoom('Entry corridor');
    assert.equal(outside, fullCanvas.join('x'));
    await manor.getByRole('button', { name: 'Cancel route to Entry corridor', exact: true }).click();
    await page.keyboard.down('KeyW');
    try { assert.equal(await stableUntilRoom('main()'), outside, 'Re-entering must retain the same viewport'); }
    finally { await page.keyboard.up('KeyW'); }
    assert.equal(await manor.locator('.manor-hotbar:visible').count(), Number(codeTools));
    if (codeTools) await codeToolsButton.click();
  }
  console.log('PASS stable canvas and drawing buffer across room entry and exit');
  await page.setViewportSize({ width: 640, height: 850 });
  const narrowCanvas = await canvasSize();
  await codeToolsButton.click();
  await hotbar.getByTitle('Configure & place Chest (1)', { exact: true }).click();
  await manor.getByRole('textbox', { name: 'Variable name', exact: true }).waitFor();
  assert.deepEqual(await canvasSize(), narrowCanvas);
  await manor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await codeToolsButton.click();
  await page.setViewportSize({ width: 1440, height: 900 });
  assert.deepEqual(await canvasSize(), fullCanvas);

  await page.locator('.btn-run').click();
  await page.waitForFunction(() =>
    document.querySelector('.mode-pill')?.textContent === 'DEBUG · PLAY', null, { timeout: 30000 });
  assert.equal((await read()).source, source);
  assert.ok((await read()).recorded?.length);
  const waitOrbit = () => page.waitForFunction(() =>
    document.querySelector('.manor-viewport')?.getAttribute('data-view') === 'orbit');
  await waitOrbit();
  await manor.getByRole('button', { name: 'Step in', exact: true }).click();
  await until(state => state.selected > 0);
  console.log('PASS live LLDB start and step preserve the accepted source');

  const pausedStep = (await read()).selected;
  await manor.getByRole('button', { name: 'Inspect values', exact: true }).click();
  await manor.getByRole('region', { name: 'Frame values', exact: true }).waitFor();
  assert.equal((await read()).selected, pausedStep, 'Inspection does not execute code');
  await manor.getByRole('button', { name: 'Close execution details', exact: true }).click();
  const panelLayout = () => page.evaluate(() => ({
    dock: document.querySelector('.manor-workspace > .dock')?.getBoundingClientRect().width ?? 0,
    width: document.querySelector('.manor-map-frame')?.getBoundingClientRect().width,
    savedWidth: document.querySelector('.manor-workspace')?.style.getPropertyValue('--dock-width'),
    view: [document.querySelector('.manor-viewport')?.clientWidth, document.querySelector('.manor-viewport')?.clientHeight],
  }));
  const assertClearCanvas = () => page.evaluate(() => {
    const view = document.querySelector('.manor-viewport').getBoundingClientRect();
    for (const panel of document.querySelectorAll(
      '.manor-toolbar, .manor-utility',
    )) {
      const box = panel.getBoundingClientRect();
      if (Math.min(box.right, view.right) - Math.max(box.left, view.left) > 1 &&
        Math.min(box.bottom, view.bottom) - Math.max(box.top, view.top) > 1) {
        throw new Error(`${panel.className} overlaps the manor canvas`);
      }
    }
  });
  const beforeWalk = await panelLayout();
  assert.equal(beforeWalk.dock, 0, 'The focused game starts without a code panel');
  assert.ok(await manor.locator('.manor-viewport').evaluate(view =>
    view.clientHeight >= view.closest('.manor-play').clientHeight - 72), 'Persistent toolbar only');
  await page.locator('.manor-viewport').focus();
  await page.keyboard.press('KeyW');
  await page.waitForFunction(() => document.querySelector('.mode-pill')?.textContent === 'DEBUG · EXPLORE');
  assert.deepEqual(await panelLayout(), beforeWalk, 'Walking must not open or resize the code panel');
  await assertClearCanvas();
  await waitOrbit();
  await page.screenshot({ path: path.join(output, 'debug-orbit-exploration.png') });
  await manor.getByRole('button', { name: 'Focus execution', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.mode-pill')?.textContent === 'DEBUG · PLAY');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal((await read()).selected, pausedStep, 'Refocusing does not advance live LLDB');
  await waitOrbit();
  assert.deepEqual(await panelLayout(), beforeWalk, 'Refocusing must retain the layout');
  await page.screenshot({ path: path.join(output, 'debug-orbit-integration.png') });
  console.log('PASS orbit inspection, manual exploration and execution refocus');

  await page.getByRole('button', { name: 'Code panel · show', exact: true }).click();
  await page.locator('.manor-workspace > .dock').waitFor();
  const split = await panelLayout();
  assert.ok(split.dock > 0);
  assert.deepEqual(split.view, beforeWalk.view, 'Opening the source editor must not resize the game');
  await page.locator('.manor-viewport').focus();
  await page.keyboard.press('KeyW');
  await page.waitForFunction(() => document.querySelector('.mode-pill')?.textContent === 'DEBUG · EXPLORE');
  assert.deepEqual(await panelLayout(), split, 'Walking must preserve an open editor width');
  await manor.getByRole('button', { name: 'Focus execution', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.mode-pill')?.textContent === 'DEBUG · PLAY');
  assert.deepEqual(await panelLayout(), split, 'Refocusing must preserve an open editor width');
  await assertClearCanvas();
  await page.getByRole('button', { name: 'Close code panel', exact: true }).click();
  await clickViewTool(manor, 'Minimap');
  await manor.getByRole('complementary', { name: 'Live minimap', exact: true }).waitFor();
  await assertClearCanvas();
  await manor.getByRole('button', { name: 'Close minimap', exact: true }).click();
  console.log('PASS fixed panel widths and non-overlapping debug chrome');

  const beforeWorkbench = await canvasSize();
  await clickViewTool(page, 'Edit room');
  const workbench = page.getByRole('region', { name: 'Coding workbench', exact: true });
  await workbench.waitFor();
  assert.deepEqual(await canvasSize(), beforeWorkbench, 'Opening the workbench must not resize the game');
  await assertClearCanvas();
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

  await page.locator('.btn-stop').click();
  const multiSource = 'int helper(int n);\nint main(void) {\n  int n = 3;\n  int output = helper(n);\n  return output;\n}\n';
  await page.evaluate(async text => {
    const { actions } = await import('/src/state/app-store.ts');
    actions.openProject({ name: 'tab-independence', access: 'readonly', notice: null,
      entries: [
        { path: 'main.c', text },
        { path: 'helper.c', text: 'int helper(int n) {\n  return n + 2;\n}\n' },
      ] }, null);
  }, multiSource);
  await page.getByRole('button', { name: 'START DEBUG', exact: true }).click();
  const started = await until(state => state.mode === 'debug' && state.source === multiSource);
  const showCode = page.getByRole('button', { name: 'Code panel · show', exact: true });
  if (await showCode.isVisible()) await showCode.click();
  const fullDebugCanvas = await canvasSize();
  await page.getByRole('button', { name: 'Close main.c', exact: true }).click();
  const closed = await until(state => state.tabs.length === 0);
  assert.equal(closed.active, null);
  assert.equal(closed.owner, started.owner);
  assert.equal(closed.mode, 'debug');
  assert.equal(closed.selected, started.selected);
  assert.deepEqual(await canvasSize(), fullDebugCanvas);
  await manor.getByRole('button', { name: 'Step in', exact: true }).click();
  const stepped = await until(state => state.selected > closed.selected);
  assert.deepEqual(stepped.tabs, [], 'Stepping must not reopen the entry tab');
  await manor.getByRole('button', { name: 'Back one step', exact: true }).click();
  await until(state => state.selected === closed.selected && state.tabs.length === 0);
  const showFiles = page.getByRole('button', { name: 'Files · show', exact: true });
  if (await showFiles.isVisible()) await showFiles.click();
  await page.locator('.ex-name[title="helper.c"]').click();
  const helperOpened = await until(state => state.tabs.length === 1 && state.active?.endsWith('/helper.c'));
  assert.equal(helperOpened.owner, started.owner);
  assert.equal(helperOpened.selected, closed.selected);
  await page.locator('.ex-name[title="main.c"]').click();
  await page.locator('.ex-name[title="helper.c"]').click();
  await page.getByRole('button', { name: 'Close main.c', exact: true }).click();
  const inactiveClosed = await until(state => state.tabs.length === 1 && state.active?.endsWith('/helper.c'));
  assert.equal(inactiveClosed.owner, started.owner);
  await manor.getByRole('button', { name: 'Step in', exact: true }).click();
  const replayed = await until(state => state.selected === stepped.selected);
  assert.deepEqual(replayed.tabs, inactiveClosed.tabs);
  await manor.getByRole('button', { name: 'Run to end', exact: true }).click();
  const finished = await until(state => state.exit === 5);
  assert.deepEqual(finished.tabs, inactiveClosed.tabs, 'Running must not reopen or switch tabs');
  assert.equal(finished.active, inactiveClosed.active);
  assert.equal(finished.owner, started.owner);
  await page.getByRole('button', { name: 'Close helper.c', exact: true }).click();
  await until(state => state.tabs.length === 0 && state.mode === 'debug' && state.exit === 5);
  await page.locator('.btn-stop').click();
  await until(state => state.mode === 'edit');
  console.log('PASS live LLDB continues while active, inactive and final editor tabs are closed');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

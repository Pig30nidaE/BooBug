// Real browser verification; reuse an existing Playwright installation.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { clickViewTool, openViewTools } from './manor-browser-tools.mjs';
const outputRoot = process.env.BOOBUG_OUTPUT_DIR ?? process.env.KIROCREW_SCRATCH;
if (!outputRoot) throw new Error('Set BOOBUG_OUTPUT_DIR to a writable output directory.');
const output = path.resolve(outputRoot, 'manor-coding-loop');
await mkdir(output, { recursive: true });
const { chromium } = await import(process.env.BOOBUG_PLAYWRIGHT ?? 'playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const source = 'int main() {\n  int input = 3;\n  int storage = malloc(16);\n  if (input > 2) {\n    input = input + 2;\n  }\n  free(storage);\n  return input;\n}\n';
  const manor = page.getByRole('region', { name: 'Haunted manor', exact: true });
  const workbench = page.getByRole('region', { name: 'Coding workbench', exact: true });
  const state = () => page.evaluate(async () => {
    const { store } = await import(window.codingTestModule);
    const s = store.getState();
    return { text: s.files.find(f => f.id === s.openFileId)?.text,
      source: s.session?.source, step: s.session?.selected,
      snapshot: s.session?.log[s.session.selected], error: s.sourceError,
      native: s.native, recorded: s.session?.native };
  });
  const settled = () => page.waitForFunction(() => {
    const view = document.querySelector('.manor-viewport');
    return view?.dataset.presentation === 'ready' || view?.dataset.presentation === 'paused';
  }, undefined, { timeout: 30000 });
  const editCode = async text => {
    await workbench.getByRole('button', { name: 'Open code editor', exact: true }).click();
    const editor = page.locator('.cm-content');
    await editor.click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.insertText(text);
  };
  try {
    await page.goto(process.env.BOOBUG_URL ?? 'http://127.0.0.1:5191/');
    await manor.getByRole('button', { name: 'View tools', exact: true }).waitFor({ timeout: 45000 });
    await page.evaluate(async source => {
      window.codingTestModule = performance.getEntriesByType('resource')
        .filter(entry => /\/src\/state\/app-store\.ts(?:\?|$)/.test(entry.name)).at(-1).name;
      const { actions, whenRestored } = await import(window.codingTestModule);
      await whenRestored;
      actions.openProject({ name: 'verify-project', access: 'readonly', notice: null,
        entries: [{ path: 'main.c', text: source }] }, null); actions.startDebug();
    }, source);
    await clickViewTool(manor, 'Edit room');
    await workbench.getByRole('spinbutton', { name: 'input initial value', exact: true }).fill('4');
    assert.match(await workbench.innerText(), /Draft changes/);
    assert.match((await state()).text, /input = 4/);
    assert.equal((await state()).source, source);
    const frozen = (await state()).snapshot;
    await workbench.getByRole('spinbutton', { name: 'input initial value', exact: true }).fill('-1');
    const invalidNumber = workbench.getByText('Enter a whole number from 0 to 2147483647.',
      { exact: true });
    await invalidNumber.waitFor();
    assert.match((await state()).text, /input = 4/);
    await editCode(source.replace('input = 3', 'input = 5'));
    await invalidNumber.waitFor({ state: 'hidden' });
    assert.equal(await workbench.getByRole('spinbutton', { name: 'input initial value', exact: true }).inputValue(), '5');
    assert.deepEqual((await state()).snapshot, frozen);
    await workbench.getByRole('button', { name: 'Discard draft', exact: true }).click();
    assert.equal((await state()).text, source);
    await workbench.getByRole('spinbutton', { name: 'input initial value', exact: true }).fill('4');
    await workbench.getByRole('button', { name: 'Apply changes', exact: true }).click();
    await page.waitForFunction(async () => {
      const { store } = await import(window.codingTestModule);
      return store.getState().session?.source.includes('input = 4');
    });
    console.log('PASS shared object/code draft, stale warning reset, unchanged trace, discard and interpreter apply');
    const accepted = await state();
    await editCode('int main() { int input = ; }');
    await workbench.getByRole('button', { name: 'Apply changes', exact: true }).click();
    await workbench.getByRole('alert').waitFor();
    assert.equal((await state()).source, accepted.source);
    assert.deepEqual((await state()).snapshot, accepted.snapshot);
    await workbench.getByRole('button', { name: 'Discard draft', exact: true }).click();
    assert.equal((await state()).text, accepted.source);
    await page.screenshot({ path: path.join(output, 'workbench.png') });
    await workbench.getByRole('button', { name: 'Close workbench', exact: true }).click();
    await openViewTools(manor);
    await manor.getByRole('combobox', { name: 'Playback speed', exact: true }).selectOption('4');
    await manor.getByRole('button', { name: 'Next change', exact: true }).click();
    await settled();
    const beforeRewind = await state();
    assert.ok(beforeRewind.step > 0);
    await manor.getByRole('button', { name: 'Back one step', exact: true }).click();
    assert.ok((await state()).step < beforeRewind.step);
    assert.equal((await state()).text, accepted.source);
    console.log('PASS invalid source preserves trace; rewind keeps source; speed and next change');
    await page.setViewportSize({ width: 900, height: 720 });
    await clickViewTool(manor, 'Edit room');
    const box = await workbench.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 900 && box.y + box.height <= 720);
    await page.screenshot({ path: path.join(output, 'narrow.png') });
    assert.ok(box.width >= 300, 'Workbench remains usable beside the editor');
    assert.equal((await state()).error, null);
    await page.setViewportSize({ width: 600, height: 800 });
    await page.waitForTimeout(150);
    const small = await workbench.boundingBox();
    assert.ok(small.width >= 300 && small.x + small.width <= 600);
    console.log('PASS 900px and 600px workbench; discarded errors clear');

    await workbench.getByRole('button', { name: 'Close workbench', exact: true }).click();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(async () => {
      const { actions } = await import(window.codingTestModule);
      actions.stopDebug();
      actions.openProject({ name: 'verify-project', access: 'readonly', notice: null,
        entries: [{ path: 'main.c', text: 'int main(void) {\n  int input = 3;\n  return input;\n}\n' }] }, null);
      await actions.runNative();
    });
    assert.equal((await state()).recorded, true, 'Real native bridge recorded the C file');
    await clickViewTool(manor, 'Edit room');
    await workbench.getByText('This source needs direct code editing.', { exact: true }).waitFor();
    await editCode('int main(void) {\n  int input = 4;\n  return input;\n}\n');
    await workbench.getByRole('button', { name: 'Apply and run again', exact: true }).click();
    await page.waitForFunction(async () => {
      const { store } = await import(window.codingTestModule);
      const s = store.getState();
      return s.native.status !== 'running' && s.session?.source.includes('input = 4');
    }, undefined, { timeout: 60000 });
    assert.equal((await state()).recorded, true);
    console.log('PASS real clang/LLDB recording and applying a native draft');

    await workbench.getByRole('button', { name: 'Close workbench', exact: true }).click();
    await page.evaluate(async source => {
      const { actions } = await import(window.codingTestModule);
      actions.stopDebug(); actions.openProject({ name: 'verify-project', access: 'readonly', notice: null,
        entries: [{ path: 'main.c', text: source }] }, null); actions.startDebug();
    }, await readFile('examples/interp/readable-flow.c', 'utf8'));
    await manor.getByRole('button', { name: 'Play trace', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.manor-viewport')?.dataset.presentation === 'travel');
    await manor.getByRole('region', { name: '3D manor controls', exact: true }).focus();
    await page.keyboard.press('w');
    await manor.getByRole('button', { name: 'Play trace', exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('.manor-viewport')?.dataset.presentation === 'paused');
    await clickViewTool(manor, 'Minimap');
    const coordinates = await manor.locator('.minimap-player, .minimap-guide').evaluateAll(elements =>
      elements.map(element => {
        const point = element.getAttribute('transform')?.match(/translate\(([-\d.]+)[ ,]+([-\d.]+)\)/);
        return point ? point.slice(1).map(Number) :
          [Number(element.getAttribute('cx')), Number(element.getAttribute('cy'))];
      }));
    assert.equal(coordinates.length, 2);
    assert.ok(Math.hypot(coordinates[0][0] - coordinates[1][0], coordinates[0][1] - coordinates[1][1]) < 8,
      'Manual movement starts at the visible guide');
    await page.screenshot({ path: path.join(output, 'takeover.png') });
    console.log('PASS manual takeover pauses trace at the viewed position');

    await clickViewTool(manor, 'Edit room');
    await editCode('int broken(');
    await clickViewTool(manor, 'Floor plan');
    assert.match(await manor.locator('.manor-floor-plan').innerText(), /3 \/ 3 rooms/);
    await manor.getByRole('button', { name: 'Close floor plan', exact: true }).click();
    await clickViewTool(manor, 'Edit room');
    assert.equal(await workbench.getByRole('button', { name: 'Apply changes', exact: true }).isEnabled(), true);
    await workbench.getByRole('button', { name: 'Discard draft', exact: true }).click();
    await workbench.getByRole('button', { name: 'Close workbench', exact: true }).click();
    console.log('PASS incomplete draft leaves the recorded rooms intact');

    await page.evaluate(async source => {
      const { actions, store } = await import(window.codingTestModule);
      actions.stopDebug(); actions.openProject({ name: 'verify-project', access: 'readonly', notice: null,
        entries: [{ path: 'main.c', text: source }] }, null);
      await actions.runNative();
      const log = store.getState().session.log;
      const at = log.findIndex(snapshot => snapshot.heap.some(block => !block.freed) &&
        Object.values(snapshot.frames.at(-1)?.values ?? {}).some(value => value.kind === 'aggregate'));
      if (at < 0) throw new Error('Real native array observation not found');
      actions.select(at);
    }, await readFile('examples/native/readable-memory.c', 'utf8'));
    await settled();
    await manor.getByRole('button', { name: 'Inspect values', exact: true }).click();
    assert.match(await manor.getByRole('region', { name: 'Frame values', exact: true }).innerText(), /Recorded members/);
    await manor.getByRole('button', { name: 'Close execution details', exact: true }).click();
    await page.getByRole('button', { name: 'Code panel · hide', exact: true }).click();
    await page.screenshot({ path: path.join(output, 'native-array.png') });
    console.log('PASS actual native array and allocated memory rendering');

    const heapSteps = await page.evaluate(async () => {
      const { actions, store } = await import(window.codingTestModule);
      actions.stopDebug();
      actions.openProject({ name: 'heap-inspection', access: 'readonly', notice: null,
        entries: [{ path: 'main.c', text: '#include <stdlib.h>\nint main(void) {\n  void *leak = malloc(16);\n  void *released = malloc(8);\n  free(released);\n  return leak == NULL;\n}\n' }] }, null);
      await actions.runNative();
      const log = store.getState().session.log;
      const exit = log.findLastIndex(snapshot => snapshot.status === 'terminated');
      const beforeExit = log.findLastIndex(snapshot => snapshot.status === 'running' &&
        snapshot.heap.some(block => !block.freed) && snapshot.heap.some(block => block.freed));
      if (exit < 0 || beforeExit < 0) throw new Error('Heap snapshots not recorded');
      actions.select(exit);
      return { exitStep: log[exit].step, beforeExit, beforeStep: log[beforeExit].step };
    });
    await page.waitForFunction(step => document.querySelector('.manor-viewport')?.dataset.shownStep === String(step), heapSteps.exitStep);
    await manor.getByRole('button', { name: 'Inspect values', exact: true }).click();
    const heap = manor.getByRole('region', { name: 'Recorded heap', exact: true });
    await heap.getByText(/Live at exit · Leak/).waitFor();
    assert.match(await heap.innerText(), /16 B · Live at exit · Leak/);
    assert.match(await heap.innerText(), /8 B · Freed/);
    assert.match(await heap.innerText(), /Open allocation/);
    await page.evaluate(async index => {
      const { actions } = await import(window.codingTestModule);
      actions.select(index);
    }, heapSteps.beforeExit);
    await page.waitForFunction(step => document.querySelector('.manor-viewport')?.dataset.shownStep === String(step), heapSteps.beforeStep);
    assert.match(await heap.innerText(), /16 B · Live/);
    assert.doesNotMatch(await heap.innerText(), /Live at exit|Leak/);
    assert.match(await heap.innerText(), /8 B · Freed/);
    await manor.getByRole('button', { name: 'Close execution details', exact: true }).click();
    console.log('PASS heap inspection at exit and after rewind');

    // A helper tab edits its own accepted source while the entry owns the run.
    await page.evaluate(async () => {
      const { actions } = await import(window.codingTestModule);
      actions.stopDebug();
      const id = actions.openProject({ name: 'coding-project', access: 'readonly', notice: null,
        entries: [
          { path: 'main.c', text: 'int helper(void);\nint main(void) {\n  return helper();\n}\n' },
          { path: 'helper.c', text: 'int helper(void) {\n  int value = 2;\n  return value;\n}\n' },
        ] }, null);
      await actions.runNative();
      actions.openFile(`folder:${id}/helper.c`);
    });
    await clickViewTool(manor, 'Edit room');
    // Select the helper source explicitly using its existing tab.
    await page.evaluate(async () => {
      const { actions, store } = await import(window.codingTestModule);
      const helper = store.getState().files.find(file => file.name === 'helper.c');
      actions.openFile(helper.id);
    });
    await workbench.getByRole('button', { name: 'Close workbench', exact: true }).click().catch(() => {});
    await clickViewTool(manor, 'Floor plan');
    await manor.getByRole('button', { name: 'Walk to helper()', exact: true }).click();
    await clickViewTool(manor, 'Minimap');
    await page.waitForFunction(() => document.querySelector('.minimap-location')?.textContent === 'helper()');
    await clickViewTool(manor, 'Edit room');
    await editCode('int helper(void) {\n  int value = 4;\n  return value;\n}\n');
    await workbench.getByRole('button', { name: 'Apply and run again', exact: true }).click();
    await workbench.getByText('No draft changes', { exact: true }).waitFor({ timeout: 60000 });
    assert.equal(await workbench.getByRole('button', { name: 'Discard draft', exact: true }).isEnabled(), false);
    await editCode('int helper(void) {\n  int value = 5;\n  return value;\n}\n');
    await page.getByRole('button', { name: 'Resume with edits', exact: true }).click();
    await workbench.getByText('No draft changes', { exact: true }).waitFor({ timeout: 60000 });
    assert.equal(await workbench.getByRole('button', { name: 'Discard draft', exact: true }).isEnabled(), false);
    await workbench.getByRole('button', { name: 'Close workbench', exact: true }).click();
    assert.equal(await manor.getByRole('button', { name: 'Play trace', exact: true }).isEnabled(), true);
    await page.evaluate(async () => {
      const { actions } = await import(window.codingTestModule);
      actions.openProject({ name: 'verify-project', access: 'readonly', notice: null,
        entries: [{ path: 'main.c', text: 'int main() {\n  int value = 99;\n  return value;\n}\n' }] }, null);
    });
    await clickViewTool(manor, 'Edit room');
    assert.match((await state()).text, /int helper\(void\)/);
    await workbench.getByRole('button', { name: 'Close workbench', exact: true }).click();
    console.log('PASS helper edit/apply preserves entry trace and enables playback');
    console.log('PASS toolbar apply refreshes the draft baseline; room edits stay in the displayed project');

    const fallback = await context.newPage();
    const fallbackErrors = [];
    fallback.on('pageerror', error => fallbackErrors.push(error.message));
    await fallback.route('**/assets/manor-3d/halloween/pumpkin_orange_jackolantern.glb', route => route.abort());
    await fallback.route('**/assets/manor-3d/ual2.glb', route => route.abort());
    await fallback.goto(process.env.BOOBUG_URL ?? 'http://127.0.0.1:5191/');
    await fallback.getByRole('button', { name: 'View tools', exact: true }).waitFor({ timeout: 45000 });
    await fallback.getByText('2 decorations replaced', { exact: true }).waitFor();
    await clickViewTool(fallback, 'Edit room');
    await fallback.getByRole('region', { name: 'Coding workbench', exact: true }).waitFor();
    await fallback.getByRole('button', { name: 'Close workbench', exact: true }).click();
    await fallback.evaluate(async source => {
      const url = performance.getEntriesByType('resource')
        .filter(entry => /\/src\/state\/app-store\.ts(?:\?|$)/.test(entry.name)).at(-1).name;
      const { actions, whenRestored } = await import(url);
      await whenRestored;
      actions.openProject({ name: 'verify-project', access: 'readonly', notice: null,
        entries: [{ path: 'main.c', text: source }] }, null); actions.startDebug();
    }, await readFile('examples/interp/readable-flow.c', 'utf8'));
    await openViewTools(fallback);
    await fallback.getByRole('combobox', { name: 'Playback speed', exact: true }).selectOption('4');
    await fallback.getByRole('button', { name: 'View tools', exact: true }).click();
    await fallback.getByRole('button', { name: 'Play trace', exact: true }).click();
    await fallback.getByText('Returned 10', { exact: true }).waitFor({ timeout: 60000 });
    assert.deepEqual(fallbackErrors, []);
    await fallback.close();
    const retry = await context.newPage();
    await retry.route('**/assets/manor-3d/ual1.glb', route => route.abort());
    await retry.goto(process.env.BOOBUG_URL ?? 'http://127.0.0.1:5191/');
    await retry.getByRole('button', { name: 'Try again', exact: true }).waitFor({ timeout: 45000 });
    await retry.unroute('**/assets/manor-3d/ual1.glb');
    await retry.getByRole('button', { name: 'Try again', exact: true }).click();
    await retry.getByRole('button', { name: 'View tools', exact: true }).waitFor({ timeout: 45000 });
    await retry.close();
    console.log('PASS decorative failure keeps coding available; essential failure can retry');
    assert.deepEqual(errors, []);
    console.log('PASS no unexpected page errors');
  } catch (error) {
    await page.screenshot({ path: path.join(output, 'failure.png') });
    console.error((await page.locator('body').innerText()).slice(0, 7000));
    throw error;
  }
} finally { await browser.close(); }

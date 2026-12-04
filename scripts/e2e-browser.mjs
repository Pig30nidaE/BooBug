// Browser checks for scripts/e2e.sh, run by `ego-browser nodejs`.
// e2e.sh prepends one line, `const E2E = {...};`, with target, url, native and nativeReason.
// Checks A1–A9 (app) and D1–D3 (demo) follow
// .kiro/specs/legacy-biome-dead-code-cleanup/design.md `#### PR 1 추가 B`.
// Every wait has a timeout and fails with the value it saw last. No fixed delays.

/* global E2E, taskSpace */

const TIMEOUT = 15_000;
const COMPILE_TIMEOUT = 30_000;
const ORIGIN = new URL(E2E.url).origin;
const STORAGE_TYPES =
  'indexeddb,local_storage,session_storage,cache_storage,service_workers,websql,file_systems';

function fail(message) {
  throw new Error(`[e2e] ${E2E.target}: ${message}`);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

const task = await taskSpace('boobug e2e');
const page = (await task.pages())[0] ?? (await task.newPage());

// Snapshot of the page state that most messages need.
function probe() {
  return page.evaluate(() => {
    const viewport = document.querySelector('.manor-viewport');
    return {
      mode: document.querySelector('.mode-pill')?.textContent ?? null,
      tabs: [...document.querySelectorAll('.etab-name')].map((e) => e.textContent),
      file: document.querySelector('.file-pill-name')?.textContent ?? null,
      status: document.querySelector('[data-testid="status"]')?.textContent ?? null,
      error: document.querySelector('[data-testid="error"]')?.textContent ?? null,
      viewport: viewport ? `${viewport.clientWidth}x${viewport.clientHeight}` : null,
    };
  });
}

// Waits for `fn(arg)` in the page. On timeout, fails with `what` and the current state.
async function waitFor(what, fn, arg, timeout = TIMEOUT) {
  try {
    await page.waitForFunction(fn, arg, { timeout });
  } catch (error) {
    const state = await probe().catch(() => ({}));
    fail(`timed out after ${timeout} ms waiting for ${what}. Page state: ${JSON.stringify(state)}` +
      ` (${error.message.split('\n')[0]})`);
  }
}

function waitMode(mode, timeout = TIMEOUT) {
  return waitFor(`mode ${mode}`,
    (m) => document.querySelector('.mode-pill')?.textContent === m, mode, timeout);
}

async function expectMode(mode) {
  const { mode: got } = await probe();
  assert(got === mode, `Expected ${mode}, got ${got}`);
}

function waitEnabled(selector, timeout = TIMEOUT) {
  return waitFor(`${selector} to be enabled`, (s) => {
    const el = document.querySelector(s);
    return el !== null && !el.disabled;
  }, selector, timeout);
}

// Opens a dock panel with its rail button unless it is already shown.
async function openPanel(name, selector) {
  const open = await page.evaluate((s) => document.querySelector(s) !== null, selector);
  if (open) return;
  await page.click(`.railbar .rail-btn[data-panel="${name}"]`, { label: `Open ${name} panel` });
  await waitFor(`${name} panel (${selector})`, (s) => document.querySelector(s) !== null, selector);
}

function stepNumber(status) {
  const match = /Step (\d+) \//.exec(status ?? '');
  return match === null ? null : Number(match[1]);
}

async function check(id, name, body) {
  console.log(`[e2e] ${id} ${name}`);
  await body();
  console.log(`[e2e] ${id} ok`);
}

async function loadClean(expectedTabs) {
  await page.goto('about:blank');
  console.log(`[e2e] Clearing browser storage for ${ORIGIN} (ego-browser profile;` +
    ' ego-browser has no API to create a dedicated profile)');
  await page.cdp('Storage.clearDataForOrigin', { origin: ORIGIN, storageTypes: STORAGE_TYPES });
  await page.goto(E2E.url);
  await waitFor('the mode pill', () => document.querySelector('.mode-pill') !== null);
  try {
    await page.waitForFunction((tabs) => {
      const names = [...document.querySelectorAll('.etab-name')].map((e) => e.textContent);
      return names.length === tabs.length && names.every((n, i) => n === tabs[i]);
    }, expectedTabs, { timeout: TIMEOUT });
  } catch {
    const { tabs } = await probe();
    fail(`expected editor tabs ${JSON.stringify(expectedTabs)}, got ${JSON.stringify(tabs)}.` +
      ` Browser storage for ${ORIGIN} was not clean.` +
      ` Close other ego-browser tabs on ${ORIGIN} and run again.`);
  }
}

async function firstScreen(tab) {
  await waitFor('.cm-editor', () => document.querySelector('.cm-editor') !== null);
  const s = await page.evaluate(() => ({
    manor: document.querySelector('section.manor-play') !== null,
    status: document.querySelector('[data-testid="editor-status"]') !== null,
    rail: document.querySelectorAll('.railbar .rail-btn[data-panel]').length,
    disabled: [...document.querySelectorAll('.railbar .rail-btn[data-panel]')]
      .filter((b) => b.disabled).map((b) => b.dataset.panel),
  }));
  const state = await probe();
  assert(state.mode === 'EDIT · DAY', `Expected EDIT · DAY, got ${state.mode}`);
  assert(s.manor, 'Expected section.manor-play (3D manor) in Edit mode');
  assert(s.status, 'Expected [data-testid="editor-status"]');
  assert(state.file === tab, `Expected file pill ${tab}, got ${state.file}`);
  assert(s.rail > 0, 'Expected rail buttons with data-panel');
  assert(s.disabled.length === 0, `Expected all rail buttons enabled, disabled: ${s.disabled}`);
}

// Starts debugging, waits for the manor Run to end button and runs the trace to the end.
async function runToEnd() {
  await page.click('.topbar .btn-run:not(.btn-flow)', { label: 'Start Debug' });
  await waitMode('DEBUG · PLAY', COMPILE_TIMEOUT);
  const runButton = '.manor-play button[aria-label="Run to end"]';
  await waitEnabled(runButton);
  await page.click(runButton, { label: 'Run to end' });
  await openPanel('timeline', 'section.timeline');
  await waitFor('status terminated', () => /terminated/.test(
    document.querySelector('[data-testid="status"]')?.textContent ?? ''), undefined,
  COMPILE_TIMEOUT);
}

async function stopDebug() {
  await page.click('.topbar .btn-stop', { label: 'Stop Debug' });
  await waitMode('EDIT · DAY');
}

async function noErrorToast() {
  const { error } = await probe();
  assert(error === null, `Unexpected error toast: ${error}`);
}

async function appChecks() {
  await loadClean(['lantern-sample.c']);

  await check('A1', 'first screen', () => firstScreen('lantern-sample.c'));

  await check('A2', 'rail panels', async () => {
    await openPanel('console', '[data-testid="console"]');
    await openPanel('inspector', '[data-testid="inspector"]');
    await openPanel('timeline', 'section.timeline');
  });

  await check('A3', 'help modal', async () => {
    await page.click('button[aria-label="Help"]', { label: 'Open Help' });
    await waitFor('#help-modal-title', () => document.querySelector('#help-modal-title') !== null);
    await page.keyboard.press('Escape');
    await waitFor('help modal to close on Escape',
      () => document.querySelector('#help-modal-title') === null);
  });

  await check('A4', 'example tab', async () => {
    await openPanel('files', '.ex-name[title="leak.c"]');
    await page.click('.ex-name[title="leak.c"]', { label: 'Open leak.c' });
    await waitFor('two tabs with leak.c active', () =>
      document.querySelectorAll('.etab').length === 2 &&
      document.querySelector('.file-pill-name')?.textContent === 'leak.c');
    await page.click('.etab:has-text("lantern-sample.c")', { label: 'Back to lantern-sample.c' });
    await waitFor('lantern-sample.c active',
      () => document.querySelector('.file-pill-name')?.textContent === 'lantern-sample.c');
  });

  if (!E2E.native) {
    const present = await page.evaluate(
      () => document.querySelector('.topbar .btn-run:not(.btn-flow)') !== null);
    assert(present, 'Expected the START DEBUG button');
    console.log(`[e2e] SKIPPED app native debug (A5–A9): ${E2E.nativeReason}`);
    return;
  }

  await check('A5', 'Start Debug', async () => {
    await waitEnabled('.topbar .btn-run:not(.btn-flow)');
    await page.click('.topbar .btn-run:not(.btn-flow)', { label: 'Start Debug' });
    await waitMode('DEBUG · PLAY', COMPILE_TIMEOUT);
  });

  await check('A6', 'Step in / Step out', async () => {
    await openPanel('timeline', 'section.timeline');
    const stepIn = '.manor-play button[aria-label="Step in"]';
    const stepOut = '.manor-play button[aria-label="Step out"]';
    await waitEnabled(stepIn);
    const before = stepNumber((await probe()).status);
    assert(before !== null, `Expected a Step N status, got ${(await probe()).status}`);
    await page.click(stepIn, { label: 'Step in' });
    await waitFor(`step > ${before} after Step in`, (n) => {
      const m = /Step (\d+) \//.exec(document.querySelector('[data-testid="status"]')?.textContent);
      return m !== null && Number(m[1]) > n;
    }, before, COMPILE_TIMEOUT);
    const afterIn = stepNumber((await probe()).status);
    await waitEnabled(stepOut);
    await page.click(stepOut, { label: 'Step out' });
    await waitFor(`step > ${afterIn} after Step out`, (n) => {
      const text = document.querySelector('[data-testid="status"]')?.textContent ?? '';
      const m = /Step (\d+) \//.exec(text);
      return (m !== null && Number(m[1]) > n) || /terminated/.test(text);
    }, afterIn, COMPILE_TIMEOUT);
    await expectMode('DEBUG · PLAY');
    await noErrorToast();
  });

  await check('A7', 'Explore/Play keeps the canvas', async () => {
    const toggle = '.topbar button[title^="Switch between Play"]';
    const { viewport } = await probe();
    assert(viewport !== null, 'Expected .manor-viewport');
    await page.click(toggle, { label: 'Switch to Explore' });
    await waitMode('DEBUG · EXPLORE');
    const explore = await probe();
    const dock = await page.evaluate(
      () => document.querySelector('aside.dock')?.getBoundingClientRect().width ?? 0);
    assert(dock > 0, `Expected aside.dock width > 0 in Explore, got ${dock}`);
    assert(explore.viewport === viewport,
      `Expected the manor viewport to stay ${viewport}, got ${explore.viewport}`);
    await page.click(toggle, { label: 'Switch to Play' });
    await waitMode('DEBUG · PLAY');
  });

  await check('A8', 'console help', async () => {
    await openPanel('console', '[data-testid="console"]');
    const input = '.console-input-row .console-input';
    await waitEnabled(input);
    await page.fill(input, 'help');
    await page.press(input, 'Enter');
    await waitFor('console help output with "jump <line>"', () =>
      [...document.querySelectorAll('.console-cmd-line')]
        .some((e) => e.textContent.includes('jump <line>')));
  });

  await check('A9', 'Stop Debug', async () => {
    await stopDebug();
    await noErrorToast();
  });
}

// Line number (1-based) of the first editor line that contains `text`.
async function editorLine(text) {
  await waitFor(`editor line with ${text}`, (t) => [...document.querySelectorAll('.cm-line')]
    .some((e) => e.textContent.includes(t)), text);
  return page.evaluate((t) => [...document.querySelectorAll('.cm-line')]
    .findIndex((e) => e.textContent.includes(t)) + 1, text);
}

async function demoChecks() {
  await loadClean(['main.c']);

  await check('D1', 'first screen', async () => {
    const demo = await page.evaluate(() => document.querySelector('.shell.demo-shell') !== null);
    assert(demo, 'Expected .shell.demo-shell');
    await firstScreen('main.c');
  });

  await check('D2', 'START DEBUG runs to end and shows the leak', async () => {
    const mallocLine = await editorLine('malloc(16)');
    await runToEnd();
    const { status } = await probe();
    assert(/returned 7/.test(status), `Expected "returned 7", got ${status}`);
    const leaks = await page.evaluate(
      () => document.querySelectorAll('.timeline .marker.leak').length);
    assert(leaks === 1, `Expected one .timeline .marker.leak, got ${leaks}`);
    await openPanel('console', '[data-testid="console"]');
    const warn = await page.evaluate(
      () => [...document.querySelectorAll('.console-warn')].map((e) => e.textContent));
    const pattern = new RegExp(
      `^1 block\\(s\\) were never freed: line ${mallocLine} \\(#\\d+, 16 B\\)$`);
    assert(warn.length === 1 && pattern.test(warn[0]),
      `Expected leak warning for line ${mallocLine}, got ${JSON.stringify(warn)}`);
    await stopDebug();
  });

  await check('D3', 'free(cache); removes the leak', async () => {
    const readOnly = await page.evaluate(
      () => document.querySelector('.cm-content')?.getAttribute('contenteditable') === 'false');
    if (readOnly) {
      await openPanel('files', 'button:has-text("Open sample…")');
      await page.click('button:has-text("Open sample…")', { label: 'Open sample' });
    }
    const mallocLine = await editorLine('malloc(16)');
    await page.click(`.cm-line >> nth=${mallocLine - 1}`, { label: 'malloc line' });
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('free(cache);');
    const typed = await page.evaluate((i) => document.querySelectorAll('.cm-line')[i]
      ?.textContent.replace(/\s/g, '') ?? null, mallocLine);
    assert(typed === 'free(cache);', `Expected line ${mallocLine + 1} free(cache);, got ${typed}`);
    await runToEnd();
    const { status } = await probe();
    assert(/returned 7/.test(status), `Expected "returned 7", got ${status}`);
    await openPanel('console', '[data-testid="console"]');
    const s = await page.evaluate(() => ({
      leaks: document.querySelectorAll('.timeline .marker.leak').length,
      warn: [...document.querySelectorAll('.console-warn')].map((e) => e.textContent),
    }));
    assert(s.leaks === 0, `Expected no .marker.leak after free, got ${s.leaks}`);
    assert(s.warn.length === 0,
      `Expected no leak warning after free, got ${JSON.stringify(s.warn)}`);
    await noErrorToast();
    await stopDebug();
  });
}

let passed = false;
try {
  if (E2E.target === 'app') await appChecks();
  else if (E2E.target === 'demo') await demoChecks();
  else fail(`unknown target ${E2E.target}`);
  passed = true;
} finally {
  await task.finish({ keep: [] }).catch((error) => {
    console.error(`[e2e] warning: could not close the ego-browser task space: ${error.message}`);
  });
}
if (passed) console.log(`[e2e] PASS ${E2E.target}`);

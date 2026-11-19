// Drive the packaged Code-OSS window, its native debugger and its dungeon webview.
const { chromium } = require('playwright-core');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function main() {
  const space = process.env.KIROCREW_SCRATCH || os.tmpdir();
  const profile = await fs.mkdtemp(path.join(space, 'bbw-'));
  const temp = await fs.mkdtemp(path.join(space, 'bb-test-'));
  const sample = path.join(root, 'examples/get_next_line');
  const source = path.join(temp, 'get_next_line');
  await fs.cp(sample, source, { recursive: true });
  if (process.env.BOOBUG_TEST_SEPARATE === '1') {
    const main = path.join(source, 'main.c');
    await fs.writeFile(
      main,
      (await fs.readFile(main, 'utf8')).replace(
        /^#include "get_next_line(?:_utils)?\.c"\r?\n/gm,
        '',
      ),
    );
  }
  const exe = path.join(
    root,
    'release/BooBug-darwin-arm64/BooBug.app/Contents/MacOS/VSCodium',
  );
  const child = spawn(
    exe,
    [
      source,
      '--disable-workspace-trust',
      '--skip-welcome',
      '--skip-release-notes',
      '--disable-gpu',
      '--remote-debugging-port=0',
      '--remote-debugging-address=127.0.0.1',
      '--user-data-dir=' + profile,
      '--extensions-dir=' + path.join(temp, 'extensions'),
      ...(process.env.BOOBUG_TEST_NESTED === '1' ? ['--no-sandbox'] : []),
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  let browser,
    page,
    log = '';
  child.stderr.on('data', (b) => (log = (log + b).slice(-2000)));
  async function evidence(page, name) {
    if (process.env.BOOBUG_CAPTURE_DIR) {
      await fs.mkdir(process.env.BOOBUG_CAPTURE_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(process.env.BOOBUG_CAPTURE_DIR, name + '.png'),
      });
    }
  }
  try {
    let port;
    for (let i = 0; i < 200 && !port; i++) {
      if (child.exitCode !== null) throw Error(log);
      try {
        port = (
          await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')
        ).split('\n')[0];
      } catch {
        await wait(75);
      }
    }
    assert.ok(port, 'Workbench did not start');
    browser = await chromium.connectOverCDP('http://127.0.0.1:' + port);
    const ctx = browser.contexts()[0];
    page = ctx.pages()[0] || (await ctx.waitForEvent('page'));
    await page.locator('.monaco-workbench').waitFor();
    let f;
    for (let i = 0; i < 200 && !f; i++) {
      for (const frame of page
        .frames()
        .filter((x) => x.url().startsWith('vscode-webview:'))) {
        if (
          await frame
            .locator('#world')
            .count()
            .catch(() => 0)
        ) {
          f = frame;
          break;
        }
      }
      if (!f) await wait(90);
    }
    assert.ok(f, 'Dungeon webview did not open');
    page.setDefaultTimeout(20000);
    const pin = (name) =>
      f.getByRole('button', { name: name + '()', exact: true });
    await pin('get_next_line').waitFor();
    assert.equal(await f.locator('.room-pin').count(), 11);
    const theme = await page
      .locator('.monaco-workbench')
      .evaluate((el) =>
        getComputedStyle(el)
          .getPropertyValue('--vscode-editor-background')
          .trim()
          .toLowerCase(),
      );
    assert.equal(theme, '#1f1f1f');
    // Native Explorer, real editor tabs, real workspace and the source symbol list.
    await page.locator('.part.sidebar').waitFor();
    await pin('read_line').dblclick();
    await f.locator('#symbolTitle').click();
    await f.getByRole('button', { name: /^buf ·/ }).click();
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.tab.active')].some((x) =>
        x.textContent.includes('get_next_line.c'),
      ),
    );
    await f.locator('#symbolTitle').click();
    await pin('ft_strlen').dblclick();
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.tab.active')].some((x) =>
        x.textContent.includes('get_next_line_utils.c'),
      ),
    );
    await pin('ft_strlen').click({ button: 'right' });
    await f.locator('#bp').click();
    await f.locator('#run').click();
    await f.waitForFunction(
      () =>
        document.querySelector('#where').textContent.includes('ft_strlen:48') &&
        document.querySelector('#mode').textContent === 'Debugger paused',
      {},
      { timeout: 30000 },
    );
    await page.waitForFunction(
      () =>
        document
          .querySelector('.part.sidebar')
          ?.innerText.includes('read_line') &&
        document.querySelector('.part.sidebar')?.innerText.includes('main.c'),
    );
    const locals = page.getByText('Locals', { exact: true }).first();
    await locals.dblclick();
    // Read the actual parameter from its map symbol using LLDB scopes/variables.
    await f.locator('#symbolTitle').click();
    await f.getByRole('button', { name: /^s ·/ }).click();
    await f.waitForFunction(() =>
      document.querySelector('#notice').textContent.startsWith('s = '),
    );
    console.log(
      'Paused in ft_strlen, line 48;',
      await f.locator('#notice').innerText(),
    );
    await evidence(page, 'workbench-breakpoint');
    if (process.env.BOOBUG_CAPTURE_DIR) {
      await f.getByText('Map legend', { exact: true }).click();
      await f
        .locator('#legend')
        .screenshot({
          path: path.join(process.env.BOOBUG_CAPTURE_DIR, 'map-assets.png'),
        });
      await f.getByText('Map legend', { exact: true }).click();
    }
    await page.keyboard.press('F10');
    await f.waitForFunction(() =>
      /ft_strlen:(?!48)\d+/.test(document.querySelector('#where').textContent),
    );
    console.log('Step over:', await f.locator('#where').innerText());
    await f.locator('#overview').click();
    await pin('ft_strlen').click({ button: 'right' });
    await f.locator('#bp').click();
    await page.keyboard.press('F5');
    await f.waitForFunction(
      () => document.querySelector('#mode').textContent === 'Recorded session',
      {},
      { timeout: 20000 },
    );
    await page
      .getByText(/exited with status = 0/)
      .first()
      .waitFor();
    console.log((await f.locator('#count').innerText()) + '; program exited 0');
    await f.locator('#replay').click();
    await f.waitForFunction(
      () =>
        document.querySelector('#mode').textContent === 'Recorded replay' &&
        document.querySelector('#where').textContent.length > 0,
    );
    console.log(
      'Cross-file navigation, debugger, data inspection, atlas and replay passed.',
    );
  } catch (error) {
    if (page) {
      console.error(
        'UI:',
        (
          await page
            .locator('body')
            .innerText({ timeout: 3000 })
            .catch(() => '')
        ).slice(-1000),
      );
      console.error(
        'Frames:',
        page.frames().map((f) => [f.name(), f.url().slice(0, 50)]),
      );
      await evidence(page, 'failure').catch(() => {});
    }
    console.error(log);
    throw error;
  } finally {
    if (browser) await browser.close();
    child.kill('SIGTERM');
    for (
      let i = 0;
      i < 60 && child.exitCode === null && child.signalCode === null;
      i++
    )
      await wait(60);
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 3 });
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

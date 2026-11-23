// Inspect the packaged application's BrowserWindow before its first show event.
const { _electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const root = path.join(__dirname, '..');

async function launch(profile, project, mode, name, expectedShare = 60) {
  const app = await _electron.launch({
    executablePath: path.join(root, 'release/BooBug-darwin-arm64/BooBug.app/Contents/MacOS/VSCodium'),
    args: [project, '--user-data-dir=' + profile, '--extensions-dir=' + profile + '/extensions',
      '--use-mock-keychain', '--skip-welcome', '--disable-workspace-trust', '--disable-gpu',
      ...(process.env.BOOBUG_TEST_NESTED === '1' ? ['--no-sandbox'] : [])],
  });
  try {
    const first = await app.evaluate(async ({ app, BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0] ||
        await new Promise(resolve => app.once('browser-window-created', (_, w) => resolve(w)));
      if (win.isVisible()) throw Error('Window was already visible at creation');
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('Workspace never became visible')), 45000);
        win.once('show', () => { clearTimeout(timer); resolve(); });
      });
      const [image, chrome] = await Promise.all([
        win.webContents.capturePage(),
        win.webContents.executeJavaScript(`({
          title: document.querySelector('.part.titlebar')?.offsetHeight || 0,
          sidebar: document.querySelector('.part.sidebar')?.offsetWidth || 0,
          hit: document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.tagName
        })`),
      ]);
      const content = win.webContents.mainFrame.framesInSubtree.find(frame =>
        frame.parent?.parent && frame.url.startsWith('vscode-webview:'));
      const shell = content && await content.executeJavaScript(`({
        layout: document.body.dataset.layout,
        share: document.querySelector('#divider')?.getAttribute('aria-valuenow'),
        inspector: document.querySelector('#inspectorToggle')?.getAttribute('aria-expanded')
      })`);
      return { png: image.toPNG().toString('base64'), chrome, shell };
    });
    const dir = process.env.BOOBUG_CAPTURE_DIR;
    if (dir) {
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, name + '.png'), Buffer.from(first.png, 'base64'));
    }
    console.log(name, 'first show', first.chrome, first.shell);
    const page = await app.firstWindow();
    if (mode === 'dungeon') {
      assert.deepEqual(first.shell, { layout: mode, share: String(expectedShare), inspector: String(name === 'custom-warm-first') });
      assert.deepEqual(first.chrome, { title: 0, sidebar: 0, hit: 'IFRAME' });
    } else assert.ok(first.chrome.sidebar > 0);
    const web = page.frameLocator('iframe.webview').frameLocator('#active-frame');
    await web.locator('body[data-layout="' + mode + '"]').waitFor();
    if (mode === 'dungeon') {
      assert.equal(await web.locator('#divider').getAttribute('aria-valuenow'), String(expectedShare));
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1080, 720));
      await page.waitForFunction(() => innerWidth <= 1080);
      await web.locator('#workspace').evaluate(el => {
        const source = el.querySelector('#sourcePane').getBoundingClientRect();
        if (Math.abs(source.right - innerWidth) > 2 || source.bottom > innerHeight + 1)
          throw Error('Resized source pane exceeds the window');
      });
    }
    return { app, page, web };
  } catch (error) {
    await app.close();
    throw error;
  }
}

async function main() {
  const scratch = await fs.mkdtemp(path.join(process.env.KIROCREW_SCRATCH || os.tmpdir(), 'bb-startup-'));
  const project = path.join(scratch, 'project');
  const profile = path.join(scratch, 'custom');
  await fs.cp(path.join(root, 'examples/get_next_line'), project, { recursive: true });
  async function settings(dir, mode) {
    await fs.mkdir(path.join(dir, 'User'), { recursive: true });
    await fs.writeFile(path.join(dir, 'User/settings.json'), JSON.stringify({
      'boobug.layout': mode, 'files.hotExit': 'onExitAndWindowClose',
    }));
  }
  await settings(profile, 'dungeon');
  const cold = await launch(profile, project, 'dungeon', 'custom-cold-first');
  try {
    await cold.web.getByRole('tab', { name: 'main.c', exact: true }).waitFor();
    await cold.web.locator('#divider').press('ArrowLeft');
    await cold.web.locator('#inspectorToggle').click();
    await cold.web.locator('details[data-section=stack] summary').click();
    // A real edit, passed through the host into a Code-OSS text working copy.
    await cold.web.locator('#codeEditor .view-lines').click();
    await cold.page.keyboard.type('/* hot exit */');
    await cold.web.getByText('Unsaved', { exact: true }).waitFor();
  } finally { await cold.app.close(); }

  const warm = await launch(profile, project, 'dungeon', 'custom-warm-first', 59);
  try {
    assert.equal(await warm.web.locator('details[data-section=stack]').evaluate(el => el.open), true);
    assert.equal(await warm.web.locator('#inspectorToggle').getAttribute('aria-expanded'), 'true');
    await warm.web.getByText('Unsaved', { exact: true }).waitFor();
    assert.match(await warm.web.locator('#codeEditor .view-lines').innerText(), /hot\s+exit/);
  } finally { await warm.app.close(); }
  const code = path.join(scratch, 'code');
  await settings(code, 'code');
  const compat = await launch(code, project, 'code', 'code-cold-first');
  await compat.app.close();
  await fs.rm(scratch, { recursive: true });
}
main().catch(error => { console.error(error); process.exitCode = 1; });

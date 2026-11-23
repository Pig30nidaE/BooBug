// Exercise the shipping app with workspace trust and native dialog routing enabled.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright-core');

async function verify() {
  const temp = await fs.mkdtemp(path.join(process.env.KIROCREW_SCRATCH || os.tmpdir(), 'bb-open-'));
  const profile = path.join(temp, 'profile');
  const project = path.join(temp, '첫 번째 폴더');
  const second = path.join(temp, 'Second project');
  const header = path.join(temp, 'standalone.h');
  const external = path.join(temp, 'outside.c');
  const executablePath = path.resolve(__dirname, '../release/BooBug-darwin-arm64/BooBug.app/Contents/MacOS/VSCodium');
  let app;
  async function launch(args) {
    app = await _electron.launch({executablePath, args: [
      ...args, '--user-data-dir=' + profile, '--extensions-dir=' + path.join(temp, 'extensions'),
      '--use-mock-keychain', '--skip-welcome', '--skip-release-notes', '--disable-gpu',
      ...(process.env.BOOBUG_TEST_NESTED === '1' ? ['--no-sandbox'] : []),
    ]});
    const page = await app.firstWindow();
    page.setDefaultTimeout(25000);
    return page.frameLocator('iframe.webview:visible').frameLocator('#active-frame');
  }
  async function choose(web, button, target) {
    // Drive the real click and command. Substitute only the OS picker response.
    await app.evaluate(({dialog}, selection) => {
      dialog.showOpenDialog = async () => ({
        canceled: !selection, filePaths: selection ? [selection] : [],
      });
    }, target);
    await web.locator(button).click();
  }
  async function selected(web, name, text) {
    const tab = web.getByRole('tab', {name, exact: true, selected: true});
    await tab.waitFor();
    await web.locator('#codeEditor .view-line').filter({hasText: text}).first().waitFor();
  }
  async function projectIs(web, name) {
    await web.locator('#projectName').filter({hasText: name}).waitFor();
    assert.equal(await web.locator('#projectName').textContent(), name);
  }
  try {
    await fs.mkdir(path.join(profile, 'User'), {recursive:true});
    await fs.writeFile(path.join(profile, 'User/settings.json'), JSON.stringify({'boobug.layout':'dungeon'}));
    await fs.mkdir(project);
    await fs.mkdir(second);
    await fs.writeFile(header, '#define HEADER_VALUE 7\n');
    await fs.writeFile(external, 'int outside(void) { return 2; }\n');
    await fs.writeFile(path.join(project,'first.c'), 'int first(void) { return 1; }\n');
    await fs.writeFile(path.join(second,'second.c'), 'int second(void) { return 3; }\n');

    let web = await launch([]);
    await web.locator('#emptyProject').waitFor();
    await choose(web, '#openFile', null);
    await web.locator('#openFile').waitFor();
    await choose(web, '#openFile', header);
    await selected(web, 'standalone.h', 'HEADER_VALUE');
    await projectIs(web, 'standalone.h');
    await choose(web, '#openProject', project);
    await projectIs(web, path.basename(project));
    await selected(web, 'first.c', 'first');
    await web.locator('#files').click();
    await choose(web, '#pickFile', external);
    await selected(web, 'outside.c', 'outside');
    await projectIs(web, 'outside.c');
    await web.locator('#files').click();
    await choose(web, '#pickFolder', project);
    await projectIs(web, path.basename(project));
    await selected(web, 'first.c', 'first');
    await web.locator('#files').click();
    await choose(web, '#pickFolder', second);
    await projectIs(web, path.basename(second));
    await selected(web, 'second.c', 'second');
    assert.equal((await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().length)), 1);
    console.log('Empty window: cancel, open header, open folder, external C, return to same folder, switch folder passed.');
    const openedWindow = app.waitForEvent('window', {timeout:2500}).catch(() => undefined);
    await app.evaluate(({app}, file) => {
      app.emit('open-file', {preventDefault() {}}, file);
    }, header);
    const nativePage = await openedWindow || app.windows()[0];
    const nativeWeb = nativePage.frameLocator('iframe.webview:visible').frameLocator('#active-frame');
    await selected(nativeWeb, 'standalone.h', 'HEADER_VALUE');
    console.log('Finder open-file event reaches the custom editor while a project is open.');
    const newPage = app.waitForEvent('window');
    await nativePage.keyboard.press('Meta+Shift+n');
    const blank = await newPage;
    const welcome = blank.frameLocator('iframe.webview:visible').frameLocator('#active-frame');
    await welcome.locator('#openTrail').click();
    await projectIs(welcome, 'lantern_route');
    await selected(welcome, 'main.c', 'main');
    const nextPage = app.waitForEvent('window');
    await blank.keyboard.press('Meta+Shift+n');
    const other = await nextPage;
    await other.frameLocator('iframe.webview:visible').frameLocator('#active-frame').locator('#openTrail').click();
    await blank.waitForFunction(() => document.hasFocus());
    assert.equal(await welcome.getByRole('tab', {selected:true}).textContent(), 'main.c');
    console.log('Both fresh and already-open multi-file samples bring their source window forward.');
    await app.close();
    app = undefined;
    web = await launch(['--new-window', header]);
    await selected(web, 'standalone.h', 'HEADER_VALUE');
    console.log('Direct launch: a standalone header opens in the custom editor.');
    await app.close();
    app = undefined;
    const workspace = path.join(temp, 'both.code-workspace');
    await fs.writeFile(workspace, JSON.stringify({folders: [{path:project}, {path:second}]}));
    await fs.writeFile(path.join(profile, 'User/settings.json'), JSON.stringify({
      'boobug.layout':'dungeon', 'window.openFoldersInNewWindow':'on',
    }));
    web = await launch([workspace]);
    await projectIs(web, path.basename(project));
    await web.locator('#files').click();
    await choose(web, '#pickFile', path.join(second, 'second.c'));
    await projectIs(web, path.basename(second));
    await selected(web, 'second.c', 'second');
    await web.getByRole('button', {name:'second()', exact:true}).waitFor();
    const declarations = path.join(temp, 'Declarations');
    await fs.mkdir(declarations);
    await fs.writeFile(path.join(declarations, 'api.c'), 'int declared_only(void);\n');
    await web.locator('#files').click();
    const newFolder = app.waitForEvent('window');
    await choose(web, '#pickFolder', declarations);
    const destination = (await newFolder).frameLocator('iframe.webview:visible').frameLocator('#active-frame');
    await selected(destination, 'api.c', 'declared_only');
    await projectIs(destination, 'Declarations');
    await projectIs(web, path.basename(second));
    console.log('Multi-root targeting, a C file without functions, and the new-window preference passed.');
  } catch (error) {
    console.error('Open test failed in', temp);
    for (const file of await fs.readdir(path.join(profile, 'logs'), {recursive:true})) {
      if (!/(?:main|renderer|BooBug)\.log$/.test(file)) continue;
      const lines = await fs.readFile(path.join(profile, 'logs', file), 'utf8');
      console.error(file, lines.split('\n').filter(line => /error|crash|closed|shutdown/i.test(line)).slice(-4));
    }
    throw error;
  } finally {
    if (app) await app.close();
    await fs.rm(temp,{recursive:true,force:true});
  }
}
verify().catch(error => {console.error(error); process.exitCode = 1;});

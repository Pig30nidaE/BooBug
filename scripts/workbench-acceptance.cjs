// Drive the packaged Code-OSS window, its native debugger and its dungeon webview.
const { chromium } = require('playwright-core');
const { spawn, execFileSync } = require('node:child_process');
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
  const haunted = process.env.BOOBUG_TEST_GRAVEYARD === '1';
  const explorerTest = process.env.BOOBUG_TEST_EXPLORER === '1';
  const semantic = process.env.BOOBUG_TEST_SEMANTICS === '1';
  const trail = process.env.BOOBUG_TEST_TRAIL === '1';
  const sampleName = semantic || process.env.BOOBUG_TEST_WORKSHOP==='recursive'
    ? 'stack_tower' : haunted ? 'haunted_dungeon' : 'get_next_line';
  const mapProject = process.env.BOOBUG_TEST_MAP_PROJECT;
  const sample = mapProject || path.join(root, 'examples', sampleName);
  const source = path.join(temp, mapProject ? path.basename(path.resolve(mapProject)) : sampleName);
  if (trail || process.env.BOOBUG_TEST_EMPTY === '1') await fs.mkdir(source);
  else await fs.cp(sample, source, { recursive: true });
  const workshop = process.env.BOOBUG_TEST_WORKSHOP;
  if (workshop) {
    await fs.mkdir(path.join(profile, 'User'), {recursive:true});
    await fs.writeFile(path.join(profile, 'User/settings.json'), JSON.stringify({'files.simpleDialog.enable':true}));
    if (workshop === 'alternate') await fs.writeFile(path.join(source,'main.c'),
      '#include "get_next_line.c"\n#include "get_next_line_utils.c"\nint main(void) { char *p=ft_substr("ZX!mno",2,3); free(p); return 0; }\n');
  }
  const singleTest = process.env.BOOBUG_TEST_SINGLE === '1';
  const singleName = '한 글.c';
  const singleFolder = path.join(temp, 'linked sources');
  const singleFile = path.join(singleFolder, singleName);
  if (singleTest) {
    const physicalFolder = path.join(temp, 'sources');
    await fs.mkdir(physicalFolder);
    await fs.symlink(physicalFolder, singleFolder, 'dir');
    await fs.writeFile(path.join(physicalFolder, 'answer.h'), 'static int answer(void) { return 42; }\n');
    await fs.writeFile(path.join(physicalFolder, singleName.normalize('NFD')), 'int main(void) { return 0; }\n');
    await fs.mkdir(path.join(profile, 'User'), { recursive: true });
    await fs.writeFile(path.join(profile, 'User/settings.json'), JSON.stringify({
      'files.simpleDialog.enable': true,
    }));
  }
  if (explorerTest) {
    await fs.mkdir(path.join(profile, 'User'), {recursive: true});
    await fs.writeFile(path.join(profile, 'User/settings.json'), JSON.stringify({
      'files.simpleDialog.enable': true, 'window.openFoldersInNewWindow': 'off',
      'window.dialogStyle': 'custom',
    }));
    await fs.mkdir(path.join(source, 'include'));
    await fs.mkdir(path.join(source, 'notes'));
    await fs.writeFile(path.join(source, 'include', 'options.h'), '#define OPTIONS 1\n');
    await fs.writeFile(path.join(temp, 'external.txt'), 'External note\n');
    await fs.mkdir(path.join(temp, 'next-project'));
    await fs.copyFile(path.join(root, 'examples/lantern.c'), path.join(temp, 'next-project/lantern.c'));
    await fs.mkdir(path.join(temp, 'native-project'));
    await fs.copyFile(path.join(root, 'examples/lantern.c'), path.join(temp, 'native-project/native.c'));
  }
  if (haunted) {
    const file = path.join(source, 'haunted_dungeon.c');
    await fs.writeFile(
      file,
      (await fs.readFile(file, 'utf8')).replace(
        '#define DEMO_LEAK 0',
        '#define DEMO_LEAK 1',
      ),
    );
  }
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
  let app = path.join(root, 'release/BooBug-darwin-arm64/BooBug.app');
  // Exercise checkout sources against a private copy of an existing macOS app.
  if (process.env.BOOBUG_TEST_APP) {
    app = path.join(temp, 'BooBug.app');
    execFileSync('cp', ['-cR', path.resolve(process.env.BOOBUG_TEST_APP), app]);
    const extension = path.join(app, 'Contents/Resources/app/extensions/boobug-studio');
    for (const directory of ['src', 'workbench']) {
      const dest = path.join(extension, directory);
      for (const name of await fs.readdir(dest)) {
        if (name.endsWith('.cjs')) await fs.copyFile(path.join(root, directory, name), path.join(dest, name));
      }
    }
  }
  const exe = path.join(app, 'Contents/MacOS/VSCodium');
  const workerTest = process.env.BOOBUG_TEST_WORKER === '1';
  const lantern = path.resolve(path.dirname(exe), '../Resources/app/extensions/boobug-studio/examples/lantern.c');
  const child = spawn(
    exe,
    [
      singleTest ? singleFile : workerTest ? lantern : source,
      '--disable-workspace-trust',
      '--use-mock-keychain', // Disposable profile for this ad-hoc signed test bundle.
      '--skip-welcome',
      '--skip-release-notes',
      '--disable-gpu',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--remote-debugging-port=0',
      '--remote-debugging-address=127.0.0.1',
      '--user-data-dir=' + profile,
      '--extensions-dir=' + path.join(temp, 'extensions'),
      ...(process.env.BOOBUG_TEST_NESTED === '1' ? ['--no-sandbox', '--password-store=basic', '--use-mock-keychain'] : []),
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
        scale: 'css',
        timeout: 5000,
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
    await page.bringToFront();
    await page.locator('.monaco-workbench').waitFor();
    console.log('Code-OSS window ready · PID ' + child.pid);
    let f;
    const startupDeadline = Date.now() + 60000;
    while (!f && Date.now() < startupDeadline) {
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
    console.log('Dungeon webview ready');
    page.setDefaultTimeout(20000);
    const refreshedFrame = async (projectName) => {
      const deadline = Date.now() + (projectName ? 45000 : 6000);
      while (Date.now() < deadline) {
        for (const frame of page.frames()) {
          if (!await frame.locator('#world').count().catch(() => 0)) continue;
          if (!projectName || await frame.locator('#projectName').allTextContents().then(names => names.includes(projectName)).catch(() => false))
            return frame;
        }
        await wait(75);
      }
      throw Error('Map was lost while switching layout.');
    };
    async function assertWorkspaceBounds(frame, label) {
      const viewport = await frame.evaluate(() => {
        const box = document.querySelector('#workspace').getBoundingClientRect();
        const source = document.querySelector('#sourcePane').getBoundingClientRect();
        return { width: innerWidth, height: innerHeight, workspace: box.toJSON(), source: source.toJSON(),
          save: document.querySelector('#saveSource').getBoundingClientRect().toJSON() };
      });
      const editor = await page.locator('.part.editor').boundingBox();
      console.log('Workspace bounds:', label, JSON.stringify(viewport), 'editor', JSON.stringify(editor));
      assert.ok(viewport.width >= editor.width - 10, label + ': dungeon must fill the editor area');
      assert.ok(viewport.source.right <= viewport.width + 1, label + ': code editor is clipped');
      assert.ok(viewport.source.bottom <= viewport.height + 1, label + ': code editor bottom is clipped');
      assert.ok(viewport.save.right <= viewport.width + 1, label + ': save button is clipped');
      await evidence(page, label);
    }
    if (workshop) {
      await f.locator('#chooseDungeon').click();
      await require('./workshop-acceptance.cjs')({f,page,evidence,root,workshop});
      return;
    }
    if (trail) {
      await f.locator('#chooseDungeon').click();
      await f.locator('#openTrail').click();
      f = await refreshedFrame('lantern_route');
      await f.getByRole('tab', {name:'main.c', exact:true}).waitFor();
      await f.locator('#findRoom').click();
      await f.locator('#roomFile').selectOption({label:'lantern.c'});
      assert.deepEqual((await f.locator('#functionResults button span').allTextContents()).sort(), ['light_lantern','put_out']);
      await f.locator('#roomFile').press('Escape');
      const pin = f.getByRole('button', {name:'main()',exact:true});
      const center = async locator => {
        const box = await locator.boundingBox();
        return {x:box.x + box.width/2, y:box.y + box.height/2};
      };
      const at = await center(pin);
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.move(at.x+43, at.y+25, {steps:8});
      await page.mouse.up();
      await wait(140);
      const moved = await center(pin);
      assert.ok(Math.abs(moved.x-at.x-43)<4 && Math.abs(moved.y-at.y-25)<4, 'drag from a room pin pans the map');
      const other = f.getByRole('button', {name:'descend()',exact:true});
      const distance = point => Math.hypot(point.x-moved.x, point.y-moved.y);
      const beforeZoom = distance(await center(other));
      await page.mouse.move(moved.x,moved.y);
      await page.mouse.wheel(0,-95);
      await wait(160);
      assert.ok(distance(await center(other)) > beforeZoom*1.15, 'wheel zoom enlarges the map');
      assert.ok(distance(await center(pin)) < 5, 'room beneath the pointer stays in place');
      await page.mouse.wheel(0,95);
      await wait(160);
      assert.ok(Math.abs(distance(await center(other))-beforeZoom)<5, 'inverse wheel restores scale');
      await f.locator('#overview').click();
      await f.locator('#flowRoute button').filter({hasText:'descend()'}).click();
      await f.getByRole('tab', {name:'crypt.c', exact:true}).waitFor();
      await f.locator('#run').click();
      await f.waitForFunction(() => document.querySelector('#mode').textContent === 'Recorded session');
      await f.locator('#yard').click();
      await f.waitForFunction(() => parseInt(document.querySelector('#plots').textContent) === 1);
      await f.locator('#memoryLedger').getByText('Unreleased at exit · 32 bytes', {exact:true}).waitFor();
      assert.equal(await f.locator('.mem-list button[data-state="Freed"]').count(), 2);
      assert.match(await f.locator('.mem-detail').innerText(), /lantern\.c:6/);
      await wait(750); // Let the exiting ghosts ascend before taking the evidence frame.
      console.log('Exit memory:', (await f.locator('#memoryLedger').innerText()).split('\n').join(' '));
      await evidence(page, 'trail-heap');
      await f.locator('#overview').click();
      await f.locator('#time').evaluate(el => {
        el.value = 0; el.dispatchEvent(new Event('input'));
      });
      await f.locator('#moveFilter').selectOption('files');
      await f.locator('#moveNext').click();
      await f.waitForFunction(() => document.querySelector('#flowKind').textContent.includes('cross-file'));
      assert.deepEqual(await f.locator('#flowRoute strong').allTextContents(), ['main()', 'descend()']);
      await f.locator('#flowRoute button').last().click();
      await f.getByRole('tab', {name:'crypt.c', exact:true}).waitFor();
      await f.locator('#overview').click();
      await wait(650);
      await evidence(page, 'trail-call');
      await f.locator('#moveFilter').selectOption('recursive');
      await f.locator('#moveNext').click();
      await f.waitForFunction(() => document.querySelector('#flowKind').textContent === 'Recurse');
      await f.locator('#flowMeta').click();
      assert.equal(await f.locator('.stack-floor').filter({hasText:'descend'}).count(), 2);
      console.log('Bundled sample opened; cross-file call, recursion, replay stack and outstanding allocation passed.');
      return;
    }
    if (singleTest) {
      await f.locator('#chooseDungeon').click();
      const tab = f.getByRole('tab', {name: singleName, exact: true});
      await tab.waitFor();
      assert.equal(await f.getByRole('tab').count(), 1);
      await f.getByRole('button', {name: 'main()', exact: true}).waitFor();
      await f.locator('#codeEditor .view-lines').click();
      await page.keyboard.press('Meta+a');
      const edited = '#include "answer.h"\nint main(void) { return answer() != 42; }\n';
      await page.keyboard.insertText(edited);
      const room = f.getByRole('button', {name: 'answer()', exact: true});
      await room.waitFor();
      await f.locator('#saveSource').click();
      await f.waitForFunction(() => document.querySelector('#sourceSync').textContent === 'Saved');
      assert.equal(await fs.readFile(singleFile, 'utf8'), edited);
      await f.locator('#files').click();
      await f.locator('#buildProject').click();
      await f.waitForFunction(() => document.querySelector('#debugOutput').textContent.includes('Build complete.'));
      await f.getByRole('button', {name: 'main()', exact: true}).click({button: 'right'});
      await f.locator('#bp').click();
      await f.locator('#run').click();
      await f.waitForFunction(() => document.querySelector('#where').textContent.includes('main:') &&
        document.querySelector('#mode').textContent === 'Debugger paused');
      await f.locator('#liveContinue').click();
      await f.waitForFunction(() => document.querySelector('#mode').textContent === 'Recorded session');
      await f.locator('.source-close').click();
      await f.locator('#sourceEmpty').waitFor();
      await f.locator('#emptyProject').waitFor();
      assert.equal(await f.locator('.room-pin').count(), 0);
      assert.equal(await f.locator('#breakpointCount').textContent(), '');
      await f.locator('#files').click();
      await f.locator('#pickFile').click();
      const input = page.locator('.quick-input-widget input:visible').first();
      await input.fill(singleFile);
      await input.press('Enter');
      await tab.waitFor();
      await room.waitFor();
      assert.equal(await f.getByRole('tab').count(), 1);
      assert.equal(await f.locator('#breakpointCount').textContent(), '1');
      assert.match(await f.locator('#codeEditor .view-lines').innerText(), /answer\.h/);
      await f.locator('#layout').click();
      await f.locator('#layoutMode').selectOption('code');
      const native = page.locator('.part.editor .monaco-editor .view-lines:visible').first();
      await native.click();
      await page.keyboard.press('Meta+w');
      await f.locator('#emptyProject').waitFor();
      assert.equal(await f.locator('.room-pin').count(), 0);
      console.log('Standalone Unicode file: edit, save, map, build, LLDB breakpoint, close and reopen passed.');
      return;
    }
    if (semantic) {
      await f.locator('#chooseDungeon').click();
      await f.getByRole('tab', {name:'tower.c', exact:true}).waitFor();
      await require('./semantic-acceptance.cjs')({page, f, evidence});
      return;
    }
    if (mapProject) {
      await f.locator('#chooseDungeon').click();
      await f.waitForFunction(() => parseInt(document.getElementById('worldSummary').textContent) >= 80);
      const count = parseInt(await f.locator('#worldSummary').innerText(), 10);
      assert.ok(
        count >= 80,
        'Supply a real project with at least 80 functions',
      );
      await f.locator('#overview').click();
      const districts = f.locator('.district-pin:visible');
      await districts.first().waitFor();
      await f.waitForFunction(() => {
        const canvas = document.getElementById('world');
        return document.body.dataset.layout === 'dungeon' &&
          canvas.width === canvas.clientWidth &&
          document.getElementById('sourcePane').clientWidth > 0 &&
          canvas.getContext('2d').getImageData(2,2,1,1).data[3] === 255;
      });
      const boxes = await districts.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()));
      assert.ok(boxes.every((a,i) => boxes.slice(i+1).every(b =>
        a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)));
      await evidence(page, 'map-overview');

      await f.locator('#findRoom').click();
      const all = await f
        .locator('#functionResults button')
        .evaluateAll((nodes) =>
          nodes.map((n) => ({
            id: n.dataset.fn,
            label: n.querySelector('span').textContent,
          })),
        );
      const functions = all.filter((r) => !r.id.endsWith('::<file scope>'));
      assert.equal(functions.length, count);
      for (const room of functions) {
        await f.locator('#functionQuery').fill(room.label);
        assert.ok(
          await f
            .locator('#functionResults button')
            .evaluateAll(
              (nodes, id) => nodes.some((n) => n.dataset.fn === id),
              room.id,
            ),
        );
      }
      const last = functions.at(-1);
      const matches = f.locator('#functionResults button');
      const match = await matches.evaluateAll(
        (nodes, id) => nodes.findIndex((n) => n.dataset.fn === id),
        last.id,
      );
      await matches.nth(match).click();
      const file = last.id.slice(0, last.id.lastIndexOf('::'));
      await f
        .getByRole('tab', { name: path.basename(file), exact: true })
        .waitFor();
      await f.waitForFunction(
        (name) =>
          document
            .querySelector('#codeEditor .view-lines')
            ?.textContent.includes(name),
        last.label,
      );
      await f
        .getByRole('button', { name: last.label + '()', exact: true })
        .dblclick();
      await evidence(page, 'map-source');
      console.log(
        count + ' functions searchable; selected definition opened in Monaco:',
        last.label,
      );
      return;
    }
    if (workerTest) {
      await f.locator('#chooseDungeon').click();
      await f.getByRole('tab', {name: 'lantern.c', exact: true}).waitFor();
      const worker = f.getByRole('button', {name: 'worker()', exact: true});
      await worker.click({button: 'right'});
      await f.locator('#bp').click();
      // Sample the actual left side every painted frame, including transient native reveals.
      await page.evaluate(() => {
        const inMap = () => document.elementFromPoint(innerWidth * .2, innerHeight * .45)?.tagName === 'IFRAME';
        if (!inMap()) throw Error('Map did not fill the left panel before debugging');
        window.lostMap = false;
        function sample() {
          if (!inMap()) window.lostMap = true;
          requestAnimationFrame(sample);
        }
        requestAnimationFrame(sample);
      });
      await f.locator('#run').click();
      const stopped = () => f.waitForFunction(() =>
        document.querySelector('#mode').textContent === 'Debugger paused' &&
        document.querySelector('#where').textContent.includes('worker:'));
      await stopped();
      const location = await f.locator('#where').innerText();
      await f.locator('#liveOver').click();
      await f.waitForFunction(previous => document.querySelector('#where').textContent !== previous, location);
      await stopped();
      await worker.click({button: 'right'});
      await f.locator('#bp').click();
      await f.locator('#liveContinue').click();
      await f.waitForFunction(() => document.querySelector('#mode').textContent === 'Recorded session');
      assert.equal(await page.evaluate(() => window.lostMap), false, 'Native UI appeared over the map');
      await f.locator('#layout').click();
      await f.locator('#layoutMode').selectOption({label: 'VS Code Style'});
      await f.locator('#files').waitFor({state: 'hidden'});
      f = await refreshedFrame();
      await f.getByRole('button', {name: 'worker()', exact: true}).click({button: 'right'});
      await f.locator('#bp').click();
      await f.locator('#run').click();
      await stopped();
      await page.waitForFunction(() => /call stack/i.test(document.querySelector('.part.sidebar')?.innerText));
      await page.locator('.part.editor .view-lines:visible').first().waitFor();
      console.log('lantern.c: custom map stayed visible through break, step and continue; VS Code Style opened the native debugger.');
      return;
    }
    if (explorerTest) {
      const open = () => f.getByRole('button', {name: 'Project files', exact: true}).click();
      async function choosePath(button, target) {
        await f.locator(button).click();
        const input = page.locator('.quick-input-widget input:visible').first();
        await input.fill(target);
        await input.press('Enter');
      }
      assert.match(await f.locator('#chooseDungeon').innerText(), /BooBug IDE/);
      await f.locator('#chooseDungeon').click();
      await f.getByRole('tab', {name: 'main.c', exact: true}).waitFor();
      await f.getByRole('button', {name:'Close main.c',exact:true}).click();
      await f.getByRole('tab', {name:'main.c',exact:true}).waitFor({state:'detached'});
      await f.locator('#sourceEmpty').waitFor();
      assert.ok(await f.locator('#saveSource').isDisabled());
      await evidence(page, 'closed-editor');
      await open();
      await f.getByRole('button', {name:'main.c',exact:true}).click();
      await f.getByRole('tab', {name:'main.c',exact:true}).waitFor();
      await f.locator('#codeEditor .view-lines').click();
      await page.keyboard.press('Meta+w');
      await f.getByRole('tab', {name:'main.c',exact:true}).waitFor({state:'detached'});
      await f.locator('#world').waitFor();
      await open();
      await f.getByRole('button', {name:'main.c',exact:true}).click();
      await f.getByRole('tab', {name:'main.c',exact:true}).waitFor();
      await assertWorkspaceBounds(f, 'first-folder');
      for (const name of ['main.c', 'get_next_line.c']) {
        await open();
        await f.locator('#fileTree').getByRole('button', {name, exact:true}).click();
        await f.locator('#codeEditor .view-lines').click();
        await page.keyboard.press('Meta+Home');
        const comment = '/* ' + name + ' */';
        await page.keyboard.insertText(comment);
        await f.waitForFunction(() => document.querySelector('#sourceSync').textContent === 'Unsaved');
        await f.locator('#saveSource').click();
        await f.waitForFunction(() => document.querySelector('#sourceSync').textContent === 'Saved');
        assert.ok((await fs.readFile(path.join(source, name), 'utf8')).includes(comment));
      }
      await f.getByRole('tab', {name:'main.c',exact:true}).click();
      await open();
      await f.locator('#buildProject').click();
      await f.waitForFunction(() => document.querySelector('#debugOutput').textContent.includes('Build complete.'));
      await f.getByRole('button', {name:'main()',exact:true}).click({button:'right'});
      await f.locator('#bp').click();
      await f.waitForFunction(() => document.querySelector('#breakpointCount').textContent === '1');
      await open();
      await f.locator('#fileTree summary', {hasText:'include'}).click();
      await f.getByRole('button', {name:'options.h',exact:true}).waitFor();
      for (const [name, kind] of [['main.c','c'], ['options.h','h'], ['test.txt','text']])
        assert.equal(await f.getByRole('button', {name,exact:true}).locator('svg').getAttribute('data-kind'), kind);
      await f.locator('#fileTree summary', {hasText:'notes'}).click();
      await f.getByText('Empty folder', {exact:true}).waitFor();
      await page.mouse.move(1,1);
      await evidence(f.locator('#browser'), 'project-explorer');
      await f.locator('#fileSearch').fill('options');
      await f.locator('#fileMatches [data-file="include/options.h"]').click();
      await f.getByRole('tab', {name:'options.h',exact:true}).waitFor();
      await f.getByRole('tab', {name:'main.c',exact:true}).click();
      await f.getByRole('button', {name:'Close include/options.h',exact:true}).click();
      await f.getByRole('tab', {name:'options.h',exact:true}).waitFor({state:'detached'});
      assert.equal(await f.getByRole('tab', {name:'main.c',exact:true}).getAttribute('aria-selected'), 'true');
      await open();
      await f.locator('#newFile').click();
      const picker = page.locator('.quick-input-widget input:visible').first();
      await picker.press('Escape');
      assert.ok(await f.locator('#browser').isVisible());
      const created = path.join(source, 'notes', 'todo.txt');
      await choosePath('#newFile', created);
      await f.getByRole('tab', {name:'todo.txt',exact:true}).waitFor();
      assert.equal(await fs.readFile(created,'utf8'), '');
      await page.keyboard.type('Remember the lantern');
      await f.waitForFunction(() => document.querySelector('#sourceSync').textContent === 'Unsaved');
      await f.getByRole('button', {name:'Close notes/todo.txt',exact:true}).click();
      await page.getByRole('button', {name:'Cancel',exact:true}).click();
      assert.ok(await f.getByRole('tab', {name:'todo.txt',exact:true}).isVisible());
      assert.equal(await f.locator('#sourceSync').innerText(), 'Unsaved');
      await f.getByRole('button', {name:'Close notes/todo.txt',exact:true}).click();
      await page.getByRole('button', {name:'Save',exact:true}).click();
      await f.getByRole('tab', {name:'todo.txt',exact:true}).waitFor({state:'detached'});
      assert.equal(await fs.readFile(created,'utf8'), 'Remember the lantern');
      await open();
      await f.getByRole('button', {name:'todo.txt',exact:true}).click();
      await f.getByRole('tab', {name:'todo.txt',exact:true}).waitFor();
      await f.waitForFunction(() => document.querySelector('#sourceSync').textContent === 'Saved');
      await open();
      await f.locator('#fileTree [aria-current="page"][data-file="notes/todo.txt"]').waitFor();
      await choosePath('#pickFile', path.join(temp, 'external.txt'));
      await f.getByRole('tab', {name:'external.txt',exact:true}).waitFor();
      await f.waitForFunction(() => /External\s+note/.test(document.querySelector('#codeEditor .view-lines').textContent));
      assert.equal(await f.locator('#projectName').textContent(), sampleName);
      await open();
      await choosePath('#pickFile', path.join(temp, 'next-project/lantern.c'));
      await f.getByRole('tab', {name:'lantern.c',exact:true}).waitFor();
      await f.getByRole('button', {name:'worker()',exact:true}).waitFor();
      assert.equal(await f.locator('.room-pin').count(), 2);
      assert.equal(await f.locator('#projectName').textContent(), 'lantern.c');
      assert.match(await f.locator('#worldSummary').innerText(), /lantern\.c/);
      assert.equal(await f.locator('#breakpointCount').textContent(), '');
      await evidence(page, 'external-c-target');
      await f.getByRole('tab', {name:'main.c',exact:true}).click();
      await f.getByRole('button', {name:'get_next_line()',exact:true}).waitFor();
      assert.equal(await f.locator('.room-pin').count(), 11);
      assert.equal(await f.locator('#breakpointCount').textContent(), '1');
      await f.getByRole('tab', {name:'lantern.c',exact:true}).click();
      await f.getByRole('button', {name:'worker()',exact:true}).waitFor();
      await open();
      await f.getByRole('button', {name:'Build project',exact:true}).click();
      await f.waitForFunction(() => document.querySelector('#debugOutput').textContent.includes('Build complete.'));
      await f.locator('#run').click();
      await f.waitForFunction(() => document.querySelector('#mode').textContent === 'Recorded session', {}, {timeout:30000});
      assert.match(await f.locator('#debugOutput').innerText(), /Lantern [123] glows at/);
      await f.getByRole('tab', {name:'main.c',exact:true}).click();
      await f.getByRole('button', {name:'get_next_line()',exact:true}).waitFor();
      await f.locator('#layout').click();
      await f.locator('#layoutMode').selectOption('code');
      await f.locator('body[data-layout="code"]').waitFor();
      await page.keyboard.press('Meta+p');
      const quick = page.locator('.quick-input-widget input:visible').first();
      await quick.fill(path.join(temp, 'native-project/native.c'));
      await quick.press('Enter');
      await f.waitForFunction(() => document.querySelector('#worldSummary').textContent.includes('native.c'));
      assert.equal(await f.locator('.room-pin').count(), 2);
      await f.locator('#layout').click();
      await f.locator('#layoutMode').selectOption('dungeon');
      await f.getByRole('tab', {name:'native.c',exact:true}).waitFor();
      await f.waitForFunction(() => document.querySelector('#codeEditor .view-lines').textContent.includes('pthread_create'));
      await f.locator('#layout').click();
      await f.locator('#layoutMode').selectOption('code');
      await f.locator('body[data-layout="code"]').waitFor();
      await page.keyboard.press('Meta+p');
      await quick.fill(path.join(source, 'main.c'));
      await quick.press('Enter');
      await f.getByRole('button', {name:'get_next_line()',exact:true}).waitFor();
      await f.locator('#layout').click();
      await f.locator('#layoutMode').selectOption('dungeon');
      await f.locator('body[data-layout="dungeon"]').waitFor();
      console.log('Analysis target: external C file, tab changes, native editor, build and Debug passed.');
      await open();
      await choosePath('#pickFolder', path.join(temp, 'next-project'));
      const acceptFolder = async () => {
        const confirm = page.locator('.quick-input-widget:visible').getByRole('button', {name:/^(OK|Open|Select Folder|Open Folder)$/i});
        if (await confirm.isVisible()) await confirm.click();
      };
      await acceptFolder();
      const next = await refreshedFrame('next-project');
      await next.getByRole('tab', {name:'lantern.c',exact:true}).waitFor();
      await assertWorkspaceBounds(next, 'second-folder');
      f = next;
      for (const [target, name] of [[source, sampleName], [path.join(temp,'next-project'), 'next-project']]) {
        await open();
        await choosePath('#pickFolder', target);
        await acceptFolder();
        f = await refreshedFrame(name);
        await f.getByRole('tab').first().waitFor();
        await assertWorkspaceBounds(f, 'reopened-' + name);
      }
      await fs.unlink(path.join(temp, 'next-project/lantern.c'));
      await f.locator('#emptyProject').waitFor();
      assert.equal(await f.locator('.room-pin').count(), 0);
      const deleted = f.getByRole('button', {name: 'Close lantern.c', exact: true});
      if (await deleted.count()) await deleted.click();
      await f.locator('#sourceEmpty').waitFor();
      await fs.writeFile(path.join(temp, 'next-project', singleName.normalize('NFD')), 'int main(void) { return 0; }\n');
      await f.getByRole('button', {name:'main()', exact:true}).dblclick();
      await f.getByRole('tab', {name:singleName, exact:true}).waitFor();
      await open();
      await f.locator('#fileTree').getByRole('button', {name:singleName, exact:true}).click();
      await f.locator('#codeEditor :focus').waitFor({state: 'attached'});
      assert.equal(await f.getByRole('tab').count(), 1);
      await page.keyboard.press('F1');
      const commands = page.locator('.quick-input-widget input:visible').first();
      await commands.fill('>Close Workspace');
      await page.locator('.quick-input-list .monaco-list-row').filter({hasText: 'Close Workspace'}).first().click();
      f = await refreshedFrame('Files');
      await f.locator('#emptyProject').waitFor();
      assert.equal(await f.getByRole('tab').count(), 0);
      assert.equal(await f.locator('#breakpointCount').textContent(), '');
      console.log('Tabs: close, reopen, inactive close, Cmd+W and unsaved save/cancel passed.');
      console.log('Explorer: nested and empty folders, typed icons, search, cancel, create, open external file and switch project passed.');
      return;
    }
    if (process.env.BOOBUG_TEST_EMPTY === '1') {
      await f.locator('#onboarding[open] #chooseDungeon').waitFor();
      await evidence(page, 'welcome');
      await f.locator('#chooseDungeon').click();
      await f.locator('#files').waitFor();
      await f.locator('#emptyProject').waitFor();
      assert.ok(await f.locator('#openProject').isVisible());
      await f.locator('#layout').click();
      assert.equal(await f.locator('#layoutMode').inputValue(), 'dungeon');
      await f.locator('#closeSettings').click();
      await evidence(page, 'empty-project');
      await f.locator('#openSample').click();
      const deadline = Date.now() + 60000;
      let loaded = false;
      while (!loaded && Date.now() < deadline) {
        for (const frame of page.frames()) {
          if (!frame.url().startsWith('vscode-webview:')) continue;
          loaded = await frame.getByRole('tab', {name:'lantern.c', exact:true}).isVisible().catch(() => false);
          if (loaded) {
            assert.ok(await frame.locator('.room-pin').count() > 0);
            assert.equal(await frame.locator('#onboarding').isVisible(), false);
            break;
          }
        }
        if (!loaded) await wait(150);
      }
      assert.ok(loaded, 'Lantern sample should open with its source and rooms');
      console.log('Empty project: onboarding, settings and one-click sample launch passed.');
      return;
    }
    if (haunted) {
      await f.locator('#chooseDungeon').click();
      await wait(600);
      f = await refreshedFrame();
      await f.locator('#files').waitFor();
      await f.getByRole('button', { name: 'main()', exact: true }).click();
      await f.locator('#closeBubble').click();
      await f.locator('#symbolTitle').click();
      await f
        .locator('#members button')
        .filter({ hasText: 'workers ·' })
        .click();
      console.log('Declared array', await f.locator('#cells').innerText());
      assert.match(await f.locator('#cells').innerText(), /WORKER_COUNT|\[0\]/);
      await f.locator('#closeBubble').click();
      await page.keyboard.press('F1');
      const input = page.locator('.quick-input-widget input').first();
      await input.fill('>BooBug: Check Memory at Exit');
      await input.press('Enter');
      await f.waitForFunction(
        () =>
          document.querySelector('#mode').textContent === 'Recorded session',
        {},
        { timeout: 55000 },
      );
      await f.locator('#yard').click();
      const fault = f.locator('.object-hit[data-kind=error]').first();
      await fault.waitFor();
      await fault.click();
      assert.equal(await f.locator('#facts').innerText(), 'Confirmed leak');
      console.log(
        'macOS exit scan',
        await f.locator('#plots').innerText(),
        '·',
        await f.locator('#facts').innerText(),
      );
      await evidence(page, 'confirmed-leak');
      await f.locator('#closeBubble').click();
      await f.locator('#next').click();
      await fault.waitFor({ state: 'hidden' });
      await f.locator('#time').evaluate((el) => {
        el.value = el.max;
        el.dispatchEvent(new Event('input'));
      });
      await fault.waitFor();
      assert.equal(await f.locator('#thread option').count(), 4);
      await f.locator('#thread').selectOption({ index: 2 });
      await f.locator('#time').evaluate((el) => {
        el.value = Math.round(el.max * 0.75);
        el.dispatchEvent(new Event('input'));
      });
      assert.match(await f.locator('#where').innerText(), /Worker/);
      await f.locator('#follow').click();
      assert.equal(
        await f.locator('#follow').getAttribute('aria-pressed'),
        'true',
      );
      return;
    }
    const changeMode = async (label) => {
      await f.locator('#layout').click();
      await f.locator('#layoutMode').selectOption({ label });
      await wait(500);
      f = await refreshedFrame();
    };
    if (process.env.BOOBUG_TEST_SHELL === '1') {
      await f.locator('#chooseDungeon').click();
      await wait(800);
      f = await refreshedFrame();
      await f.getByRole('tab',{name:/main.c/}).waitFor();
      const mark = await f.locator('.brand img').evaluate(async img => {
        await img.decode();
        const box = img.getBoundingClientRect();
        return { drawn: box.width / box.height, original: img.naturalWidth / img.naturalHeight };
      });
      assert.ok(Math.abs(mark.drawn - mark.original) < 0.01, 'Header must preserve the artwork proportions');
      assert.equal(await f.locator('.brand img').getAttribute('alt'), 'BooBug');
      assert.equal(await f.locator('#mode').isVisible(), false);
      assert.equal(await f.locator('#buildProject').isVisible(), false);
      await evidence(f.locator('.app-header'), 'portal-header');
      await f.getByRole('button', {name: 'Project files', exact: true}).click();
      await f.getByRole('button', {name: 'Build project', exact: true}).click();
      await f.waitForFunction(() => document.querySelector('#debugOutput').textContent.includes('Build complete.'));
      assert.equal(await f.locator('#browser').isVisible(), false);
      assert.equal(await f.locator('#files').getAttribute('aria-expanded'), 'false');
      await f.locator('#files').click();
      await f.getByRole('button',{name:'get_next_line.c',exact:true}).click();
      await f.getByRole('tab',{name:'get_next_line.c',exact:true}).waitFor();
      await f.locator('#codeEditor .view-lines').click();
      await page.keyboard.press('Control+Home');
      await page.keyboard.type('/* test edit */');
      await f.waitForFunction(() => document.querySelector('#sourceSync').textContent === 'Unsaved');
      await changeMode('VS Code Style');
      await page.waitForFunction(() => [...document.querySelectorAll('.part.editor .view-lines')].some(e => /test\sedit/.test(e.textContent)));
      await changeMode('BooBug IDE');
      await f.waitForFunction(() => /test\sedit/.test(document.querySelector('#codeEditor').textContent));
      for (const name of ['main.c', 'get_next_line.c'])
        await f.getByRole('tab', {name, exact: true}).waitFor();
      await f.locator('#saveSource').click();
      await f.waitForFunction(() => document.querySelector('#sourceSync').textContent === 'Saved');
      assert.match(await fs.readFile(path.join(source,'get_next_line.c'),'utf8'),/test edit/);
      await f.getByRole('button',{name:'main()',exact:true}).click();
      await f.locator('#closeBubble').click();
      await page.mouse.move(1,1);
      const world = await f.locator('.world-pane').boundingBox(), shell = await f.locator('#workspace').boundingBox();
      console.log('World / shell', world.width, shell.width);
      assert.ok(Math.abs(world.width/shell.width - .6) < .02);
      await evidence(page,'arcane-workbench');
      await f.locator('body').evaluate(b => b.dataset.concept = 'spellbook');
      await evidence(page,'living-spellbook');
      await f.locator('body').evaluate(b => b.dataset.concept = 'arcane');
      if (process.env.BOOBUG_RECORD_SHELL === '1' && process.env.BOOBUG_CAPTURE_DIR) {
        const frames = await fs.mkdtemp(path.join(temp,'shell-frames-'));
        let number = 0;
        const frame = () => page.screenshot({scale:'css',path:path.join(frames,String(number++).padStart(3,'0')+'.png')});
        await frame();
        await f.locator('#files').click();
        await f.locator('#fileList button').first().waitFor();
        await frame();
        await f.locator('#closeFiles').click();
        const grip = await f.locator('#divider').boundingBox();
        const x = grip.x + grip.width / 2, y = grip.y + grip.height / 2;
        await page.mouse.move(x,y); await page.mouse.down();
        for (const dx of [-12,-24,-36,-48,-60,-48,-36,-24,-12,0]) {
          await page.mouse.move(x+dx,y); await frame();
        }
        await page.mouse.up();
        await f.locator('#layout').click(); await frame();
        await f.locator('#resetSplit').click();
        await f.locator('#closeSettings').click(); await frame();
        require('node:child_process').execFileSync('ffmpeg',['-loglevel','error','-y','-framerate','3','-i',
          path.join(frames,'%03d.png'),'-filter_complex',
          'scale=880:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse',
          '-loop','0', path.join(process.env.BOOBUG_CAPTURE_DIR,'workbench-controls.gif')]);
      }
      await f.locator('#divider').focus();
      await page.keyboard.press('ArrowLeft');
      await changeMode('VS Code Style');
      await changeMode('BooBug IDE');
      assert.equal(await f.locator('#divider').getAttribute('aria-valuenow'),'59');
      console.log('Shell: shared unsaved edit, disk save, 60/40 split and restored size passed.');
      await f.getByRole('button',{name:'main()',exact:true}).click({button:'right'});
      await f.locator('#bp').click();
      await f.getByRole('button', {name: 'Debug', exact: true}).focus();
      await page.keyboard.press('F5');
      await f.waitForFunction(() => document.querySelector('#mode').textContent === 'Debugger paused');
      await f.waitForFunction(() => document.querySelector('#inspectorStack').textContent.includes('main'));
      await f.waitForFunction(() => document.querySelector('#workspace').clientWidth >= 1250);
      assert.ok(await f.locator('#liveOver').isEnabled());
      await f.locator('#inspectorVariables').locator('..').locator('summary').click();
      await f.getByText('Call stack', {exact:true}).click();
      await evidence(page,'arcane-debugger');
      const stoppedAt = await f.locator('#where').textContent();
      await f.locator('#liveOver').click();
      await f.waitForFunction(previous => document.querySelector('#mode').textContent === 'Debugger paused' &&
        document.querySelector('#where').textContent !== previous, stoppedAt);
      const pauseLocation = await f.locator('#where').textContent();
      await changeMode('VS Code Style');
      await changeMode('BooBug IDE');
      await f.waitForFunction(() => document.querySelector('#mode').textContent === 'Debugger paused');
      assert.equal(await f.locator('#where').textContent(), pauseLocation);
      await f.locator('#liveStop').click();
      await f.waitForFunction(() => document.querySelector('#mode').textContent === 'Recorded session');
      console.log('Paused debugger survived both layout switches.');
      console.log('Custom debugger: breakpoint, stack, step over and stop passed.');
      return;
    }
    await f.locator('#chooseCode').click();
    await f.locator('#onboarding').waitFor({ state: 'hidden' });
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
    await f.locator('#closeBubble').click();
    await pin('ft_strlen').dblclick();
    if (await f.locator('#closeBubble').isVisible())
      await f.locator('#closeBubble').click();
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.tab.active')].some((x) =>
        x.textContent.includes('get_next_line_utils.c'),
      ),
    );
    await pin('ft_strlen').click({ button: 'right' });
    await f.locator('#bp').click();
    await f.evaluate(() => {
      window.traceEvidence = [];
      window.stopEvidence = [];
      addEventListener('message', ({ data }) => {
        if (data.type === 'trace') window.traceEvidence.push(...data.events);
        if (data.type === 'capture') window.stopEvidence.push(data.capture);
      });
    });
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
    assert.match(await f.locator('#facts').innerText(), /^s = /);
    await f.locator('#closeBubble').click();
    await evidence(page, 'workbench-breakpoint');
    if (process.env.BOOBUG_CAPTURE_DIR) {
      await f.getByText('Map legend', { exact: true }).click();
      await f.locator('#legend').screenshot({
        path: path.join(process.env.BOOBUG_CAPTURE_DIR, 'map-assets.png'),
      });
      await f.getByText('Map legend', { exact: true }).click();
    }
    await changeMode('BooBug IDE');
    await f.locator('#files').waitFor();
    assert.match(await f.locator('#where').innerText(), /ft_strlen:48/);
    assert.equal(await f.locator('#mode').innerText(), 'Debugger paused');
    await changeMode('VS Code Style');
    await f.locator('#files').waitFor({ state: 'hidden' });
    await page.keyboard.press('F10');
    await f.waitForFunction(
      () =>
        document.querySelector('#mode').textContent === 'Debugger paused' &&
        /ft_strlen:(?!48)\d+/.test(
          document.querySelector('#where').textContent,
        ) &&
        window.stopEvidence.some((s) => !s.breakpoint && s.line !== 48),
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
    await page.keyboard.press('F1');
    const consoleCommand = page.locator('.quick-input-widget input').first();
    await consoleCommand.fill('>Debug: Focus on Debug Console View');
    await consoleCommand.press('Enter');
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
    await f.locator('#replay').click();
    const hooks = await f.evaluate(() => window.traceEvidence),
      stops = await f.evaluate(() => window.stopEvidence);
    const trace = [];
    for (let n = 0; n <= hooks.length; n++) {
      for (const stop of stops.filter((s) => s.cursor === n)) {
        stop.replayCursor = trace.length + 1;
        trace.push({ ...stop, kind: 'debug-stop' });
      }
      if (hooks[n]) trace.push(hooks[n]);
    }
    assert.ok(
      hooks.length >= 4500 &&
        trace.length === Number(await f.locator('#time').getAttribute('max')),
    );
    const seek = (n) =>
      f.locator('#time').evaluate((el, n) => {
        el.value = n;
        el.dispatchEvent(new Event('input'));
      }, n);
    const at = async () => Number(await f.locator('#time').inputValue());
    await seek(0);
    await f.locator('#moveFilter').selectOption('files');
    await f.locator('#moveNext').click();
    await f.waitForFunction(() => document.getElementById('flowKind').textContent.includes('cross-file'));
    const crossFileAt = await at();
    assert.equal(trace[crossFileAt - 1].kind, 'enter');
    const siteLabels = await f.locator('#flowRoute .flow-room small').allTextContents();
    assert.notEqual(siteLabels[0].split(':')[0], siteLabels[1].split(':')[0]);
    assert.ok(siteLabels[1].startsWith(path.basename(trace[crossFileAt - 1].file)));
    await f.locator('#moveFilter').selectOption('all');
    for (const n of [
      trace.length,
      Math.floor(trace.length / 2),
      512,
      trace.length - 1,
      0,
    ]) {
      await seek(n);
      const allocations = new Set();
      for (const e of trace.slice(0, n)) {
        if (e.kind === 'alloc') allocations.add(e.ptr);
        if (e.kind === 'free') allocations.delete(e.ptr);
      }
      assert.equal(
        parseInt(await f.locator('#plots').textContent()),
        allocations.size,
      );
    }
    assert.deepEqual(await f.locator('#speed option').allTextContents(), [
      '0.25×',
      '0.5×',
      '1×',
      '2×',
      '4×',
      '8×',
    ]);
    const depth = [],
      stack = [];
    for (const e of trace) {
      if (e.kind === 'enter') stack.push(e.fn);
      depth.push(stack.length);
      if (e.kind === 'exit') stack.pop();
    }
    const call = trace.findIndex((e, i) => e.kind === 'enter' && depth[i] > 1);
    const base =
      trace
        .slice(0, call)
        .findLastIndex(
          (e, i) =>
            e.fn !== trace[call].fn &&
            ['execute', 'enter'].includes(e.kind) &&
            depth[i] === depth[call] - 1,
        ) + 1;
    assert.ok(call > 0 && base > 0);
    await f.locator('#overview').click();
    await seek(base);
    const label = (fn) => fn.split('::').at(-1) + '()';
    const startRoom = label(trace[base - 1].fn),
      destination = label(trace[call].fn);
    await f.waitForFunction(
      (name) =>
        document.querySelector('#compassName').textContent === name &&
        document.querySelector('#roomCompass').dataset.moving === 'false',
      startRoom,
    );
    await f.evaluate(() => {
      const samples = [];
      window.walkSamples = samples;
      function sample() {
        if (window.walkSamples !== samples) return;
        const el = document.querySelector('.object-hit[data-kind="thread"]');
        if (el)
          samples.push({
            x: parseFloat(el.style.left),
            y: parseFloat(el.style.top),
            detail: document.querySelector('#compassDetail').textContent,
          });
        requestAnimationFrame(sample);
      }
      sample();
    });
    await f.locator('#into').click();
    assert.equal(await at(), call + 1);
    await f.waitForFunction(
      (name) =>
        document.querySelector('#compassName').textContent === name &&
        document.querySelector('#roomCompass').dataset.moving === 'false',
      destination,
    );
    const walk = await f.evaluate(() => {
      const samples = window.walkSamples;
      delete window.walkSamples;
      return samples;
    });
    const strides = walk
      .slice(1)
      .map((p, i) => Math.hypot(p.x - walk[i].x, p.y - walk[i].y));
    assert.ok(
      walk.some((p) => p.detail.includes('Corridor')),
      'Character missed the corridor',
    );
    assert.ok(
      strides.filter((d) => d > 0).length >= 10 && Math.max(...strides) < 32,
      'Character jumped across a room',
    );
    assert.equal(
      await f.locator('.room-pin[data-location]').getAttribute('aria-label'),
      destination,
    );
    console.log(
      'Walk',
      startRoom,
      '→',
      destination,
      '·',
      strides.filter((d) => d > 0).length,
      'moving frames · largest step',
      Math.max(...strides).toFixed(1),
      'px',
    );
    const caller = trace[base - 1].fn;
    const sourceAt = async () => {
      const e = trace[(await at()) - 1];
      return e.returnTo?.fn || e.fn;
    };
    await f.locator('#outStep').click();
    assert.equal(await sourceAt(), caller);
    await seek(base);
    await f.locator('#over').click();
    assert.equal(await sourceAt(), caller);
    await f.locator('#prev').click();
    const prior = await at();
    await f.locator('#next').click();
    assert.equal(await at(), prior + 1);
    assert.ok(stops.some((s) => s.breakpoint && Object.hasOwn(s.values, 's')));
    await seek(0);
    await f.locator('#continueBp').click();
    assert.equal(await at(), stops.find((s) => s.breakpoint).replayCursor);
    const saved = stops.find((s) => s.breakpoint);
    await f.locator('#symbols').evaluate((d) => (d.open = true));
    await f.locator('#members button').filter({ hasText: /^s ·/ }).click();
    assert.equal(
      await f.locator('#facts').innerText(),
      's = ' + saved.values.s,
    );
    await seek(0);
    assert.match(await f.locator('#facts').innerText(), /not recorded/);
    await seek(saved.replayCursor);
    assert.equal(
      await f.locator('#facts').innerText(),
      's = ' + saved.values.s,
    );
    await f.locator('#closeBubble').click();
    await f.locator('#symbols').evaluate((d) => (d.open = false));
    const alloc = trace.findIndex((e) => e.kind === 'alloc'),
      free = trace.findIndex(
        (e, i) => i > alloc && e.kind === 'free' && e.ptr === trace[alloc].ptr,
      );
    assert.ok(alloc >= 0 && free > alloc);
    await seek(alloc + 1);
    await f.locator('#yard').click();
    const ghost = f
      .getByRole('button', { name: 'heap ' + trace[alloc].ptr, exact: true })
      .first();
    await ghost.waitFor();
    const box = await ghost.boundingBox();
    await wait(1300);
    const moved = await ghost.boundingBox();
    assert.ok(Math.hypot(box.x - moved.x, box.y - moved.y) > 0.5);
    await ghost.click();
    assert.match(await f.locator('#facts').innerText(), /bytes · Allocated/);
    assert.ok(await f.locator('#sendInstruction').isVisible());
    await evidence(page, 'graveyard');
    await f.locator('#closeBubble').click();
    await seek(free + 1);
    await ghost.waitFor({ state: 'hidden' });
    await seek(alloc + 1);
    await ghost.waitFor();
    await seek(0);
    await f.locator('#speed').selectOption({ label: '8×' });
    await f.locator('#replay').click();
    await wait(600);
    await f.locator('#replay').click();
    assert.ok((await at()) > 40);
    await f.locator('#overview').click();
    assert.ok(await f.locator('#optimize').isDisabled());
    await seek(0);
    await f.locator('#optimize').click();
    console.log(
      'Replay',
      hooks.length,
      'events;',
      stops.length,
      'LLDB captures;',
      await f.locator('#notice').innerText(),
    );
    await changeMode('BooBug IDE');
    await f.locator('#files').waitFor();
    await f.locator('#files').click();
    await f
      .locator('#fileList')
      .getByRole('button', { name: 'main.c', exact: true })
      .click();
    const mapGroup = f.locator('.world-pane');
    const rect = await mapGroup.boundingBox();
    const shellWidth = (await f.locator('#workspace').boundingBox()).width;
    assert.ok(Math.abs(rect.width / shellWidth - 0.6) < 0.03);
    await evidence(page, 'dungeon-workspace');
    await page.mouse.move(rect.x + rect.width + 3, rect.y + rect.height / 2);
    await page.mouse.down();
    await page.mouse.move(rect.x + rect.width - 80, rect.y + rect.height / 2, {
      steps: 8,
    });
    await page.mouse.up();
    await wait(750);
    const resized = await mapGroup.boundingBox();
    assert.ok(resized.width < rect.width - 45, 'Dungeon divider did not resize');
    const preservedCursor = await at();
    await changeMode('VS Code Style');
    await f.locator('#files').waitFor({ state: 'hidden' });
    await changeMode('BooBug IDE');
    await f.locator('#files').waitFor();
    const restored = await f.locator('.world-pane').boundingBox();
    assert.ok(
      Math.abs(restored.width - resized.width) < 10,
      'Divider width was not restored.',
    );
    assert.equal(
      await at(),
      preservedCursor,
      'Layout change lost the replay cursor.',
    );
    console.log(
      'Dragged divider and restored',
      Math.round(restored.width),
      'px; replay cursor',
      preservedCursor,
    );
    if (
      process.env.BOOBUG_CAPTURE_DIR &&
      process.env.BOOBUG_CAPTURE_WALK === '1'
    ) {
      await seek(base);
      await f.locator('#overview').click();
      await f.locator('#follow').click();
      await f.locator('#speed').selectOption({ label: '0.5×' });
      await f.waitForFunction(
        (name) => document.querySelector('#compassName').textContent === name,
        startRoom,
      );
      await wait(850);
      const frames = await fs.mkdtemp(
        path.join(process.env.BOOBUG_CAPTURE_DIR, 'walk-'),
      );
      const clip = await f.locator('body').boundingBox();
      let frame = 0;
      async function capture() {
        await page.screenshot({
          clip,
          path: path.join(frames, String(frame++).padStart(3, '0') + '.png'),
        });
        await wait(55);
      }
      for (let i = 0; i < 5; i++) await capture();
      for (const [control, room] of [
        ['into', destination],
        ['outStep', startRoom],
      ]) {
        await f.locator('#' + control).click();
        let arrived = 0;
        for (let i = 0; i < 120 && arrived < 10; i++) {
          await capture();
          const settled = await f.evaluate(
            (room) =>
              document.querySelector('#compassName').textContent === room &&
              document.querySelector('#roomCompass').dataset.moving === 'false',
            room,
          );
          arrived = settled ? arrived + 1 : 0;
        }
        assert.equal(arrived, 10, 'Camera did not reach ' + room);
      }
      console.log('Room walk recording', frames);
    }
    if (
      process.env.BOOBUG_CAPTURE_DIR &&
      process.env.BOOBUG_CAPTURE_MOTION === '1'
    ) {
      const frames = await fs.mkdtemp(
        path.join(process.env.BOOBUG_CAPTURE_DIR, 'frames-'),
      );
      const clip = await f.locator('body').boundingBox();
      let serial = 0;
      async function film(count) {
        for (let i = 0; i < count; i++) {
          await page.screenshot({
            clip,
            path: path.join(frames, String(serial++).padStart(3, '0') + '.png'),
          });
          await wait(65);
        }
      }
      await seek(alloc + 1);
      await f.locator('#yard').click();
      await seek(alloc);
      await film(3);
      await f.locator('#next').click();
      await film(17);
      await ghost.click();
      await film(5);
      await f.locator('#closeBubble').click();
      await seek(free);
      await film(3);
      await f.locator('#next').click();
      await film(10);
      console.log('Captured allocation, wandering ghost and release:', frames);
    }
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

// Run the app in a disposable profile. All debugger and trace data comes from the native process.
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function verify() {
  const profile = await fs.mkdtemp(
    path.join(process.env.KIROCREW_SCRATCH || os.tmpdir(), 'boobug-verify-'),
  );
  const args = ['--user-data-dir=' + profile, '--disable-gpu'];
  if (process.env.BOOBUG_TEST_NESTED === '1') args.push('--no-sandbox');
  if (!process.env.BOOBUG_TEST_APP) args.push(root);
  const app = await electron.launch({
    executablePath: process.env.BOOBUG_TEST_APP || require('electron'),
    args,
  });
  let capture,
    recording = true;
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(12000);
    const id = (name) => page.locator('#' + name);
    const pin = (name) =>
      page.getByRole('button', { name: name + '()', exact: true });
    const text = (selector, value) =>
      page.waitForFunction(
        ([q, v]) => document.querySelector(q)?.textContent === v,
        [selector, value],
      );
    const frame = (name, line) => text('#stack .active', name + ' · ' + line);
    const click = (name) => id(name).click();
    async function toggle(room) {
      await pin(room).click({ button: 'right' });
      await click('entryBp');
    }
    const evidence = process.env.BOOBUG_CAPTURE_DIR;
    await pin('worker').waitFor();
    if (evidence) {
      await fs.mkdir(evidence, { recursive: true });
      capture = (async () => {
        for (let i = 0; recording && i < 240; i++) {
          const t = Date.now();
          await page.screenshot({
            path: path.join(evidence, String(i).padStart(3, '0') + '.png'),
            scale: 'css',
          });
          await wait(Math.max(0, 125 - (Date.now() - t)));
        }
      })();
    }
    // Keep both rooms visible while a real unpaused run starts three workers.
    await click('fit');
    await click('start');
    await page.waitForFunction(() => {
      const tags = [...document.querySelectorAll('.name-tag[data-kind="thread"]')];
      const names = tags.map(t => t.textContent);
      const where = document.querySelector('#location');
      const activeRoom = document.querySelector('.room-pin[data-location="live"]');
      return names.includes('Main thread') && ['Worker 1','Worker 2','Worker 3'].every(n => names.includes(n)) &&
        document.querySelector('.live-line') && activeRoom && where.dataset.mode === 'live' &&
        where.textContent.includes(activeRoom.getAttribute('aria-label') + ':' + where.dataset.line);
    });
    const visibleNames = await page.locator('.name-tag').evaluateAll(tags => tags.map(t => {
      const {left, top, right, bottom} = t.getBoundingClientRect();
      return {left, top, right, bottom, name: t.textContent};
    }));
    for (const [i, a] of visibleNames.entries()) {
      for (const b of visibleNames.slice(i + 1)) {
        assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
          'Overlapping labels: ' + a.name + ' / ' + b.name);
      }
    }
    if (evidence) await page.screenshot({path: path.join(evidence, 'live.png')});
    await text('#phase', 'Ended');
    await page.locator('.room-pin[data-location="last"]').waitFor();
    assert.equal(await page.locator('.live-line').count(), 0);
    assert.equal(await id('location').getAttribute('data-mode'), 'last');
    await pin('worker').dblclick();
    await text('#cursor', 'Ln 6, Col 1');
    await toggle('worker');
    await page.locator('.breakpoint-line').first().waitFor();
    await click('start');
    await frame('worker', 7);
    await page.locator('.room-pin[data-pc="true"]').filter({hasText:'worker()'}).waitFor();
    assert.ok(await page.locator('.pc-line').count());
    assert.equal(await id('location').getAttribute('data-line'), '7');
    assert.equal(await id('location').getAttribute('data-mode'), 'paused');
    assert.equal(await page.locator('.live-line').count(), 0);
    if (evidence) await page.screenshot({path: path.join(evidence, 'breakpoint.png')});
    const thread = (await page.locator('#threads .active').innerText())
      .split(' · ')
      .at(-1);
    const stoppedThread = page.locator('.object-hit[data-thread="' + thread + '"]');
    await stoppedThread.waitFor();
    await page.locator('.name-tag[data-kind="thread"][data-current="true"]').click();
    await toggle('worker');
    await click('next');
    await frame('worker', 8);
    assert.equal(await page.locator('.breakpoint-line').count(), 0);
    assert.match(await id('vars').innerText(), /number = [123]\b/);
    await click('next');
    await frame('worker', 9);
    await page
      .getByRole('button', { name: 'Inspect lantern in worker', exact: true })
      .click();
    await page.waitForFunction(() =>
      /^lantern = 0x/.test(document.querySelector('#notice').textContent),
    );
    const stats = await id('stats').innerText();
    await wait(300);
    assert.equal(await id('stats').innerText(), stats);
    if (evidence)
      await page.screenshot({
        path: path.join(evidence, 'inspection.png'),
        scale: 'css',
      });
    await click('continue');
    await text('#phase', 'Running');
    await click('pause');
    await text('#phase', 'Paused');
    await page.locator('#stack .active').waitFor();
    await click('continue');
    await text('#phase', 'Ended');
    assert.match(
      await id('stats').innerText(),
      /4 threads · 3 allocated \/ 3 freed/,
    );
    console.log('Lantern', await id('stats').innerText());
    await id('open').selectOption('haunted');
    await pin('worker_main').waitFor();
    await click('fit');
    await pin('worker_main').dblclick();
    await text('#cursor', 'Ln 156, Col 1');
    await toggle('worker_main');
    await click('start');
    await frame('worker_main', 157);
    await toggle('worker_main');
    for (const line of [158, 159]) {
      await click('next');
      await frame('worker_main', line);
    }
    await click('stepIn');
    await page.waitForFunction(() =>
      document
        .querySelector('#stack .active')
        ?.textContent.startsWith('trace_event ·'),
    );
    await click('stepOut');
    await page.waitForFunction(() =>
      document
        .querySelector('#stack .active')
        ?.textContent.startsWith('worker_main ·'),
    );
    await click('continue');
    await text('#phase', 'Ended');
    assert.match(await id('console').innerText(), /Final treasure: 31/);
    console.log('Haunted Dungeon', await id('stats').innerText());
    await click('fit');
    await click('replay');
    await click('follow');
    await text('#mode', 'Recorded replay');
    await page.locator('.recorded-line').first().waitFor();
    assert.equal(await id('location').getAttribute('data-mode'), 'replay');
    const pos = () => pin('main').evaluate((b) => parseFloat(b.style.left));
    const before = await pos();
    // The first recorded call from main into trace_event crosses a corridor.
    await page.waitForFunction(
      () =>
        !!document.querySelector(
          '.object-hit[data-kind="thread"][data-fn="trace_event"]',
        ),
    );
    await wait(1250);
    assert.ok(Math.abs((await pos()) - before) > 8);
    if (evidence)
      await page.screenshot({
        path: path.join(evidence, 'replay.png'),
        scale: 'css',
      });
    await click('replay');
    assert.equal(await id('phase').innerText(), 'Ended');
    recording = false;
    await capture;
    await id('open').selectOption('lantern');
    await pin('worker').waitFor();
    await toggle('worker');
    await click('start');
    await frame('worker', 7);
    await click('edit');
    await page.evaluate(() =>
      window.addEventListener(
        'boobug:edit-request',
        ({ detail }) => {
          window.acceptancePacket = detail;
          window.boobugEdits.propose(
            detail,
            detail.source.replace('number * 10', 'number * 11') +
              '\nint lamp_count(void) { return 3; }',
          );
        },
        { once: true },
      ),
    );
    await id('prompt').fill('Change lantern brightness');
    await click('request');
    await click('accept');
    await pin('lamp_count').waitFor();
    await text('#mode', 'Edited source');
    assert.equal(await page.locator('.live-line,.recorded-line,.pc-line,.room-pin[data-location]').count(), 0);
    assert.ok(await id('continue').isDisabled());
    assert.equal(
      await page.evaluate(() =>
        window.boobugEdits.propose(window.acceptancePacket, 'stale'),
      ),
      false,
    );
    await click('stop');
    await text('#phase', 'Ended');
    await toggle('worker');
    await click('start');
    await text('#phase', 'Ended');
    assert.match(await id('console').innerText(), /glows at 33/);
    // Undo the buffer edit so closing the test window never discards a user's file.
    await page.locator('#editor').click();
    await page.keyboard.press('Meta+z');
    await pin('lamp_count').waitFor({ state: 'detached' });
    console.log(
      'Map navigation, native controls, live locals, replay and revision checks passed.',
    );
  } finally {
    recording = false;
    await capture?.catch(() => {});
    // This process and profile belong exclusively to the acceptance run.
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
    await fs.rm(profile, { recursive: true, force: true });
  }
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

const assert = require('node:assert/strict');

module.exports = async function verify({page, f, evidence}) {
  await f.evaluate(() => {
    window.memoryTrace = [];
    window.memoryStops = {};
    window.addEventListener('message', ({data: m}) => {
      if (m.type === 'trace') window.memoryTrace.push(...m.events);
      if (m.type === 'capture' || m.type === 'captureUpdate') window.memoryStops[m.capture.stopId] = m.capture;
    });
  });
  const {plot, wander} = await import('../desktop/graveyard.js');
  const smallPlot = plot(0,64), largePlot = plot(1,8192);
  assert.ok(largePlot.size * largePlot.rows >= 2 * smallPlot.size * smallPlot.rows);
  for (const h of [smallPlot, largePlot]) {
    for (let t = 0; t < 16000; t += 10) {
      const p = wander({...h, number: h.slot + 1}, t);
      assert.ok(p.u >= h.u && p.u < h.u+h.size && p.v >= h.v && p.v < h.v+h.rows);
    }
  }
  const pin = f.getByRole('button', {name: 'inspect_floor()', exact: true});
  await pin.click({button: 'right'});
  await f.locator('#bp').click();
  await f.locator('#run').click();
  await f.waitForFunction(() => Object.values(window.memoryStops).some(s =>
    s.inspection.stack.some(f => f.name === 'main' && f.items)));
  const stop = await f.evaluate(() => Object.values(window.memoryStops).at(-1));
  console.log('Paused', stop.inspection.stack.map(s => s.name).join(' ← '));
  const calls = stop.inspection.stack.filter(s => s.name === 'factorial');
  assert.deepEqual(calls.map(f => f.items.find(i => i.name === 'n').value), ['1','2','3','4']);
  assert.equal(new Set(calls.map(f => f.id)).size, 4);
  const item = (rows, name) => rows.find(v => v.name === name);
  const vars = calls[0].items;
  const cells = item(vars, 'values').pages[0];
  assert.deepEqual(cells.map(v => Number(v.value)), [1, 3, 5, 7, 9]);
  assert.equal(BigInt(item(vars, 'cell').target), BigInt(cells[2].address));
  assert.equal(item(vars, 'relic').pages[0][0].pages[0][0].value, '5');
  const trace = await f.evaluate(() => window.memoryTrace);
  const allocs = trace.filter(e => e.kind === 'alloc');
  assert.deepEqual(allocs.map(e => e.bytes), [64,8192]);
  const small = allocs[0];
  assert.equal(BigInt(item(stop.inspection.stack.find(f => f.name === 'main').items, 'small').target), BigInt(small.ptr));
  await f.locator('#stackToggle').click();
  await f.getByRole('button', {name:/L5 +factorial\(1\)/}).click();
  const summary = name => f.locator('#stackObjects > details > summary').filter({has: f.getByText(name, {exact:true})});
  await summary('values').click();
  await summary('cell').click();
  assert.match(await f.locator('.pointer-target').innerText(), /values\[2\]/);
  await evidence(page, 'stack-floors');
  await f.getByRole('button', {name:/L1 +main/}).click();
  await summary('ledger').click();
  await f.locator('.stack-object.array .floor-links button').last().click();
  await f.locator('.indexed-cells').getByText('[9]', {exact:true}).waitFor();
  assert.match(await f.locator('.indexed-cells').innerText(), /27/);
  assert.ok(await f.locator('.indexed-cells > details').count() <= 8);
  const threads = await f.locator('#stackThread option').evaluateAll(os => os.map(o => o.value));
  assert.ok(threads.length >= 2);
  const worker = trace.find(e => e.kind === 'thread-start')?.thread;
  assert.ok(worker && worker !== stop.thread);
  await f.locator('#stackThread').selectOption(String(worker));
  await f.waitForFunction(tid => Object.values(window.memoryStops).some(s => s.thread === tid && s.inspection.stack.some(f => f.name === 'watch')), worker);
  assert.match(await f.locator('#stackFloors').innerText(), /watch/);
  await f.locator('#stackThread').selectOption(String(stop.thread));
  await f.waitForFunction(() => document.querySelector('#where').textContent.includes('inspect_floor'));
  await f.locator('#yard').click();
  const target = f.getByRole('button',{name: 'heap ' + small.ptr, exact:true});
  await target.waitFor();
  const start = await target.boundingBox();
  await page.waitForTimeout(760);
  const moved = await target.boundingBox();
  assert.ok(Math.hypot(start.x - moved.x, start.y - moved.y) > .1);
  await target.evaluate(el => el.click());
  await f.waitForFunction(() => /64 bytes.*Allocated.*small/.test(document.querySelector('#facts').textContent));
  assert.equal(await f.locator('#sourceRef').innerText(), 'tower.c:' + small.line);
  await evidence(page, 'heap-64');
  await f.locator('#closeBubble').click();
  await f.locator('#liveOut').click();
  await f.waitForFunction(id => Object.values(window.memoryStops).some(s =>
    s.thread === Number(id.split('/').at(-1)) && s.stopId !== id && s.inspection.stack[0].name === 'factorial'), stop.stopId);
  const afterReturn = await f.evaluate(() => Object.values(window.memoryStops).at(-1));
  console.log('LLDB Step Out:', afterReturn.returned || 'return unavailable', afterReturn.inspection.stack[0].name);
  if (afterReturn.returned) {
    assert.equal(afterReturn.returned.value, '1');
    assert.ok(afterReturn.returned.fn.endsWith('::inspect_floor'));
  }
  await f.locator('#liveContinue').click();
  await f.waitForFunction(() => document.querySelector('#mode').textContent === 'Recorded session');
  const {events, stops} = await f.evaluate(() => ({events: window.memoryTrace, stops: Object.values(window.memoryStops)}));
  const merged = [];
  for (let n=0; n<=events.length; n++) {
    merged.push(...stops.filter(s => s.cursor === n));
    if (events[n]) merged.push(events[n]);
  }
  const seek = n => f.locator('#time').evaluate((el,n) => {
    el.value = n;
    el.dispatchEvent(new Event('input'));
  }, n);
  const released = merged.findIndex(e => e.kind === 'free' && e.ptr === small.ptr);
  assert.ok(released > 0);
  await seek(0);
  await f.locator('#thread').selectOption(String(stop.thread));
  await f.locator('#moveFilter').selectOption('recursive');
  await f.locator('#moveNext').click();
  await f.waitForFunction(() => document.getElementById('flowKind').textContent === 'Recurse');
  assert.deepEqual(await f.locator('#flowRoute strong').allTextContents(), ['factorial()', 'factorial()']);
  const recursionCursor = Number(await f.locator('#time').inputValue());
  assert.equal(merged[recursionCursor - 1].kind, 'enter');
  assert.equal(merged[recursionCursor - 1].thread, stop.thread);
  await f.locator('#moveNext').click();
  await f.locator('#moveBack').click();
  assert.equal(Number(await f.locator('#time').inputValue()), recursionCursor);
  await f.locator('#moveFilter').selectOption('all');
  const releaseBatch = merged.findIndex((e, i) => i > released && e.kind === 'free' && e.bytes === 0 && e.ptr !== allocs[1].ptr);
  assert.ok(releaseBatch > released);
  await seek(releaseBatch);
  assert.equal(parseInt(await f.locator('#plots').innerText()), 256);
  assert.ok(await f.locator('.object-hit[data-kind=heap]').count() <= 8);
  await seek(released + 1);
  await target.waitFor({state:'hidden'});
  await seek(released);
  await target.waitFor();
  // Observe what the shipped canvas actually paints while stepping the real trace.
  await f.evaluate(() => {
    window.castCaptions = new Set();
    const paint = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (this.canvas.id === 'world' && /^(Declare |Alloc \+|Free −)/.test(text))
        window.castCaptions.add(text);
      return paint.call(this, text, ...args);
    };
    window.restoreCastProbe = () => { CanvasRenderingContext2D.prototype.fillText = paint; };
  });
  await f.locator('#yardClose').click();
  await f.locator('#findRoom').click();
  await f.locator('#functionResults button').filter({has: f.getByText('main', {exact:true})}).click();
  const allocated = merged.findIndex(e => e.kind === 'alloc' && e.ptr === small.ptr);
  const captureCast = async name => {
    if (!process.env.BOOBUG_CAPTURE_DIR) return;
    const scene = f.locator('#scene');
    await evidence(scene, 'spell-' + name);
    for (let i = 0; i < 10; i++) {
      await evidence(scene, 'spell-' + name + '-' + i);
      await page.waitForTimeout(45);
    }
  };
  await seek(allocated);
  await page.waitForTimeout(250);
  await f.evaluate(() => window.castCaptions.clear());
  await f.locator('#next').click();
  await f.waitForFunction(() => window.castCaptions.has('Declare small') && window.castCaptions.has('Alloc +64 B'));
  await captureCast('allocation');
  await seek(released);
  await f.locator('#next').click();
  await f.waitForFunction(() => window.castCaptions.has('Free −64 B'));
  await captureCast('release');
  await seek(allocated + 1);
  const quiet = await f.evaluate(async () => {
    window.castCaptions.clear();
    for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
    return window.castCaptions.size === 0;
  });
  assert.ok(quiet, 'scrubbing restores heap state without playing historical effects');
  await f.evaluate(() => window.restoreCastProbe());
  console.log('Canvas effects verified: Declare small, Alloc +64 B, Free −64 B.');
  await f.locator('#yard').click();
  await seek(released);
  if (process.env.BOOBUG_CAPTURE_DIR) {
    const path = require('node:path');
    const fs = require('node:fs/promises');
    const dir = path.join(process.env.BOOBUG_CAPTURE_DIR, 'release-frames');
    await fs.mkdir(dir, {recursive:true});
    const scene = f.locator('#scene');
    for (let i = 0; i < 20; i++) {
      if (i === 10) await f.locator('#next').click();
      await scene.screenshot({path: path.join(dir, String(i).padStart(2,'0') + '.png'), scale:'css'});
      await page.waitForTimeout(65);
    }
  }
  await seek(merged.findIndex(e => e.stopId === stop.stopId) + 1);
  await f.locator('#thread').selectOption(String(stop.thread));
  await f.locator('#stackToggle').click();
  assert.equal(await f.locator('.stack-floor').filter({hasText:'factorial'}).count(), 4);
  await f.getByRole('button', {name:/L5 +factorial\(1\)/}).click();
  await summary('values').click();
  await f.waitForFunction(() => document.querySelectorAll('.indexed-cells > details').length === 5);
  await seek(0);
  assert.equal(await f.locator('.stack-floor').count(), 0);
  console.log('Verified', events.length, 'real events, 4 recursive floors, worker stack, indexed data, pointer identity, heap and reverse seek.');
};

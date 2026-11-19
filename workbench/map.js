import { Dungeon } from '../desktop/dungeon.js';
const api = acquireVsCodeApi(),
  $ = (id) => document.getElementById(id),
  send = (type, data = {}) => api.postMessage({ type, ...data });
let events = [],
  revision = '',
  state = 'ready',
  playing = false,
  index = 0,
  timer,
  roomForMenu,
  mode = 'live';
const map = new Dungeon($('world'), {
  pick(h) {
    if (h.type === 'thread') return send('thread', { thread: h.thread });
    select(h.fn);
    send('select', {
      fn: h.fn,
      line: h.variable?.line || h.event?.line,
      variable: h.variable?.name,
    });
  },
  definition(fn) {
    select(fn);
    send('definition', { fn });
  },
  menu(fn, p) {
    const r = map.rooms.get(fn);
    if (!r || r.scope) return;
    roomForMenu = fn;
    $('bp').textContent =
      (map.fileBreakpoints.get(r.file)?.has(r.entry) ? 'Remove' : 'Set') +
      ' entry breakpoint';
    const c = $('context');
    c.hidden = false;
    c.style.left =
      Math.max(0, Math.min(p.x, $('scene').clientWidth - 170)) + 'px';
    c.style.top =
      Math.max(0, Math.min(p.y, $('scene').clientHeight - 34)) + 'px';
  },
});
map.wasFollowing = true;
function icon(key) {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const f = map.atlas?.frames[key]?.frame;
  if (f && map.image.naturalWidth)
    c.getContext('2d').drawImage(map.image, f.x, f.y, f.w, f.h, 0, 0, 32, 32);
  return c;
}
function members(r) {
  $('symbolTitle').textContent = r.label + ' · ' + r.file.split('/').at(-1);
  const parts = r.variables.concat(
    r.branches.map((b) => ({
      name: b.kind,
      line: b.line,
      kind: 'scope',
      sprite:
        b.kind === 'switch'
          ? 'gateSwitch'
          : b.kind === 'if'
            ? 'gateIf'
            : 'gateLoop',
    })),
  );
  const nodes = parts.map((v) => {
    const b = document.createElement('button');
    b.append(icon(v.sprite), v.name + ' · ' + v.line);
    b.title = v.kind + ' · ' + r.file + ':' + v.line;
    b.onclick = () =>
      send('select', {
        fn: r.name,
        line: v.line,
        variable: v.kind === 'scope' ? null : v.name,
      });
    return b;
  });
  $('members').replaceChildren(...nodes);
}
function select(fn) {
  const r = map.rooms.get(fn);
  if (!r) return;
  map.selected = fn;
  $('selected').textContent = r.scope ? r.label : r.label + '()';
  $('selected').title = r.file;
  $('request').disabled = !!r.scope;
  members(r);
}
function breaks(items) {
  map.fileBreakpoints.clear();
  for (const item of items) {
    const set = map.fileBreakpoints.get(item.file) || new Set();
    set.add(item.line);
    map.fileBreakpoints.set(item.file, set);
  }
}
function stopReplay() {
  playing = false;
  clearInterval(timer);
  timer = null;
  $('replay').textContent = 'Replay';
}
function phase() {
  const labels = {
    ready: 'Static map',
    launching: 'Launching',
    running: 'Live · last observed',
    paused: 'Debugger paused',
    ended: 'Recorded session',
    scanning: 'Checking memory',
    building: 'Building',
    error: 'Run failed',
  };
  $('mode').textContent =
    mode === 'replay' ? 'Recorded replay' : labels[state] || state;
  $('count').textContent = events.length ? events.length + ' events' : '';
  $('replay').disabled = !events.length || !['ended', 'error'].includes(state);
  $('run').disabled = [
    'paused',
    'running',
    'launching',
    'scanning',
    'building',
  ].includes(state);
}
function mark(point) {
  map.location = point;
  if (!point) {
    $('where').textContent = '';
    return;
  }
  const r = map.rooms.get(point.fn);
  $('where').textContent =
    map.threadName(point.thread) + ' · ' + (r?.label || '') + ':' + point.line;
  $('where').title = point.file + ':' + point.line;
}
function replayPoint(i) {
  const e = events[i];
  if (!e || ['exit', 'thread-exit'].includes(e.kind)) return;
  mark({ ...e, mode: 'replay' });
  send('replay', { revision, index: i });
}
function seek(n) {
  map.reset();
  map.recording = true;
  map.freezeMotion = true;
  let latest = -1;
  for (let i = 0; i < n; i++) {
    map.observe(events[i], { seek: true });
    if (!['exit', 'thread-exit'].includes(events[i].kind)) latest = i;
  }
  index = n;
  mark(null);
  replayPoint(latest);
  $('time').value = n;
}
$('replay').onclick = () => {
  if (playing) {
    stopReplay();
    map.freezeMotion = true;
    return;
  }
  if (mode !== 'replay' || index >= events.length) seek(0);
  mode = 'replay';
  playing = true;
  map.recording = true;
  map.paused = false;
  map.freezeMotion = false;
  $('time').hidden = false;
  $('time').max = events.length;
  $('replay').textContent = 'Pause replay';
  phase();
  timer = setInterval(() => {
    if ([...map.actors.values()].some((a) => !a.dead && a.path.length)) return;
    if (index >= events.length) {
      stopReplay();
      return;
    }
    map.observe(events[index]);
    replayPoint(index++);
    $('time').value = index;
  }, 145);
};
$('time').oninput = () => {
  stopReplay();
  mode = 'replay';
  seek(Number($('time').value));
  phase();
};
$('world').addEventListener('pointermove', () => {
  if (!map.following && map.wasFollowing) {
    send('follow', { value: false });
    map.wasFollowing = false;
  }
});
$('follow').onclick = () => {
  map.follow();
  map.wasFollowing = true;
  send('follow', { value: true });
};
$('overview').onclick = () => {
  map.following = false;
  map.userCamera = false;
  map.fit();
  send('follow', { value: false });
};
$('in').onclick = () => map.zoom(1.25);
$('out').onclick = () => map.zoom(0.8);
$('run').onclick = () => send('debug');
$('request').onclick = () => send('request');
$('paste').onclick = () => send('paste');
$('bp').onclick = () => {
  send('breakpoint', { fn: roomForMenu });
  $('context').hidden = true;
};
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#context')) $('context').hidden = true;
});
const legend = {
  'thread-idle0': 'Thread',
  'ghost-idle0': 'Heap',
  book: 'Local',
  crystal: 'Pointer',
  chest: 'Array',
  keyScroll: 'Parameter',
  urn: 'Static',
  obelisk: 'Global',
  inkwell: 'Char buffer',
  cabinet: 'Struct / union',
  cauldron0: 'Memory function',
  sluice0: 'I/O function',
  ouroboros: 'Recursion',
  gateIf: 'Branch',
  gateLoop: 'Loop',
  gateSwitch: 'Switch',
};
map.image.src = $('world').dataset.sheet;
window.addEventListener('message', async ({ data: m }) => {
  if (m.type === 'atlas') {
    map.atlas = m.atlas;
    await map.image.decode();
    $('legend').replaceChildren();
    for (const [key, title] of Object.entries(legend)) {
      const span = document.createElement('span');
      span.append(icon(key), title);
      $('legend').append(span);
    }
    const r = map.rooms.get(map.selected);
    if (r) members(r);
    return;
  }
  if (m.type === 'model') {
    stopReplay();
    mode = 'live';
    $('time').hidden = true;
    $('notice').hidden = true;
    map.reset();
    map.model(m.rooms);
    breaks(m.breakpoints);
    select(m.selected);
    events = m.events;
    for (const e of events) map.observe(e, { seek: true });
    revision = m.revision;
    state = m.state;
    map.paused = state === 'paused';
    if (map.paused && m.location)
      map.stopped(m.location.thread, {
        local: true,
        name: m.location.fn,
        line: m.location.line,
      });
    mark(m.location);
    phase();
  }
  if (m.type === 'state') {
    state = m.state;
    map.paused = state === 'paused';
    if (!map.paused) map.pc = null;
    if (state === 'ended')
      for (const a of map.actors.values()) a.dead = performance.now();
    phase();
  }
  if (m.type === 'trace') {
    events.push(...m.events);
    for (const e of m.events) map.observe(e);
    phase();
  }
  if (m.type === 'location') mark(m.location);
  if (m.type === 'selection') select(m.fn);
  if (m.type === 'stopped') {
    map.stopped(m.thread, { local: true, name: m.fn, line: m.line });
    select(m.fn);
  }
  if (m.type === 'breaks') breaks(m.breakpoints);
  if (m.type === 'notice' || m.type === 'value') {
    $('notice').hidden = false;
    $('notice').textContent = m.text || m.name + ' = ' + m.value;
    if (m.type === 'notice' && m.text.startsWith('Edit request'))
      $('paste').hidden = false;
    if (m.pointer) {
      const v = /0x[0-9a-f]+/i.exec(m.value);
      if (v) {
        const address = BigInt(v[0]);
        const heap = [...map.heap.values()].find(
          (h) =>
            !h.dead &&
            address >= BigInt(h.ptr) &&
            address < BigInt(h.ptr) + BigInt(h.bytes),
        );
        map.pointer = { fn: m.fn, name: m.name, heap };
      }
    }
  }
});
send('ready');

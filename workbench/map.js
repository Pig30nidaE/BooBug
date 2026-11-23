import { StackView, referencesTo } from './stack-view.js';
import { CallFlow } from './call-flow.js';
import { MemoryView } from './memory-view.js';
import './call-flow.css';
import { navigation } from './map-navigation.js';
import { Transport } from './transport.js';
import { Workshop } from './workshop.js';
import { workbench } from './shell.js';
import { projectExplorer } from './explorer.js';
import { Dungeon } from '../desktop/dungeon.js';
import { host as api } from './shell-bootstrap.js';
const $ = (id) => document.getElementById(id),
  send = (type, data = {}) => api.postMessage({ type, ...data });
const shell = workbench(send, id => stack.inspectFrame(id));
const explorer = projectExplorer(send, shell.source);
let events = [],
  revision = '',
  state = 'ready',
  captures = [],
  selection = null,
  recordingId = '',
  roomForMenu,
  mode = 'live';
let traceLimited = false, programExited = false;
const map = new Dungeon($('world'), {
  manualCamera() { if (map.wasFollowing) setFollow(false); },
  district(i) {
    nav.district(i);
  },
  view(level, i) {
    nav.update(level, i);
  },
  pick(h) {
    if (document.body.dataset.layout === 'dungeon' && ['room', 'atlas-room'].includes(h.type) && !map.rooms.get(h.fn)?.scope) {
      shop.open(h.fn);
      select(h.fn);
      send('select', {fn:h.fn});
      return;
    }
    if (h.type === 'district') {
      map.focusDistrict(h.district);
      return nav.district(h.district);
    }
    if (
      h.type === 'atlas-room' ||
      (h.type === 'room' && map.level !== 'detail')
    ) {
      setFollow(false);
      map.focusRoom(h.fn);
      return map.actions.definition(h.fn);
    }
    if (h.type === 'thread') {
      if (transport.record) return transport.selectThread(h.thread);
      return send('thread', { thread: h.thread });
    }
    showBubble(h);
    select(h.fn);
    send('select', {
      fn: h.fn,
      line: h.variable?.line || h.event?.line,
      variable: h.variable?.name,
    });
  },
  presence({ room, physical, point, actor }) {
    const card = $('roomCompass');
    card.hidden = !room;
    if (!room) return;
    const physicalName = physical
      ? (physical.label || physical.name) + '()'
      : 'Corridor';
    const moving = !!actor && physical !== room;
    const source = room.file?.split('/').at(-1) || '';
    card.dataset.moving = String(moving);
    card.style.setProperty('--room-ink', room.design.ink);
    $('compassMode').textContent = ['last', 'live'].includes(point.mode)
      ? 'Last observed function'
      : 'Current function';
    $('compassName').textContent = (room.label || room.name) + '()';
    $('compassDetail').textContent = moving
      ? map.threadName(point.thread) + ' · ' + physicalName
      : room.design.title + ' · ' + source + ':' + point.line;
  },
  definition(fn) {
    if (document.body.dataset.layout === 'dungeon' && !map.rooms.get(fn)?.scope) shop.open(fn);
    select(fn);
    if (document.body.dataset.layout === 'dungeon') {
      setFollow(false);
      map.roomTarget = map.rooms.get(fn)?.center;
      map.reduceCameraMotion = document.body.dataset.reducedMotion === 'true' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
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
const nav = navigation(map, select, setFollow, fn => shop.open(fn));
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
    b.onclick = () => {
      $('symbols').open = false;
      showBubble({ type: 'variable', fn: r.name, variable: v });
      send('select', {
        fn: r.name,
        line: v.line,
        variable: v.kind === 'scope' ? null : v.name,
      });
    };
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
  $('request').disabled = false;
  $('addRoom').disabled = $('removeRoom').disabled = $('addStatement').disabled = !!r.scope;
  members(r);
  scheduleInsights();
}
function breaks(items) {
  bound=items;
  map.fileBreakpoints.clear();
  for (const item of items) {
    const set = map.fileBreakpoints.get(item.file) || new Set();
    set.add(item.line);
    map.fileBreakpoints.set(item.file, set);
  }
}
const transport = new Transport(map, (point, index, snapshot) => {
  if (mode !== 'replay' || $('notice').dataset.kind === 'value')
    $('notice').hidden = true;
  mode = 'replay';
  shell.state(state,mode);
  shell.recorded(snapshot);
  if (
    selection?.type === 'error' &&
    !map.faults.some(
      (f) => f.kind === selection.event.kind && f.ptr === selection.event.ptr,
    )
  ) {
    selection = null;
    $('bubble').hidden = true;
  }
  $('mode').textContent = 'Recorded replay';
  mark(point ? { ...point, mode: 'replay' } : null);
  if (point && (!transport.playing || shop.fn) && !shop.report) shop.open(point.fn);
  send('replay', {
    revision,
    run: recordingId,
    index,
    cursor: snapshot?.cursor,
    thread: transport.thread,
    stopLine: snapshot?.line,
    stopFn: snapshot?.fn,
    stopId: snapshot?.stopId,
    sourcePoint: !!point,
    stop: !!snapshot,
  });
  if (selection) bubbleFacts();
  api.setState({
    ...api.getState(),
    replay: {
      revision,
      run: recordingId,
      cursor: transport.cursor,
      thread: transport.thread,
      speed: transport.speed,
      follow: map.following,
      camera: map.camera,
      playing: transport.playing,
    },
  });
  stack.render();
  yardStatus();
});
let liveCapture, liveStopId, bound = [];
function stackPosition() {
  const replay = transport.active;
  return {replay, paused: !replay && state === 'paused',
    capture: replay ? transport.captures.find(s => s.replayCursor === transport.cursor && s.thread === transport.thread) : liveCapture,
    cursor: replay ? (transport.rawIndex[transport.cursor - 1] ?? -1) + 1 : events.length,
    thread: replay ? transport.thread : map.focusThread,
    selectThread: id => transport.selectThread(id)};
}
const stack = new StackView(map, send, stackPosition, icon);
$('thread').addEventListener('change', scheduleInsights);
const flow = new CallFlow(map, icon, move => {
  if (!move || !transport.record) return;
  transport.seekRaw(move.at, move.thread);
}, openAt, move => {
  if (!move) return;
  if (transport.record) flow.jump(move);
  $('yardClose').click();
  stack.thread = move.thread;
  stack.open(true);
});
function openAt(fn, line) {
  if (!map.rooms.has(fn)) return;
  select(fn);
  setFollow(false);
  map.focusRoom(fn);
  send('definition', {fn, line});
}
const memory = new MemoryView($('memoryLedger'), {
  canSeek: () => !!transport.record,
  seek: cursor => transport.seekRaw(cursor, events[cursor - 1]?.thread),
  focus(row) {
    const h = map.heap.get(row.ptr);
    if (h?.number !== row.number) return;
    map.inspectHeap(h.page);
    setFollow(false);
    showBubble({type: 'heap', fn: h.fn, event: h});
    yardStatus();
  },
  source(file, line) {
    const room = [...map.rooms.values()].find(r => r.file === file && !r.scope && r.start <= line && line <= r.end);
    if (room) openAt(room.name, line);
  },
});
let insightFrame;
const shop = new Workshop(map,icon,{
  select, send,
  object(fn,kind,fields){send('object',{fn,kind,...fields,revision});},
  notice(text){$('notice').hidden=false;$('notice').textContent=text;},
  restoreFollow(value) {
    map.wasFollowing=value;
    $('follow').setAttribute('aria-pressed',String(value));
    send('follow',{value});
  },
  position() {
    const p=stackPosition();
    const recorded=p.replay && transport.record.events[transport.record.last(transport.cursor,transport.thread)];
    return {...p, events, state, playing:transport.playing, point:map.location, capture:p.replay
      ? recorded?.kind === 'debug-stop' ? recorded : null : liveCapture};
  },
  current() {
    shop.report=null;
    delete document.body.dataset.diagnostic;
    const p=map.location;
    if (p) { shop.open(p.fn); send('definition',{fn:p.fn,line:p.line}); }
  },
  canSeek:()=>!!transport.record,
  seek(at){transport.seekRaw(at,events[at-1]?.thread);},
  source(fn,line){send('definition',{fn,line});},
  reportLocation(room,line) {
    if(transport.playing) transport.pause(false);
    shell.source.mark(null);
    send('definition',{fn:room.name,line});
    select(room.name);
  },
  leaveReport() {
    const p=map.location;
    shell.source.mark(p);
    if(p) send('definition',{fn:p.fn,line:p.line});
  },
  verified:(file,line)=>bound.some(b=>b.file===file && b.line===line && b.verified===line),
});
function scheduleInsights() {
  if (insightFrame) return;
  insightFrame = requestAnimationFrame(() => {
    insightFrame = null;
    shop.render();
    const {cursor} = stackPosition();
    const thread = transport.active ? transport.thread
      : state === 'paused' ? (liveCapture?.thread ?? map.focusThread)
      : transport.thread ?? map.tracked ?? map.location?.thread ?? map.focusThread;
    flow.render(stack.calls, cursor, thread, !!transport.record, events.length > 0);
    map.callRouteMoving = transport.active ? transport.playing : state === 'running';
    const open = memory.summary(cursor);
    $('yardTotal').textContent = open.count ? open.bytes + ' B' : '';
    $('yard').title = open.count + ' recorded allocations open · ' + open.bytes + ' bytes';
    const atEnd = state === 'ended' && (!transport.active || transport.cursor === transport.record.events.length);
    map.atRecordedExit = atEnd && programExited && !traceLimited;
    if (!$('memoryLedger').hidden) memory.render(cursor, atEnd && programExited,
      traceLimited || (atEnd && !programExited));
  });
}
function yardStatus() {
  scheduleInsights();
  const pages = Math.max(1, Math.ceil(map.nextSlot / 8));
  $('plots').textContent =
    map.heap.size + ' occupied · ' + (map.heapPage + 1) + ' / ' + pages + ' · scaled plots';
  $('yardPrev').disabled = map.heapPage <= 0;
  $('yardNext').disabled = map.heapPage + 1 >= pages;
}
function setFollow(value) {
  if (value) map.follow();
  else map.following = false;
  map.wasFollowing = value;
  $('follow').setAttribute('aria-pressed', String(value));
  send('follow', { value });
}
function bubbleFacts() {
  if (!selection) return;
  const { fn, variable, event, type } = selection,
    room = map.rooms.get(fn);
  if (!room) return;
  const title =
    variable?.name ||
    (event
      ? (type === 'error' ? event.kind : 'Allocation') + ' ' + event.ptr
      : room.label + (room.scope ? '' : '()'));
  $('subject').textContent = title;
  $('sourceRef').textContent =
    room.file.split('/').pop() +
    ':' +
    (variable?.line || event?.line || room.start);
  $('sourceRef').title = room.file + ' · ' + revision;
  let facts = '', observed;
  $('objectMeta').textContent = '';
  if (event) {
    const current = map.heap.get(event.ptr);
    const allocated = current && current.number === event.number;
    const present = transport.active
      ? transport.record.events
          .slice(0, transport.cursor)
          .some(
            (e) =>
              e.kind === 'alloc' &&
              e.ptr === event.ptr &&
              e.timeUs === event.timeUs,
          )
      : true;
    facts =
      type === 'error'
        ? event.kind === 'leak'
          ? 'Confirmed leak'
          : 'Confirmed use-after-free'
        : event.bytes +
          ' bytes · ' +
          (allocated
            ? current.corrupt
              ? 'Confirmed leak'
              : 'Allocated'
            : present
              ? 'Released'
              : 'Outside this replay position');
  }
  if (type === 'heap') {
    const refs = map.heap.get(event.ptr)?.number === event.number ? referencesTo(event, stackPosition().capture) : [];
    facts += ' · Pointer ' + (refs.join(', ') || 'unavailable');
  }
  if (variable) {
    const reading =
      transport.active &&
      transport.captures.findLast(
        (s) =>
          s.replayCursor === transport.cursor &&
          s.thread === transport.thread &&
          s.fn === fn,
      );
    const stop = stackPosition().capture;
    const frame = stop?.inspection.stack.find(f => (f.fn === fn || room.scope) &&
      f.items?.some(v => v.name === variable.name && v.file === room.file && v.line === variable.line));
    observed = frame?.items.find(v => v.name === variable.name && v.line === variable.line);
    const value = observed?.value ?? reading?.values?.[variable.name];
    facts =
      value !== undefined
        ? variable.name + ' = ' + value
        : transport.active
          ? 'Value not recorded at this event'
          : variable.kind;
    if (observed) $('objectMeta').textContent = (observed.type || 'Type unavailable') +
      ' · ' + (observed.address || 'Address unavailable') + ' · ' +
      (['static', 'shared'].includes(observed.scope) ? 'Program lifetime' : frame.name + ' · LLDB frame ' + frame.id);
    if (observed || transport.active) linkPointer(fn, variable, value);
  }
  $('facts').textContent = facts;
  const cells = [];
  if (variable?.array) {
    const bound = observed?.count ?? (variable.array.count || Number(variable.array.bound)),
      n = Number.isInteger(bound) && bound > 0 ? Math.min(bound, 12) : 0;
    const values = new Map(Object.values(observed?.pages || {}).flat().map(cell => [cell.name, cell.value]));
    for (let i = 0; i < n; i++) {
      const index = '[' + i + ']';
      cells.push(values.has(index) ? index + ' ' + values.get(index) : index);
    }
    const storage = ['static','global'].includes(variable.kind) || room.scope ? 'Static storage' : 'Stack buffer';
    $('objectMeta').textContent = (observed ? storage : storage + ' declaration') +
      (bound ? ' · ' + bound + ' contiguous cells' : '') +
      ($('objectMeta').textContent ? ' · ' + $('objectMeta').textContent : '');
    if (variable.fields)
      $('facts').textContent += ' · ' + variable.fields.join(', ');
    if (!n || bound > n)
      cells.push(
        n ? '… ' + bound + ' cells' : '[' + variable.array.bound + ']',
      );
  } else if (variable?.fields) cells.push(...variable.fields);
  $('cells').replaceChildren(
    ...cells.map((name) => {
      const el = document.createElement('span');
      el.textContent = name;
      return el;
    }),
  );
}
function linkPointer(fn, v, value) {
  map.pointer = null;
  const ptr = v?.pointer && /0x[0-9a-f]+/i.exec(value || '');
  if (!ptr) return;
  const n = BigInt(ptr[0]);
  const heap = [...map.heap.values()].find(
    (h) => n >= BigInt(h.ptr) && n < BigInt(h.ptr) + BigInt(h.bytes),
  );
  if (heap) map.pointer = { fn, name: v.name, heap };
}
function showBubble(h) {
  stack.open(false);
  if (
    selection?.fn !== h.fn ||
    selection?.variable?.name !== h.variable?.name ||
    selection?.event?.ptr !== h.event?.ptr
  )
    $('instruction').value = '';
  selection = h;
  if (h.type === 'heap') memory.select(h.event.number);
  map.pointer = null;
  $('bubble').hidden = false;
  bubbleFacts();
  const roomPin = map.labels.get(h.fn);
  const center = h.x !== undefined ? h.x + h.w / 2 : roomPin?.offsetLeft;
  $('bubble').classList.toggle(
    'right',
    Number.isFinite(center) && center < map.canvas.width / 2,
  );

  send('object', {
    fn: h.fn,
    kind: h.type,
    name: h.variable?.name,
    ptr: h.event?.ptr,
    line: h.variable?.line || h.event?.line,
    revision,
  });
}
$('closeBubble').onclick = () => {
  selection = null;
  map.pointer = null;
  $('bubble').hidden = true;
};
$('sendInstruction').onclick = () => send('request',{instruction:$('instruction').value});
$('yard').onclick = () => {
  shop.close();
  stack.open(false);
  map.inspectHeap();
  setFollow(false);
  $('yardNav').hidden = false;
  $('memoryLedger').hidden = false;
  yardStatus();
};
$('yardClose').onclick = () => {
  $('memoryLedger').hidden = $('yardNav').hidden = true;
};
$('stackToggle').addEventListener('click', () => {
  if (!$('stackTower').hidden) $('yardClose').click();
});
$('yardPrev').onclick = () => {
  map.inspectHeap(map.heapPage - 1);
  yardStatus();
};
$('yardNext').onclick = () => {
  map.inspectHeap(map.heapPage + 1);
  yardStatus();
};
function phase() {
  shell.state(state,mode);
  const labels = {
    ready: '',
    launching: 'Launching',
    running: 'Live · last observed',
    paused: 'Debugger paused',
    ended: 'Recorded session',
    scanning: 'Checking memory',
    building: 'Building',
    error: 'Run failed',
  };
  $('mode').textContent =
    mode === 'replay' ? 'Recorded replay' : labels[state] ?? state;
  if (!transport.record)
    $('count').textContent = events.length
      ? events.length + ' events'
      : 'No recording';
  yardStatus();
  $('replay').disabled = !events.length || !['ended', 'error'].includes(state);
  $('buildProject').disabled = !map.rooms.size || ['building', 'launching'].includes(state);
  $('run').disabled = !map.rooms.size || [
    'paused',
    'running',
    'launching',
    'scanning',
    'building',
  ].includes(state);
}
function mark(point) {
  scheduleInsights();
  shell.source.mark(point);
  map.location = point;
  if (!point) {
    $('where').textContent = '';
    return;
  }
  const r = map.rooms.get(point.fn);
  $('where').textContent =
    map.threadName(point.thread) + ' · ' + (r?.label || '') + ':' + point.line;
  $('where').title =
    point.file + ':' + point.line + (point.kind ? ' · ' + point.kind : '');
}
$('world').addEventListener('pointermove', () => {
  if (!map.following && map.wasFollowing) {
    setFollow(false);
  }
});
$('follow').onclick = () => setFollow(!map.following);
$('overview').onclick = () => {
  if (shop.close()) return;
  setFollow(false);
  map.userCamera = false;
  map.fit(true);
  $('yardClose').click();
};
$('in').onclick = () => {
  setFollow(false);
  map.zoom(1.25);
};
$('out').onclick = () => {
  setFollow(false);
  map.zoom(0.8);
};
$('world').addEventListener(
  'wheel',
  () => {
    if (map.wasFollowing) setFollow(false);
  },
  { passive: true },
);
$('programArgs').oninput = (e) => send('programArgs', { text: e.target.value });
$('run').onclick = () => shell.source.settled(() => send('debug'));
$('request').onclick = () => showBubble({ type: 'room', fn: map.selected });
$('paste').onclick = () => send('paste');
// Temporary map actions (contracts/map-edit.d.ts). The map will send the same message.
$('addRoom').onclick = () =>
  send('mapEdit', { revision, edit: { kind: 'addRoom', after: map.selected } });
$('removeRoom').onclick = () =>
  send('mapEdit', { revision, edit: { kind: 'removeRoom', room: map.selected } });
$('addStatement').onclick = () =>
  send('mapEdit', { revision, edit: { kind: 'addStatement', room: map.selected } });
$('addFile').onclick = () =>
  send('mapEdit', { revision, edit: { kind: 'addFile', near: map.selected } });
$('bp').onclick = () => {
  send('breakpoint', { fn: roomForMenu });
  $('context').hidden = true;
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    $('yardClose').click();
    stack.open(false);
    $('closeBubble').click();
    if (!$('browser').hidden) explorer.close();
    $('context').hidden = true;
  }
});
document.addEventListener('pointerdown', (e) => {
  if (!$('browser').hidden && !e.target.closest('#browser,#files')) explorer.close(false);
  if (!e.target.closest('#context')) $('context').hidden = true;
});
const legend = {
  'thread-idle0': 'Thread',
  interlock0: 'Synchronization',
  stackLit: 'Stack frame',
  'ghost-idle0': 'Heap',
  book: 'Local',
  crystal: 'Pointer',
  chest: 'Array',
  keyScroll: 'Parameter',
  urn: 'Static',
  obelisk: 'Global',
  inkwell: 'Char buffer',
  cabinet: 'Struct / union',
  harvestIdol0: 'Program entry',
  boneCoffer: 'Allocation room / vault',
  skullReliquary: 'Release function',
  lunarDial: 'Loop room',
  cauldron0: 'Memory function',
  sluice0: 'I/O function',
  ouroboros: 'Recursion',
  gateIf: 'Branch',
  gateLoop: 'Loop',
  gateSwitch: 'Switch',
};
map.image.src = $('world').dataset.sheet;
window.addEventListener('message', async ({ data: m }) => {
  if (m.type === 'programArgs') {
    $('programArgs').value = m.text;
    return;
  }
  shell.receive(m);
  explorer.receive(m);
  if (m.type === 'workshopReport') { shop.inspectReport(m.text,m.probe); return; }
  if (m.type === 'output' && m.text?.includes('SUMMARY: AddressSanitizer: double-free') && !shop.report)
    shop.inspectReport(m.text);
  if (m.type === 'layout') {
    $('files').hidden = m.value !== 'dungeon';
    if (m.value !== 'dungeon') { explorer.close(false); shop.close(); }
    return;
  }
  if (m.type === 'capture' || m.type === 'captureUpdate') {
    const i = captures.findIndex(s => s.stopId === m.capture.stopId);
    if (i < 0) captures.push(m.capture);
    else captures[i] = m.capture;
    if (state === 'paused' && m.focused !== false && m.capture.stopId === liveStopId) liveCapture = m.capture;
    scheduleInsights();
    stack.render();
    if (selection?.type === 'heap') bubbleFacts();
    for (const name of m.capture.changed)
      map.effects.set('value:' + m.capture.fn + ':' + name, performance.now());
    return;
  }
  if (m.type === 'atlas') {
    map.atlas = m.atlas;
    await map.image.decode();
    flow.key = null;
    scheduleInsights();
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
    shop.reset();
    liveStopId=m.liveStop;
    programExited = m.programExited === true;
    traceLimited = m.traceLimited === true;
    transport.reset();
    captures = m.captures || [];
    if (recordingId !== m.run || revision !== m.revision) $('yardClose').click();
    recordingId = m.run;
    mode = 'live';
    selection = null;
    $('bubble').hidden = true;
    $('notice').hidden = true;
    map.reset();
    nav.close();
    if (revision !== m.revision || !map.rooms.size) map.model(m.rooms);
    breaks(m.breakpoints);
    select(m.selected);
    events = m.events;
    memory.reset(events);
    liveCapture = m.state === 'paused' ? captures.find(s => s.stopId === m.liveStop) : null;
    stack.reset(events);
    for (const e of events) map.observe(e, { seek: true });
    revision = m.revision;
    state = m.state;
    map.paused = state === 'paused';
    if (state === 'running') map.freezeMotion = false;
    if (map.paused && m.location)
      map.stopped(m.location.thread, {
        local: true,
        name: m.location.fn,
        line: m.location.line,
      }, { seek: true });
    mark(m.location);
    if (map.paused && m.location) shop.open(m.location.fn);
    if (['ended', 'error'].includes(state)) {
      transport.load(events, captures);
      const saved = api.getState()?.replay;
      if (saved && saved.revision === revision && saved.run === recordingId) {
        transport.selectThread(saved.thread);
        $('speed').value = saved.speed + '×';
        $('speed').onchange();
        map.following = saved.follow;
        map.camera = saved.camera;
        transport.seek(saved.cursor);
        if (saved.playing) transport.play();
      }
    }
    stack.render();
    phase();
  }
  if (m.type === 'state') {
    programExited = m.programExited === true;
    traceLimited = m.traceLimited === true;
    state = m.state;
    if (state !== 'paused') { liveCapture = null; liveStopId = null; }
    stack.render();
    if (state !== 'paused' && $('notice').dataset.kind === 'value') {
      $('notice').hidden = true;
      map.pointer = null;
    }
    map.paused = state === 'paused';
    if (!map.paused) map.pc = null;
    if (state === 'running') map.freezeMotion = false;
    if (['ended', 'error'].includes(state)) {
      for (const a of map.actors.values()) a.exiting = true;
      transport.load(events, captures);
    }
    phase();
  }
  if (m.type === 'trace') {
    events.push(...m.events);
    memory.append(m.events);
    stack.calls.append(m.events);
    stack.render();
    for (const e of m.events) map.observe(e);
    if (selection?.event) bubbleFacts();
    phase();
  }
  if (m.type === 'state' && selection) bubbleFacts();
  if (m.type === 'location' && !transport.active) mark(m.location);
  if (m.type === 'selection') select(m.fn);
  if (m.type === 'stopped') {
    liveStopId=m.stopId;
    liveCapture=captures.find(c=>c.stopId===liveStopId);
    if (!shop.report) shop.open(m.fn);
    map.stopped(m.thread, { local: true, name: m.fn, line: m.line }, {seek:true});
    select(m.fn);
    scheduleInsights();
  }
  if (m.type === 'breaks') {
    breaks(m.breakpoints);
    transport.controls();
  }
  if (m.type === 'notice' || m.type === 'value') {
    if (m.type === 'value' && (state !== 'paused' || transport.active)) return;
    $('notice').dataset.kind = m.type;
    $('notice').hidden = false;
    $('notice').textContent = m.text || m.name + ' = ' + m.value;
    if (m.type === 'notice' && m.text.startsWith('Edit request'))
      $('paste').hidden = false;
    if (m.type === 'value' && selection?.fn === m.fn && selection?.variable?.name === m.name) {
      if (stackPosition().capture) bubbleFacts();
      else $('facts').textContent = m.name + ' = ' + m.value;
    }
    if (
      m.pointer &&
      selection?.fn === m.fn &&
      selection?.variable?.name === m.name
    ) {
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

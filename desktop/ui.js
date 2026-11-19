import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution';
import { Dungeon } from './dungeon';
const $ = (id) => document.getElementById(id),
  api = window.workbench,
  call = (op, p) => api.invoke(op, p);
self.MonacoEnvironment = {
  getWorker: () => new Worker('./dist/editor.worker.js'),
};
monaco.editor.defineTheme('dark-modern', {
  base: 'vs-dark',
  inherit: true,
  rules: [],
  colors: {
    'editor.background': '#1F1F1F',
    'editor.foreground': '#CCCCCC',
    'editorLineNumber.foreground': '#6E7681',
    'editorLineNumber.activeForeground': '#CCCCCC',
    'editor.selectionBackground': '#264F78',
    'editor.lineHighlightBorder': '#2B2B2B',
  },
});
const editor = monaco.editor.create($('editor'), {
  value: '',
  language: 'c',
  theme: 'dark-modern',
  glyphMargin: true,
  automaticLayout: true,
  minimap: { enabled: false },
  fontFamily: 'Menlo, monospace',
  fontSize: 13,
  lineHeight: 21,
  scrollBeyondLastLine: false,
  padding: { top: 13 },
  overviewRulerBorder: false,
});
const traceLine = editor.createDecorationsCollection(),
  pc = editor.createDecorationsCollection(),
  bpDec = editor.createDecorationsCollection(),
  selDec = editor.createDecorationsCollection();
let doc,
  rev = 0,
  parsed = -1,
  rooms = [],
  selected,
  lines = new Set(),
  verified = new Map(),
  parseTimer,
  loading = false;
let run = null,
  phase = 'ready',
  inspection = null,
  history = [],
  playback = false,
  index = 0,
  playTimer,
  recordedThreads = new Set(),
  alloc = 0,
  free = 0;
let packet, contextFn, desiredVar, desiredThread, lastTrace;
const active = () =>
  ['building', 'launching', 'running', 'paused', 'scanning'].includes(phase);
const stale = () => run && run.rev !== rev;
const enabled = (id, on) => ($(id).disabled = !on);
function notice(text = '') {
  $('notice').textContent = text;
  $('notice').hidden = !text;
}
function output(text) {
  const el = $('console');
  el.textContent = (el.textContent + text).slice(-40000);
  el.scrollTop = el.scrollHeight;
}
function error(e) {
  notice(
    String(e.message || e).replace(
      /^Error invoking remote method 'ide': Error: /,
      '',
    ),
  );
}
function action(fn) {
  return (...args) =>
    Promise.resolve()
      .then(() => fn(...args))
      .catch(error);
}
function controls() {
  const paused = phase === 'paused' && !stale();
  enabled('start', !!doc && (!active() || stale()) && parsed === rev);
  enabled('build', !!doc && !active());
  enabled('leaks', !!doc && !active() && parsed === rev);
  enabled('stop', active());
  enabled('pause', phase === 'running' && !stale());
  for (const id of ['continue', 'stepIn', 'next', 'stepOut'])
    enabled(id, paused);
  enabled('replay', !!history.length && !active() && !stale());
  enabled('edit', !!selected && parsed === rev);
  $('start').textContent =
    active() && stale() ? 'Restart Debug' : '▶ Start Debug';
  $('phase').textContent = {
    ready: 'Ready',
    building: 'Building',
    launching: 'Launching',
    scanning: 'Memory check',
    running: 'Running',
    paused: 'Paused',
    ended: 'Ended',
    error: 'Build / debug error',
  }[phase];
  $('mode').textContent = stale()
    ? 'Edited source'
    : playback
      ? 'Recorded replay'
      : phase === 'paused'
        ? 'Debugger paused'
        : phase === 'running'
          ? 'Live · last observed'
          : map.location?.mode === 'last'
            ? 'Ended · last observed'
            : history.length
            ? 'Recorded session'
            : 'Static map';
  $('revision').textContent =
    (doc && doc.text !== editor.getValue() ? 'Unsaved · ' : '') + 'r' + rev;
  $('stats').textContent = history.length
    ? history.length +
      ' events · ' +
      recordedThreads.size +
      ' threads · ' +
      alloc +
      ' allocated / ' +
      free +
      ' freed'
    : '';
}
const map = new Dungeon($('world'), {
  pick: (hit) => action(pick)(hit),
  definition: (fn) => selectRoom(fn, true),
  menu: context,
});
function range(r) {
  return new monaco.Range(r.start, r.startColumn + 1, r.end, r.endColumn + 1);
}
function reveal(line, focus = false) {
  if (!line) return;
  editor.setPosition({ lineNumber: line, column: 1 });
  editor.revealLineInCenterIfOutsideViewport(line);
  if (focus) editor.focus();
}
function selectRoom(fn, jump = false) {
  const r = rooms.find((r) => r.name === fn);
  if (!r) return;
  selected = fn;
  map.selected = fn;
  $('roomname').textContent = fn + '()';
  selDec.set([
    {
      range: range(r),
      options: { isWholeLine: true, className: 'source-selection' },
    },
  ]);
  if (jump) reveal(r.start, true);
  else editor.revealLineInCenterIfOutsideViewport(r.start);
  controls();
}
function context(fn, p) {
  selectRoom(fn);
  contextFn = fn;
  const room = rooms.find((r) => r.name === fn);
  $('entryBp').textContent =
    (lines.has(room.entry) ? 'Remove' : 'Set') + ' entry breakpoint';
  const el = $('context');
  el.hidden = false;
  el.style.left = Math.min(p.x, $('scene').clientWidth - 173) + 'px';
  el.style.top = Math.min(p.y, $('scene').clientHeight - 38) + 'px';
}
$('entryBp').onclick = action(() => {
  const r = rooms.find((r) => r.name === contextFn);
  $('context').hidden = true;
  if (r) return toggle(r.entry);
});
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#context')) $('context').hidden = true;
});
function paintBreaks() {
  map.breakpoints = lines;
  bpDec.set(
    [...lines].map((line) => ({
      range: new monaco.Range(line, 1, line, 1),
      options: {
        isWholeLine: true,
        className: 'breakpoint-line',
        zIndex: 2,
        glyphMarginClassName: verified.get(line)?.verified
          ? 'bp'
          : 'bp-unverified',
        glyphMarginHoverMessage: {
          value: verified.get(line)?.verified
            ? 'Verified at line ' + verified.get(line).line
            : 'Source breakpoint',
        },
        stickiness:
          monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
      },
    })),
  );
}
async function toggle(line) {
  if (!line) return;
  if (lines.has(line)) lines.delete(line);
  else lines.add(line);
  verified.delete(line);
  paintBreaks();
  if (
    run &&
    !stale() &&
    ['building', 'launching', 'running', 'paused'].includes(phase)
  )
    await call('breaks', { id: run.id, lines: [...lines] });
}
editor.onMouseDown((e) => {
  if (
    e.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN &&
    e.target.position
  )
    action(toggle)(e.target.position.lineNumber);
});
editor.addCommand(
  monaco.KeyCode.F9,
  action(() => toggle(editor.getPosition().lineNumber)),
);
editor.onDidChangeCursorPosition((e) => {
  $('cursor').textContent =
    'Ln ' + e.position.lineNumber + ', Col ' + e.position.column;
  if (loading || parsed !== rev) return;
  const r = rooms.find(
    (r) => e.position.lineNumber >= r.start && e.position.lineNumber <= r.end,
  );
  if (r && r.name !== selected) {
    selected = r.name;
    map.selected = r.name;
    $('roomname').textContent = r.name + '()';
    selDec.set([
      {
        range: range(r),
        options: { isWholeLine: true, className: 'source-selection' },
      },
    ]);
  }
});
async function parse() {
  const version = rev,
    result = await call('parse', { text: editor.getValue() });
  if (version !== rev) return;
  parsed = rev;
  rooms = result.rooms;
  map.model(rooms);
  const name = rooms.some((r) => r.name === selected)
    ? selected
    : rooms[0]?.name;
  if (name) selectRoom(name);
  else {
    selected = null;
    $('roomname').textContent = 'No functions';
    selDec.clear();
  }
  if (result.incomplete && !active())
    notice('Incomplete C source. The map shows parsed functions.');
  controls();
}
function clearReplay() {
  paintLocation(null);
  map.freezeMotion = false;
  clearInterval(playTimer);
  playTimer = null;
  playback = false;
  $('replay').textContent = 'Replay';
  $('timeline').hidden = true;
}
// The editor and map share one source location. Live trace batches publish
// their last mapped event; an LLDB stop takes precedence until Continue.
function hasSourceLocation(event) {
  // Exit hooks receive the function address, not the source line of return.
  if (!event || event.kind === 'exit' || event.kind === 'thread-exit') return false;
  const room = map.rooms.get(event.fn);
  return room && event.line >= room.start && event.line <= room.end;
}
function paintLocation(event, mode) {
  const room = event && map.rooms.get(event.fn);
  if (!room || !(event.line >= room.start && event.line <= room.end)) {
    map.location = null;
    traceLine.clear();
    $('location').textContent = '';
    $('location').removeAttribute('data-line');
    $('location').removeAttribute('data-mode');
    return;
  }
  const {fn, line, thread} = event;
  map.location = {fn, line, thread, mode};
  $('location').dataset.mode = mode;
  $('location').textContent = map.threadName(thread) + ' · ' + fn + '():' + line;
  $('location').dataset.line = String(line);
  if (mode === 'paused') {
    traceLine.clear();
    return;
  }
  traceLine.set([{
    range: new monaco.Range(line, 1, line, 1),
    options: {
      isWholeLine: true,
      className: mode === 'live' ? 'live-line' : 'recorded-line',
      linesDecorationsClassName: mode === 'live' ? 'live-glyph' : 'replay-glyph',
      zIndex: 4,
    },
  }]);
  if (map.following && mode !== 'last') editor.revealLineInCenterIfOutsideViewport(line);
}
function emptyInspect() {
  inspection = null;
  pc.clear();
  map.pc = null;
  map.pointer = null;
  for (const id of ['stack', 'vars']) $(id).replaceChildren();
}
editor.onDidChangeModelContent(() => {
  if (loading) return;
  rev++;
  parsed = -1;
  lines = new Set(
    Array.from(
      { length: bpDec.length },
      (_, i) => bpDec.getRange(i)?.startLineNumber,
    ).filter(Boolean),
  );
  verified.clear();
  paintBreaks();
  clearReplay();
  lastTrace = null;
  map.reset();
  emptyInspect();
  notice(active() ? 'Source changed. Restart Debug to use this revision.' : '');
  clearTimeout(parseTimer);
  parseTimer = setTimeout(action(parse), 120);
  call('dirty', { value: doc?.text !== editor.getValue() });
  controls();
});
async function open(which) {
  const next = await call('open', { which });
  if (!next) return;
  clearTimeout(parseTimer);
  clearReplay();
  lastTrace = null;
  doc = next;
  rev++;
  run = null;
  phase = 'ready';
  history = [];
  recordedThreads.clear();
  alloc = free = 0;
  loading = true;
  editor.setValue(doc.text);
  loading = false;
  lines.clear();
  verified.clear();
  paintBreaks();
  map.reset();
  emptyInspect();
  $('filename').textContent = doc.file.split('/').at(-1);
  $('reason').textContent = '';
  $('console').textContent = '';
  $('threads').replaceChildren();
  notice();
  await parse();
}
$('open').onchange = action(async () => {
  const v = $('open').value;
  $('open').value = '';
  await open(v);
});
async function save() {
  const text = editor.getValue();
  await call('save', { text, file: doc.file });
  doc.text = text;
  controls();
}
$('save').onclick = action(save);
editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, action(save));
$('build').onclick = action(async () => {
  await call('build', { text: editor.getValue() });
  output('Clang build succeeded.\n');
});
async function start(operation = 'start') {
  if (active() && !stale()) return;
  if (active()) await call('stop');
  clearReplay();
  lastTrace = null;
  phase = 'building';
  run = null;
  emptyInspect();
  map.reset();
  history = [];
  alloc = free = 0;
  recordedThreads.clear();
  verified.clear();
  paintBreaks();
  $('threads').replaceChildren();
  $('console').textContent = '';
  notice();
  controls();
  await call(operation, {
    file: doc.file,
    text: editor.getValue(),
    rev,
    lines: [...lines],
  });
}
$('start').onclick = action(() => start());
$('leaks').onclick = action(() => start('leaks'));
$('stop').onclick = action(() => call('stop'));
for (const name of ['pause', 'continue', 'stepIn', 'next', 'stepOut'])
  $(name).onclick = action(() => call('control', { id: run.id, name }));
$('fit').onclick = () => {
  map.following = false;
  map.userCamera = false;
  map.fit();
};
$('follow').onclick = () => map.follow();
$('plus').onclick = () => map.zoom(1.25);
$('minus').onclick = () => map.zoom(0.8);
function threadRow(id) {
  return map.names.has(id) ? map.threadName(id) + ' · ' + id : map.threadName(id);
}
function listButton(parent, text, fn, selected = false) {
  const b = document.createElement('button');
  b.textContent = text;
  if (selected) b.className = 'active';
  b.onclick = action(fn);
  parent.append(b);
  return b;
}
async function inspectThread(id) {
  map.focusThread = id;
  if (!run || stale() || !active()) return;
  if (phase === 'paused') await call('inspect', { id: run.id, thread: id });
  else if (phase === 'running') {
    desiredThread = id;
    await call('control', { id: run.id, name: 'pause' });
  }
}
async function pick(h) {
  if (h.type === 'thread') {
    await inspectThread(h.thread);
    return;
  }
  selectRoom(h.fn);
  if (h.type === 'variable') {
    desiredVar = h;
    const r = rooms.find((r) => r.name === h.fn);
    reveal(h.variable.line);
    if (inspection) {
      const f = inspection.frames.find((f) => f.name === r.name && f.local);
      if (f && f.id !== inspection.frame) {
        await call('inspect', {
          id: run.id,
          thread: inspection.thread,
          frame: f.id,
        });
        return;
      }
    }
    showVariable(h);
  }
  if (h.type === 'heap' || h.type === 'error') {
    reveal(h.event.line);
    notice(
      (h.type === 'heap'
        ? 'Allocation'
        : h.event.kind === 'leak'
          ? 'Confirmed leak'
          : 'ASan heap-use-after-free') +
        ' · ' +
        h.event.ptr +
        ' · ' +
        h.event.bytes +
        ' B · line ' +
        h.event.line,
    );
  }
}
function showVariable(h) {
  const f = inspection?.frames.find((f) => f.id === inspection.frame);
  const matches =
    f?.name === h.fn && f.local
      ? inspection.groups
          .flatMap((g) => g.values)
          .filter((v) => v.name === h.variable.name)
      : [];
  const v = matches.length === 1 ? matches[0] : null;
  notice(
    v
      ? h.variable.name + ' = ' + v.value + ' · ' + v.type
      : 'Value unavailable in the selected frame. Pause here to inspect ' +
          h.variable.name +
          '.',
  );
  map.pointer = null;
  if (v && h.variable.pointer) {
    const address = /0x[0-9a-f]+/i.exec(v.value)?.[0];
    if (address) {
      const n = BigInt(address),
        heap = [...map.heap.values()].find(
          (h) =>
            !h.dead &&
            n >= BigInt(h.ptr) &&
            n < BigInt(h.ptr) + BigInt(h.bytes),
        );
      map.pointer = { fn: h.fn, name: v.name, heap };
    }
  }
}
function vars(parent, values, snapshot, indent = 0) {
  for (const v of values) {
    const row = document.createElement('div');
    parent.append(row);
    row.style.paddingLeft = indent + 'px';
    const b = listButton(
      row,
      (v.variablesReference ? '▸ ' : '') + v.name + ' = ' + v.value,
      async () => {
        if (!v.variablesReference || inspection !== snapshot) return;
        if (row.childNodes.length > 1) {
          while (row.lastChild !== b) row.lastChild.remove();
          return;
        }
        const vals = await call('children', {
          id: run.id,
          ref: v.variablesReference,
          epoch: snapshot.epoch,
        });
        if (inspection === snapshot) vars(row, vals, snapshot, 10);
      },
    );
    b.title = v.type || v.name;
  }
}
function showInspection(m) {
  inspection = m;
  const f = m.frames.find((f) => f.id === m.frame);
  $('threads').replaceChildren();
  $('stack').replaceChildren();
  $('vars').replaceChildren();
  for (const t of m.threads)
    listButton(
      $('threads'),
      threadRow(t.id),
      () => inspectThread(t.id),
      t.id === m.thread,
    );
  for (const frame of m.frames)
    listButton(
      $('stack'),
      frame.name + ' · ' + frame.line,
      () => call('inspect', { id: run.id, thread: m.thread, frame: frame.id }),
      frame.id === m.frame,
    );
  for (const g of m.groups) {
    const d = document.createElement('details');
    d.open = g.name === 'Locals';
    const s = document.createElement('summary');
    s.textContent = g.name;
    d.append(s);
    $('vars').append(d);
    vars(d, g.values, m);
    if (!g.values.length && g.variablesReference)
      d.ontoggle = action(async () => {
        if (!d.open || d.childNodes.length > 1) return;
        const values = await call('children', {
          id: run.id,
          ref: g.variablesReference,
          epoch: m.epoch,
        });
        if (inspection === m) vars(d, values, m);
      });
  }
  pc.clear();
  if (f?.local) {
    selectRoom(f.name);
    reveal(f.line);
    pc.set([
      {
        range: new monaco.Range(f.line, 1, f.line, 1),
        options: {
          isWholeLine: true,
          className: 'pc-line',
          zIndex: 5,
          linesDecorationsClassName: 'pc-glyph',
        },
      },
    ]);
  }
  map.stopped(m.thread, f?.local ? f : null);
  paintLocation(f?.local ? {fn: f.name, line: f.line, thread: m.thread} : null, 'paused');
  if (desiredVar) {
    showVariable(desiredVar);
    desiredVar = null;
  }
}
api.listen((m) => {
  if (m.type === 'state' && m.phase === 'building')
    run = { id: m.session, rev: m.revision };
  if (!run || m.session !== run.id) return;
  if (m.type === 'state') {
    phase = m.phase;
    $('reason').textContent = m.detail || '';
    if (phase !== 'paused') {
      emptyInspect();
      map.paused = false;
      desiredVar = null;
      if (!stale()) notice();
    } else map.paused = true;
    if (phase === 'running' && !stale()) paintLocation(lastTrace, 'live');
    else if (phase === 'ended' && !stale() && /^Exit /.test(m.detail)) paintLocation(lastTrace, 'last');
    else paintLocation(null);
    if (phase === 'error') notice(m.detail);
    if (phase === 'ended' && !stale()) {
      for (const a of map.actors.values()) a.dead = performance.now();
      verified.clear();
      paintBreaks();
    }
  }
  if (m.type === 'output') output(m.text);
  if (m.type === 'trace') {
    for (const e of m.events) {
      history.push(e);
      recordedThreads.add(e.thread);
      if (e.kind === 'alloc') alloc++;
      if (e.kind === 'free') free++;
      if (!stale() && !playback) {
        map.observe(e);
        if (hasSourceLocation(e)) lastTrace = e;
      }
    }
    if (!stale() && phase === 'running' && !playback) paintLocation(lastTrace, 'live');
    if (phase !== 'paused' && !stale()) {
      $('threads').replaceChildren();
      for (const id of recordedThreads)
        listButton($('threads'), threadRow(id), () => inspectThread(id), phase === 'running' && id === map.location?.thread);
    }
  }
  if (!stale() && m.type === 'breakpoints') {
    verified = new Map(m.items.map((b) => [b.requested, b]));
    paintBreaks();
  }
  if (!stale() && m.type === 'breakpoint') {
    const entry = [...verified].find(([, b]) => b.id === m.breakpoint.id);
    if (entry) {
      verified.set(entry[0], { ...entry[1], ...m.breakpoint });
      paintBreaks();
    }
  }
  if (!stale() && m.type === 'inspection') {
    if (
      desiredThread &&
      m.thread !== desiredThread &&
      m.threads.some((t) => t.id === desiredThread)
    ) {
      const id = desiredThread;
      desiredThread = null;
      action(inspectThread)(id);
      return;
    }
    desiredThread = null;
    showInspection(m);
  }
  controls();
});
function replayAt(n) {
  map.reset();
  map.recording = true;
  let observed = null;
  for (let i = 0; i < n; i++) {
    map.observe(history[i], { seek: true });
    if (hasSourceLocation(history[i])) observed = history[i];
  }
  index = n;
  paintLocation(observed, 'replay');
  $('timeline').value = String(n);
}
$('replay').onclick = () => {
  if (playTimer) {
    clearInterval(playTimer);
    playTimer = null;
    map.freezeMotion = true;
    $('replay').textContent = 'Resume replay';
    return;
  }
  if (!playback || index >= history.length) replayAt(0);
  playback = true;
  map.paused = false;
  map.freezeMotion = false;
  $('timeline').hidden = false;
  $('timeline').max = String(history.length);
  $('replay').textContent = 'Pause replay';
  controls();
  playTimer = setInterval(() => {
    if ([...map.actors.values()].some((a) => !a.dead && a.path.length)) return;
    if (index >= history.length) {
      clearInterval(playTimer);
      playTimer = null;
      $('replay').textContent = 'Replay again';
      return;
    }
    const e = history[index++];
    map.observe(e);
    if (hasSourceLocation(e)) paintLocation(e, 'replay');
    $('timeline').value = String(index);
    $('reason').textContent =
      'Event ' +
      index +
      ' / ' +
      history.length +
      ' · ' +
      e.kind +
      ' ' +
      (e.fn || '');
  }, 155);
};
$('timeline').oninput = () => {
  clearInterval(playTimer);
  playTimer = null;
  $('replay').textContent = 'Resume replay';
  replayAt(Number($('timeline').value));
  map.freezeMotion = true;
  $('reason').textContent = 'Event ' + index + ' / ' + history.length;
};
function selection() {
  const r = rooms.find((r) => r.name === selected);
  if (!r || parsed !== rev) return null;
  return {
    file: doc.file,
    revision: rev,
    node: 'function:' + r.name,
    fn: r.name,
    range: range(r).toJSON?.() || {
      startLineNumber: r.start,
      startColumn: r.startColumn + 1,
      endLineNumber: r.end,
      endColumn: r.endColumn + 1,
    },
    source: editor.getModel().getValueInRange(range(r)),
  };
}
function matches(p) {
  const s = selection();
  return (
    !!s &&
    p &&
    s.file === p.file &&
    s.revision === p.revision &&
    s.node === p.node &&
    s.source === p.source
  );
}
function propose(p, text) {
  if (!matches(p) || typeof text !== 'string') return false;
  packet = p;
  $('replacement').value = text;
  if (!$('proposal').open) $('proposal').showModal();
  return true;
}
window.boobugEdits = Object.freeze({ selection, propose });
$('edit').onclick = () => {
  packet = selection();
  if (!packet) return;
  $('editTitle').textContent = 'Edit ' + packet.fn + '()';
  $('prompt').value = '';
  $('replacement').value = '';
  $('proposal').showModal();
};
$('request').onclick = () => {
  if (!matches(packet)) {
    error(Error('Selection changed. Reopen the request.'));
    return;
  }
  window.dispatchEvent(
    new CustomEvent('boobug:edit-request', {
      detail: { ...packet, instruction: $('prompt').value },
    }),
  );
  $('provider').textContent =
    'Request issued locally. Paste a proposal if no provider is connected.';
};
$('copy').onclick = action(() =>
  call('copy', {
    text: JSON.stringify(
      { ...packet, instruction: $('prompt').value },
      null,
      2,
    ),
  }),
);
$('accept').onclick = () => {
  if (!matches(packet) || !$('replacement').value.trim()) {
    notice('A current selection and replacement are required.');
    return;
  }
  const r = rooms.find((r) => r.name === packet.fn);
  editor.pushUndoStop();
  editor.executeEdits('map-proposal', [
    { range: range(r), text: $('replacement').value },
  ]);
  editor.pushUndoStop();
  $('proposal').close();
};
(async () => {
  const assets = await call('atlas');
  map.image.src = assets.sheet;
  map.atlas = assets.atlas;
  await open('lantern');
  await map.image.decode();
  for (const icon of document.querySelectorAll('canvas.sprite')) {
    icon.width = icon.height = 32;
    const b = map.atlas.frames[icon.dataset.art].frame;
    icon
      .getContext('2d')
      .drawImage(map.image, b.x, b.y, b.w, b.h, 0, 0, 32, 32);
  }
})().catch(error);

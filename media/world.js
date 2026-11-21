const api = acquireVsCodeApi();
const el = (id) => document.getElementById(id);
const send = (type, fields = {}) => api.postMessage({ type, ...fields });
const map = new DungeonMap(el('map'), (fn) => send('locate', { fn }));
let model,
  selected,
  running = false,
  events = [],
  replayTimer,
  summary = '';
const kinds = {
  enter: 'Entered',
  exit: 'Returned',
  execute: 'Executed',
  alloc: 'Allocated',
  free: 'Released',
  uaf: 'Confirmed use-after-free',
};
function button(text, fn) {
  const b = document.createElement('button');
  b.textContent = text;
  b.onclick = fn;
  return b;
}
function status(text) {
  el('status').textContent = text;
}
function mode(text, live = false) {
  el('mode').textContent = text;
  el('mode').classList.toggle('live', live);
}
function select(name) {
  selected = name;
  map.selected = name;
  const room = model?.rooms.find((r) => r.name === name);
  el('selection').textContent = room ? room.name + '()' : 'No functions';
  el('handoff').disabled = !room;
  el('facts').replaceChildren();
  for (const b of el('rooms').children)
    b.setAttribute('aria-pressed', String(b.dataset.fn === name));
  if (!room) return;
  const locate = (line) => send('locate', { fn: name, line });
  el('facts').append(
    button('L' + room.start + '–' + room.end, () => locate(room.start)),
  );
  for (const v of room.variables)
    el('facts').append(
      button((v.pointer ? '*' : '') + v.name, () => locate(v.line)),
    );
  for (const b of room.branches)
    el('facts').append(button(b.kind + ' · ' + b.line, () => locate(b.line)));
}
function reset(clearHistory = true) {
  clearInterval(replayTimer);
  replayTimer = null;
  el('replay').textContent = 'Replay';
  map.clear();
  el('log').replaceChildren();
  el('output').hidden = true;
  el('output').textContent = '';
  running = false;
  el('run').textContent = '▶ Run C';
  el('run').disabled = !model;
  if (clearHistory) {
    events = [];
    summary = '';
  }
  el('replay').disabled = !events.length;
}
function showEvent(e) {
  map.event(e);
  const li = document.createElement('li'),
    tid = document.createElement('span'),
    message = document.createElement('span');
  tid.className = 'tid';
  tid.textContent = 'T' + e.thread;
  message.textContent =
    (kinds[e.kind] || e.kind) +
    (e.kind === 'alloc' ? ' ' + e.bytes + ' B' : '') +
    (['alloc', 'free', 'uaf'].includes(e.kind)
      ? ' · 0x' + e.ptr
      : ' · ' + e.fn + '()');
  li.append(tid, message);
  if (e.line)
    li.append(
      button('L' + e.line, () => send('locate', { fn: e.fn, line: e.line })),
    );
  const list = el('log');
  list.prepend(li);
  if (list.children.length > 60) list.lastChild.remove();
}
el('run').onclick = () => {
  if (running) send('stop');
  else send('run');
};
el('debug').onclick = () => send('debug');
el('handoff').onclick = () => send('handoff');
el('replay').onclick = () => {
  if (replayTimer) {
    clearInterval(replayTimer);
    replayTimer = null;
    el('replay').textContent = 'Replay';
    mode('Replay stopped');
    return;
  }
  map.clear();
  el('log').replaceChildren();
  let i = 0;
  mode('Trace replay');
  el('replay').textContent = 'Stop replay';
  replayTimer = setInterval(() => {
    if (i === events.length) {
      clearInterval(replayTimer);
      replayTimer = null;
      el('replay').textContent = 'Replay';
      mode('Trace recorded');
      status(summary);
      return;
    }
    showEvent(events[i++]);
    status('Recorded event ' + i + ' / ' + events.length);
  }, 160);
};
window.addEventListener('message', ({ data: m }) => {
  switch (m.type) {
    case 'atlas':
      map.atlas = m.atlas;
      break;
    case 'reset':
      model = null;
      reset();
      map.setModel({ rooms: [] });
      select();
      el('rooms').replaceChildren();
      mode('Parsing');
      status('Reading source…');
      break;
    case 'map':
      model = m.model;
      el('file').textContent = model.filename;
      el('run').disabled = false;
      el('room-count').textContent = model.rooms.length + ' rooms';
      el('rooms').replaceChildren();
      for (const room of model.rooms) {
        const b = button(room.name + '()', () =>
          send('locate', { fn: room.name }),
        );
        b.dataset.fn = room.name;
        el('rooms').append(b);
      }
      map.setModel(model, m.selected);
      select(m.selected);
      if (!running && !events.length) {
        mode('Static map');
        status(
          model.incomplete
            ? 'Source has an incomplete C expression.'
            : 'Run C to observe threads and heap events.',
        );
      }
      break;
    case 'selected':
      select(m.name);
      break;
    case 'begin':
      reset();
      running = true;
      el('replay').textContent = 'Replay';
      el('run').textContent = '■ Stop';
      mode('Compiling');
      status('Clang is building this source revision.');
      break;
    case 'phase':
      mode('Live trace', true);
      status('Recording runtime events…');
      break;
    case 'event':
      events.push(m);
      showEvent(m);
      break;
    case 'output':
      el('output').hidden = false;
      el('output').textContent += m.text;
      break;
    case 'notice':
      el('output').hidden = false;
      el('output').textContent += m.text + '\n';
      break;
    case 'result':
      running = false;
      el('run').textContent = '▶ Run C';
      el('replay').disabled = !events.length;
      mode('Trace recorded');
      summary =
        (m.code === null ? 'Stopped' : 'Exited ' + m.code) +
        ' · ' +
        events.length +
        ' events · ' +
        new Set(events.map((e) => e.thread)).size +
        ' threads';
      status(summary);
      break;
    case 'failure':
      running = false;
      el('run').textContent = '▶ Run C';
      el('replay').disabled = !events.length;
      mode('Error');
      status(m.text);
      break;
    case 'copied':
      el('handoff').textContent = 'Copied';
      setTimeout(() => (el('handoff').textContent = 'Copy edit context'), 1100);
      break;
  }
});
send('ready');

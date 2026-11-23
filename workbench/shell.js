import { sourceEditor } from './source-editor.js';

const $ = (id) => document.getElementById(id);
const paths = {
  newFile: 'M9 2H3v14h11V9M13 1v6m-3-3h6',
  openFile: 'M10 2H3v14h11v-5M9 9l7-7m-5 0h5v5',
  openFolder: 'M2 13V4h5l2 2h5v2M2 15l2-6h12l-2 6z',
  files: 'M2 5h5l2 2h7v8H2z',
  play: 'm5 3 9 6-9 6z',
  pause: 'M6 3v12m6-12v12',
  stop: 'M4 4h10v10H4z',
  settings:
    'm9 1 2 3 4 1-1 4 1 4-4 1-2 3-2-3-4-1 1-4-1-4 4-1z M11 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  overview: 'M2 7V2h5m4 0h5v5m0 4v5h-5m-4 0H2v-5',
  follow: 'm9 2 6 7-6 7-6-7z M9 7v4',
  stack: 'm2 6 7-4 7 4-7 4zM2 10l7 4 7-4M2 14l7 3 7-3',
  heap: 'M3 15h12M5 14V7a4 4 0 0 1 8 0v7M7 9h4',
  minus: 'M3 9h12',
  plus: 'M3 9h12M9 3v12',
  edit: 'm3 12 9-9 3 3-9 9-4 1zM10 5l3 3',
  close: 'm4 4 10 10M14 4 4 14',
  previous: 'M3 3v12m11-12-8 6 8 6z',
  next: 'M15 3v12M4 3l8 6-8 6z',
  into: 'M9 2v10m-4-4 4 4 4-4M4 16h10',
  over: 'M2 10c1-9 12-9 13-1m-4-2 4 3 2-5M8 15h2',
  outStep: 'M9 15V4M5 8l4-4 4 4M3 16h3',
  continue: 'm3 3 8 6-8 6zM15 3v12',
  optimize: 'M2 2h5v5H2zM11 11h5v5h-5zM5 8v5h4',
  save: 'M3 2h10l2 2v12H3zM6 2v5h6V2M6 15v-5h6v5',
  inspect: 'm2 9 7-6 7 6-7 6zM9 7v4',
};
function installIcons() {
  for (const button of document.querySelectorAll('[data-icon]')) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('viewBox', '0 0 18 18');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', paths[button.dataset.icon]);
    svg.append(path);
    button.prepend(svg);
    if (button.dataset.tip) button.title = button.dataset.tip;
  }
}
export function workbench(send, inspectFrame) {
  installIcons();
  let projectRoot, activeFile;
  function showLooseFile() {
    if (projectRoot) return;
    const name = activeFile?.split('/').pop();
    $('projectName').textContent = name || 'Files';
    $('emptyTitle').textContent = name ? 'Editing ' + name : 'Open a C project';
  }
  const source = sourceEditor(send, file => {
    if (activeFile === file) return;
    activeFile = file;
    showLooseFile();
  });
  let share = 60,
    allBreaks = [],
    lastPhase;
  function split(value, save) {
    share = Math.max(35, Math.min(75, value));
    document.body.style.setProperty('--world-share', share + '%');
    $('divider').setAttribute('aria-valuenow', Math.round(share));
    if (save) send('preference', { key: 'split', value: share });
  }
  const divider = $('divider');
  divider.onpointerdown = (e) => {
    e.preventDefault();
    divider.setPointerCapture(e.pointerId);
  };
  divider.onpointermove = (e) => {
    if (!divider.hasPointerCapture(e.pointerId)) return;
    const box = $('workspace').getBoundingClientRect();
    split(((e.clientX - box.left) / box.width) * 100, false);
  };
  divider.onlostpointercapture = () => split(share, true);
  divider.onkeydown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      split(share + (e.key === 'ArrowLeft' ? -1 : 1), true);
    }
  };
  $('resetSplit').onclick = () => split(60, true);
  $('browseCurrent').onclick = () => $('files').click();
  $('openFile').onclick = () => send('action', {id: 'pickFile'});
  function font(size) {
    $('editorSize').value = size;
    $('editorSizeValue').textContent = size + ' px';
    source.font(size);
  }
  $('editorSize').oninput = (e) => font(Number(e.target.value));
  $('editorSize').onchange = (e) =>
    send('preference', { key: 'font', value: Number(e.target.value) });
  $('reduceMotion').onchange = (e) => {
    document.body.dataset.reducedMotion = e.target.checked;
    send('preference', { key: 'motion', value: e.target.checked });
  };
  for (const id of [
    'openProject',
    'openSample',
    'openTrail',
    'buildProject',
    'liveInto',
    'liveOver',
    'liveOut',
    'liveStop',
    'liveContinue',
    'livePause',
    'checkMemory',
    'nativeSettings',
  ])
    $(id).onclick = () => {
      const act = () => {
        $('settings').close();
        if (id === 'buildProject') $('closeFiles').click();
        send('action', { id });
      };
      if (['buildProject', 'checkMemory', 'openProject', 'openSample', 'openTrail'].includes(id)) source.settled(act);
      else act();
    };
  $('layout').onclick = () => $('settings').showModal();
  $('closeSettings').onclick = () => $('settings').close();
  function choose(value) {
    source.settled(() => {
      $('settings').close();
      $('onboarding').close();
      send('layoutChoice', { value });
    });
  }
  $('layoutMode').onchange = (e) => choose(e.target.value);
  $('chooseCode').onclick = () => choose('code');
  $('chooseDungeon').onclick = () => choose('dungeon');
  $('onboarding').oncancel = (e) => {
    e.preventDefault();
    choose(document.body.dataset.layout);
  };
  for (const section of $('inspectorBody').querySelectorAll('details[data-section]')) {
    section.ontoggle = () => send('preference', { key: section.dataset.section, value: section.open });
  }
  let inspectorPreference;
  function expandInspector(open) {
    $('inspectorBody').hidden = !open;
    $('inspectorToggle').setAttribute('aria-expanded', String(open));
  }
  $('inspectorToggle').onclick = () => {
    inspectorPreference = $('inspectorBody').hidden;
    expandInspector(inspectorPreference);
    send('preference', { key: 'inspector', value: inspectorPreference });
  };
  const drawList = (id, rows, empty) => {
    const list = $(id);
    list.replaceChildren(
      ...rows.map(([label, click]) => {
        const item = document.createElement(click ? 'button' : 'div');
        item.textContent = label;
        if (click) item.onclick = click;
        return item;
      }),
    );
    if (!rows.length) list.textContent = empty;
  };
  function values(data, empty = 'No values at this position.') {
    const rows = Object.entries(data || {});
    $('variableCount').textContent = rows.length || '';
    drawList(
      'inspectorVariables',
      rows.map(([k, v]) => [k + ' = ' + v]),
      empty,
    );
  }
  function state(phase, playback) {
    const key = phase + '/' + playback;
    if (key === lastPhase) return;
    lastPhase = key;
    document.body.dataset.state = phase;
    document.body.dataset.playback = playback;
    const paused = phase === 'paused';
    $('liveContinue').hidden = !paused;
    $('livePause').hidden = paused;
    $('livePause').disabled = phase !== 'running';
    $('liveStop').disabled = !paused && phase !== 'running';
    for (const id of ['liveInto', 'liveOver', 'liveOut'])
      $(id).disabled = !paused;
    $('inspectorMode').textContent =
      playback === 'replay'
        ? 'Recorded'
        : paused || phase === 'running'
          ? 'LLDB'
          : '';
    expandInspector(inspectorPreference ?? (paused || playback === 'replay'));
    if (!paused) {
      drawList('inspectorStack', [], 'Pause execution to see the stack.');
      drawList('inspectorThreads', [], 'Pause execution to see threads.');
      if (playback !== 'replay')
        values(null, 'Pause execution to inspect values.');
    }
  }
  function inspection(data, recorded = false) {
    const stack = data?.stack || [],
      threads = data?.threads || [];
    drawList(
      'inspectorStack',
      stack.map((f) => [
        f.name + (f.line ? ':' + f.line : ''),
        f.fn && (() => inspectFrame(f.id)),
      ]),
      recorded ? 'No stack captured at this event.' : 'No stack frames.',
    );
    drawList(
      'inspectorThreads',
      threads.map((t) => [
        t.name || 'Thread ' + t.id,
        !recorded && (() => send('thread', { thread: t.id })),
      ]),
      recorded ? 'No thread list captured at this event.' : 'No threads.',
    );
  }
  function receive(m) {
    if (['source', 'sourceLocation', 'sourceClosed', 'editFailed'].includes(m.type)) source.receive(m);
    if (m.type === 'layout') {
      document.body.dataset.layout = m.value;
      $('layoutMode').value = m.value;
      if (m.choose && !$('onboarding').open) $('onboarding').showModal();
      if (!m.choose) $('onboarding').close();
      inspectorPreference = m.inspector;
      expandInspector(inspectorPreference ?? (document.body.dataset.state === 'paused' || document.body.dataset.playback === 'replay'));
      split(m.split, false);
      font(m.font);
      $('reduceMotion').checked = m.motion;
      document.body.dataset.reducedMotion = m.motion;
    }
    if (m.type === 'presentWorkspace') {
      requestAnimationFrame(() => requestAnimationFrame(() => send('workspacePainted')));
    }
    if (m.type === 'model') {
      projectRoot = m.root;
      const project = m.root?.split('/').pop();
      $('explorerRoot').textContent = project || 'Project files';
      $('projectName').textContent = m.sourceFile?.split('/').pop() || project || 'Files';
      $('emptyProject').querySelector('.empty-actions').hidden = m.loadingProject;
      $('browseCurrent').hidden = !project;
      $('emptyTitle').textContent = m.loadingProject ? 'Opening ' + (project || 'project') + '…' : project
        ? (m.sourceCount ? 'No mapped functions in ' : 'No C sources in ') + project
        : 'Open a C project';
      $('emptyProject').hidden = m.rooms.length > 0;
      showLooseFile();
      $('worldSummary').textContent =
        m.rooms.filter((r) => !r.scope).length + ' functions' +
        (m.sourceFile ? ' · ' + m.sourceFile.split('/').pop() : '');
    }
    if (m.type === 'model' || m.type === 'breaks') {
      allBreaks = m.breakpoints;
      source.breaks(allBreaks);
      $('breakpointCount').textContent = allBreaks.length || '';
      drawList(
        'inspectorBreakpoints',
        allBreaks.map((b) => [b.file.split('/').pop() + ':' + b.line]),
        'No breakpoints.',
      );
    }
    if (m.type === 'inspection') inspection(m);
    if (m.type === 'output') $('debugOutput').textContent = m.text;
    if (['capture', 'captureUpdate'].includes(m.type) && m.focused !== false) values(m.capture.values);
  }
  document.addEventListener(
    'keydown',
    (e) => {
      if (
        document.body.dataset.layout !== 'dungeon' ||
        e.defaultPrevented ||
        $('settings').open ||
        $('onboarding').open
      )
        return;
      const accel = e.metaKey || e.ctrlKey;
      if (accel && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        e.stopPropagation();
        source.close();
        return;
      }
      const id =
        accel && e.key.toLowerCase() === 'p'
          ? 'files'
          : accel && e.key.toLowerCase() === 's'
            ? 'saveSource'
            : {
                F5: e.shiftKey
                  ? 'liveStop'
                  : $('liveContinue').hidden
                    ? 'run'
                    : 'liveContinue',
                F6: 'livePause',
                F10: 'liveOver',
                F11: e.shiftKey ? 'liveOut' : 'liveInto',
              }[e.key];
      if (id) {
        e.preventDefault();
        e.stopPropagation();
        $(id).click();
      }
    },
    true,
  );
  return {
    source,
    receive,
    state,
    recorded(snapshot) {
      values(snapshot?.values);
      inspection(snapshot?.inspection, true);
    },
  };
}

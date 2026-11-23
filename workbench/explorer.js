const $ = (id) => document.getElementById(id);
const order = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const page = 'M3.5 1.5h7l4 4v11h-11z M10.5 1.5v4h4 ';
const shapes = {
  folder: 'M1.5 4h5l2 2h8v9h-15z',
  open: 'M1.5 14V4h5l2 2h6v2 M1.5 15l2.5-6h13l-2.5 6z',
  c: page + 'M10.5 8.8a2.5 2.5 0 1 0 0 4.2',
  h: page + 'M7 8.5v5m4-5v5m-4-2.5h4',
  text: page + 'M6 9h6m-6 2.5h6m-6 2.5h4',
  config: 'M6 2H5C3 2 5 8 2 9c3 1 1 7 3 7h1m6-14h1c2 0 0 6 3 7-3 1-1 7-3 7h-1',
  markdown: 'M1.5 3.5h15v11h-15z M4 12V7l2 2.5L8 7v5m4-6v6m-2-2 2 2 2-2',
  image: page + 'M5.5 14l3-4 2 2 1.5-2 2.5 4',
  file: page,
};
const kinds = { c: 'c', h: 'h', txt: 'text', log: 'text', md: 'markdown',
  json: 'config', jsonc: 'config', toml: 'config', yaml: 'config', yml: 'config',
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', svg: 'image', webp: 'image' };
function icon(kind) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 18 18');
  svg.setAttribute('aria-hidden', 'true');
  svg.dataset.kind = kind;
  const line = document.createElementNS(svg.namespaceURI, 'path');
  line.setAttribute('d', shapes[kind]);
  svg.append(line);
  return svg;
}
function note(text) {
  const p = document.createElement('p');
  p.className = 'file-note';
  p.textContent = text;
  return p;
}
export function projectExplorer(send, source) {
  const panel = $('browser'), tree = $('fileTree'), matches = $('fileMatches'), search = $('fileSearch');
  const branches = new Map(), expanded = new Set();
  let generation = 0, searchFiles, truncated, currentFolder = '', lastFile, project;
  function close(focus = true) {
    panel.hidden = true;
    $('files').setAttribute('aria-expanded', 'false');
    if (focus) $('files').focus();
  }
  function fileRow(key, withPath = false) {
    const row = document.createElement('button'), parts = key.split('/'), name = parts.pop();
    const label = document.createElement('span');
    label.textContent = name;
    const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
    const kind = Object.hasOwn(kinds, ext) ? kinds[ext] : 'file';
    row.append(icon(kind), label);
    row.dataset.file = key;
    row.title = key;
    if (withPath && parts.length) {
      const where = document.createElement('small');
      where.textContent = parts.join('/');
      row.append(where);
    }
    if (key === source.relative) row.setAttribute('aria-current', 'page');
    row.onclick = () => source.settled(() => { close(); send('openFile', {file: key}); });
    return row;
  }
  function load(folder, group) {
    branches.set(folder, group);
    group.replaceChildren(note('Loading…'));
    send('files', {folder, generation});
  }
  function directory(name, key) {
    const group = document.createElement('details'), line = document.createElement('summary');
    const children = document.createElement('div');
    children.className = 'file-children';
    group.open = expanded.has(key);
    line.append(icon(group.open ? 'open' : 'folder'), document.createTextNode(name));
    group.append(line, children);
    if (group.open) load(key, children);
    line.onclick = () => { currentFolder = group.open ? key.split('/').slice(0, -1).join('/') : key; };
    group.ontoggle = () => {
      if (!group.isConnected) return;
      line.firstChild.replaceWith(icon(group.open ? 'open' : 'folder'));
      if (group.open) {
        expanded.add(key);
        if (!branches.has(key)) load(key, children);
      } else {
        expanded.delete(key);
      }
    };
    return group;
  }
  function filter() {
    const term = search.value.trim().toLowerCase();
    tree.hidden = !!term;
    matches.hidden = !term;
    if (!term) return;
    if (!searchFiles) {
      matches.replaceChildren(note('Searching…'));
      if (searchFiles === undefined) {
        searchFiles = null;
        send('files', {search: true, generation});
      }
      return;
    }
    const found = searchFiles.filter(key => key.toLowerCase().includes(term));
    matches.replaceChildren(...found.map(key => fileRow(key, true)));
    if (!found.length) matches.append(note('No matching files.'));
    if (truncated) matches.append(note('Search covers the first 2,000 files.'));
  }
  function show() {
    generation++;
    branches.clear();
    searchFiles = undefined;
    search.value = '';
    const file = source.relative;
    if (file !== lastFile) {
      const parts = file && !file.startsWith('/') ? file.split('/') : [];
      currentFolder = parts.slice(0, -1).join('/');
      for (let n = 1; n < parts.length; n++) expanded.add(parts.slice(0, n).join('/'));
    }
    lastFile = file;
    panel.hidden = false;
    $('files').setAttribute('aria-expanded', 'true');
    filter();
    load('', tree);
    search.focus();
  }
  $('files').onclick = () => panel.hidden ? show() : close();
  $('closeFiles').onclick = () => close();
  search.oninput = filter;
  for (const id of ['newFile', 'pickFile', 'pickFolder'])
    $(id).onclick = () => {
      const pick = () => send('action', {
        id: id === 'pickFolder' ? 'openProject' : id, folder: currentFolder,
      });
      if (id === 'pickFolder') source.settled(pick);
      else pick();
    };
  return {
    close,
    receive(m) {
      if (m.type === 'model' && project !== m.root) {
        project = m.root;
        expanded.clear();
        currentFolder = '';
        lastFile = undefined;
        if (!panel.hidden) show();
      }
      if (m.type === 'explorerPicked') return close(false);
      if (m.type !== 'files' || m.generation !== generation || panel.hidden) return;
      if (m.search) {
        searchFiles = m.entries.sort(order.compare);
        truncated = m.truncated;
        return filter();
      }
      const target = branches.get(m.folder);
      if (!target) return;
      if (m.error) return target.replaceChildren(note(m.error));
      const items = m.entries.sort((a, b) => Number(b.directory) - Number(a.directory) || order.compare(a.name, b.name));
      target.replaceChildren(...items.map(({name, directory: isDir}) => {
        const key = m.folder ? m.folder + '/' + name : name;
        return isDir ? directory(name, key) : fileRow(key);
      }));
      if (!items.length) target.append(note(project ? 'Empty folder' : 'No folder open'));
    },
  };
}

import { Invocations } from './invocations.js';

const $ = id => document.getElementById(id);
const element = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
function button(label, click) {
  const b = element('button', label);
  b.onclick = click;
  return b;
}
function observed(items, visit, prefix = '') {
  for (const v of items || []) {
    const path = prefix ? prefix + (v.name.startsWith('[') ? '' : '.') + v.name : v.name;
    visit(v, path);
    for (const children of Object.values(v.pages || {})) observed(children, visit, path);
  }
}
export function referencesTo(heap, capture) {
  const hits = [];
  for (const frame of capture?.inspection?.stack || []) {
    observed(frame.items, (v, path) => {
      if (v.target && BigInt(v.target) === BigInt(heap.ptr)) hits.push(frame.name + ' · ' + path);
    });
  }
  return [...new Set(hits)];
}

export class StackView {
  constructor(map, send, position, icon) {
    Object.assign(this, {map, send, position, icon});
    this.reset([]);
    $('stackToggle').onclick = () => this.open($('stackTower').hidden);
    $('stackClose').onclick = () => this.open(false);
    $('stackThread').onchange = () => {
      this.thread = Number($('stackThread').value);
      const p = this.position();
      this.selected = null;
      if (p.replay) p.selectThread(this.thread);
      else if (p.paused) this.send('thread', {thread: this.thread});
      this.render();
    };
  }
  reset(events) {
    this.calls = new Invocations();
    this.calls.append(events);
    this.selected = this.thread = null;
    this.pages = new Map();
    this.openNodes = new Set();
    this.frameById = new Map();
  }
  open(on) {
    $('stackTower').hidden = !on;
    $('stackToggle').setAttribute('aria-expanded', String(on));
    if (on) {
      $('bubble').hidden = true;
      this.render();
    }
  }
  inspectFrame(id) {
    this.open(true);
    const call = this.frameById.get(id);
    if (call) call();
  }
  render() {
    if ($('stackTower').hidden) return;
    const p = this.position();
    const ids = new Set([...this.calls.threads.keys(), ...(p.capture?.inspection.threads || []).map(t => t.id)]);
    const thread = p.replay ? p.thread : this.thread ?? p.capture?.thread ?? p.thread ?? ids.values().next().value;
    const capture = p.capture?.thread === thread ? p.capture : null;
    $('stackThread').replaceChildren(...[...ids].map(id => new Option(this.map.threadName(id) + ' · ' + id, id)));
    $('stackThread').value = String(thread);
    let floors = this.calls.stack(thread, p.cursor);
    const dap = capture?.inspection.stack.filter(f => this.map.rooms.has(f.fn));
    if (dap?.length) {
      // An incomplete trace or a stop in a prologue can disagree with LLDB.
      // Never attach values from a sibling invocation just because names match.
      const aligned = (floors.length === dap.length || capture.inspection.moreFrames) &&
        dap.every((f, i) => f.fn === floors[i]?.fn);
      floors = aligned ? floors.map((call, i) => ({...call, data: dap[i]})) :
        dap.map((f, i) => ({fn: f.fn, data: f, depth: dap.length - i, id: capture.stopId + ':' + f.id}));
    }
    this.frameById.clear();
    const idx = Math.max(0, floors.findIndex(f => f.id === this.selected));
    const floor = floors[idx];
    if (!floors.some(f => f.id === this.selected)) this.selected = null;
    $('stackCount').textContent = floors.length + ' project frames';
    const nav = $('stackFloors');
    const body = $('stackObjects');
    nav.replaceChildren();
    body.replaceChildren();
    if (!floor) {
      body.textContent = 'No observed calls at this position.';
      return;
    }
    const select = i => {
      this.selected = floors[i].id;
      this.openNodes.clear();
      this.render();
      const f = floors[i];
      if (p.paused && capture && !f.data?.items)
        this.send('memoryFrame', {stopId: capture.stopId, frame: f.data?.id, index: i, fn: f.fn});
    };
    floors.forEach((f, i) => {
      if (f.data) this.frameById.set(f.data.id, () => select(i));
    });
    const begin = Math.floor(idx / 6) * 6;
    if (begin) nav.append(button('↑ Higher floors', () => select(begin - 1)));
    floors.slice(begin, begin + 6).forEach((f, j) => {
      const i = begin + j, room = this.map.rooms.get(f.fn);
      const args = (f.data?.items || []).filter(v => v.scope === 'parameter').map(v => v.value).join(', ');
      const b = button('L' + f.depth + '  ' + (room?.label || f.name) + '(' + args + ')', () => select(i));
      b.prepend(this.icon(i === 0 ? 'stackLit' : 'stackStone'));
      b.className = 'stack-floor';
      b.dataset.active = String(i === 0);
      b.setAttribute('aria-pressed', String(idx === i));
      b.title = i === 0 ? 'Top project frame' : 'Waiting for L' + floors[i - 1].depth;
      nav.append(b);
    });
    if (capture?.inspection.moreFrames && begin + 6 >= floors.length && p.paused)
      nav.append(button('Load more frames', () => this.send('memoryFrame', {stopId: capture.stopId, index: floors.length})));
    if (begin + 6 < floors.length) nav.append(button('↓ Lower floors', () => select(begin + 6)));
    const links = [];
    if (floors[idx + 1]) links.push(button('Parent L' + floors[idx + 1].depth, () => select(idx + 1)));
    if (idx) links.push(button('Child L' + floors[idx - 1].depth, () => select(idx - 1)));
    const line = element('div', undefined, 'floor-links');
    line.append(element('strong', idx ? 'Waiting for child' : p.paused ? 'Paused' : 'Top frame'), ...links);
    body.append(line);
    const items = floor.data?.items;
    if (!items) {
      body.append(element('p', 'Values unavailable at this position.'));
      return;
    }
    const addresses = new Map();
    for (const other of floors) {
      if (other.id === floor.id) continue;
      observed(other.data?.items, (v, path) => {
        if (v.address) addresses.set(BigInt(v.address), 'L' + other.depth + ' · ' + path);
      });
    }
    observed(items, (v, path) => {
      if (v.address) addresses.set(BigInt(v.address), path);
    });
    const draw = (v, parent, path, inheritedSource) => {
      const node = element('details', undefined, 'stack-object ' + v.kind);
      const key = capture.stopId + '/' + floor.id + '/' + path;
      node.open = this.openNodes.has(key);
      node.ontoggle = () => {
        if (!node.isConnected) return;
        if (node.open === this.openNodes.has(key)) return;
        if (node.open) this.openNodes.add(key);
        else this.openNodes.delete(key);
        this.render();
      };
      const summary = element('summary');
      const sprites = {array: 'chest', struct: 'cabinet', pointer: 'crystal', scalar: 'book'};
      summary.append(this.icon(['static','shared'].includes(v.scope) ? 'urn' : sprites[v.kind]),
        element('b', v.name), element('code', v.kind === 'array' ? v.type : v.value || 'Unavailable'));
      node.append(summary);
      if (v.kind === 'array' && Number.isInteger(v.count)) {
        const shared = ['static','shared'].includes(v.scope);
        summary.append(element('small', (shared ? 'Static array' : 'Stack buffer · L' + floor.depth) +
          ' · ' + v.count + ' contiguous cells', 'buffer-label'));
      }
      parent.append(node);
      if (!node.open) return;
      const src = inheritedSource || (v.line ? v.file.split('/').at(-1) + ':' + v.line : 'unavailable');
      const lifetime = ['static','shared'].includes(v.scope) ? 'program' : 'frame L' + floor.depth;
      const info = element('small', [v.type || 'Type unavailable', v.address || 'Address unavailable',
        (inheritedSource ? 'Root declaration ' : 'Declaration ') + src, lifetime].join(' · '));
      node.append(info);
      if (v.target) {
        const n = BigInt(v.target);
        const h = [...this.map.heap.values()].find(h => n >= BigInt(h.ptr) && n < BigInt(h.ptr) + BigInt(h.bytes));
        const target = addresses.get(n);
        node.append(element('div', '→ ' + (target || (h ? 'Heap ' + h.number + ' + ' + (n - BigInt(h.ptr)) : v.target)), 'pointer-target'));
      }
      if (v.key) {
        const start = this.pages.get(key) || 0;
        const children = v.pages?.[start];
        const page = offset => {
          this.pages.set(key, offset);
          if (!v.pages?.[offset] && p.paused) this.send('memoryPage', {stopId: capture.stopId, key: v.key, start: offset});
          this.render();
        };
        if (v.count > 8) {
          const controls = element('div', undefined, 'floor-links');
          if (start) controls.append(button('‹', () => page(start - 8)));
          controls.append(element('span', '[' + start + '–' + Math.min(start + 7, v.count - 1) + '] / ' + v.count));
          if (start + 8 < v.count) controls.append(button('›', () => page(start + 8)));
          node.append(controls);
        }
        if (!children?.length) {
          if (p.paused && !children) node.append(button('Read fields', () => page(start)));
          else node.append(element('small', 'Children unavailable at this position.'));
        } else {
          const cells = element('div', undefined, v.kind === 'array' ? 'indexed-cells' : 'struct-fields');
          for (const child of children) draw(child, cells, path + '/' + child.name, src);
          node.append(cells);
          if (v.partial) node.append(element('small', 'First eight fields shown.'));
        }
      }
    };
    const shared = items.filter(v => ['static', 'shared'].includes(v.scope));
    for (const v of items) if (!shared.includes(v)) draw(v, body, v.name);
    if (shared.length) {
      const group = element('div', undefined, 'shared-objects');
      group.append(element('small', 'Shared · program lifetime'));
      for (const v of shared) draw(v, group, v.name);
      body.append(group);
    }
    if (!items.length) body.append(element('p', 'No variables exposed.'));
    const returned = idx === 0 && capture?.returned;
    if (returned) {
      const name = this.map.rooms.get(returned.fn)?.label;
      const exited = returned.exitCursor && this.calls.stack(thread, returned.exitCursor - 1)[0];
      const level = exited?.fn === returned.fn ? 'L' + exited.depth + ' ' : '';
      body.append(element('small', (name ? level + name + '() returned ' : 'LLDB return value · ') +
        returned.value + (returned.type ? ' · ' + returned.type : ''), 'return-value'));
    } else body.append(element('small', 'Return value unavailable', 'return-value'));
  }
}

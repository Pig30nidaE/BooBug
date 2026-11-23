import { nightBackdrop } from './night-backdrop.js';
import { roomDesign, hasFloor, inlay } from './room-design.js';
import { clusteredAt, planDistricts, corridor } from './map-plan.js';
import { AtlasView } from './map-atlas.js';
import { drawCallRoute } from './call-route.js';
import { TraceEffects } from './trace-effects.js';
import { arrange } from './room-layout.js';
import { plot, plotsPerPage, wander } from './graveyard.js';
const tileKey = (u, v) => u + ',' + v;
const worldPoint = ({ u, v }) => ({ x: (u - v) * 16, y: (u + v) * 8 });
const neighbors = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const same = (a, b) => a.u === b.u && a.v === b.v;

// Props use the back walls, thread lanes cross the center, heap ghosts
// occupy the front edges. Coordinates are local to each 7 × 7 room.
const propTiles = [
  [2, 1],
  [3, 1],
  [4, 1],
  [1, 4],
  [5, 1],
  [1, 5],
  [5, 3],
  [1, 3],
  [3, 5],
  [4, 5],
  [5, 4],
];
const threadLanes = [
  [
    [2, 2],
    [4, 4],
  ],
  [
    [2, 4],
    [2, 3],
  ],
  [
    [3, 3],
    [3, 2],
  ],
  [
    [4, 2],
    [4, 3],
  ],
];
const threadInks = ['#caa7f0', '#97ddc3', '#f3b6a9', '#afcff3'];
const markerInk = {
  live: '#75beff',
  paused: '#e2bd72',
  replay: '#c6a5ed',
  last: '#c6a5ed',
};
function route(start, end, allowed) {
  start = { u: Math.round(start.u), v: Math.round(start.v) };
  const queue = [start],
    back = new Map([[tileKey(start.u, start.v), null]]);
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    if (same(p, end)) {
      const result = [];
      for (let n = p; n; n = back.get(tileKey(n.u, n.v))) result.push(n);
      return result.reverse().slice(1);
    }
    for (const [du, dv] of neighbors) {
      const u = p.u + du,
        v = p.v + dv,
        k = tileKey(u, v);
      if (!back.has(k) && allowed(u, v, p)) {
        const n = { u, v };
        queue.push(n);
        back.set(k, p);
      }
    }
  }
  return [];
}
function plotCorners({ u, v, size = 1, rows = 1 }) {
  const right = u + size - 1, bottom = v + rows - 1;
  return [{ u, v }, { u: right, v }, { u, v: bottom }, { u: right, v: bottom }];
}

function extend(extent, tile) {
  const { x, y } = worldPoint(tile);
  extent.left = Math.min(extent.left, x);
  extent.right = Math.max(extent.right, x);
  extent.top = Math.min(extent.top, y);
  extent.bottom = Math.max(extent.bottom, y);
}

function depthRows(tiles) {
  const rows = new Map();
  for (const tile of tiles) {
    const depth = tile.u + tile.v;
    if (!rows.has(depth)) rows.set(depth, []);
    rows.get(depth).push(tile);
  }
  return rows;
}

function* visibleDepths(rows, first, last) {
  for (let i = first; i <= last; i++) if (rows.has(i)) yield* rows.get(i);
}

function layout(definitions, plan) {
  const rooms = new Map(),
    tiles = new Map(),
    gates = new Set();
  const cols = Math.max(2, Math.ceil(Math.sqrt(definitions.length)));
  let maxU = 0,
    maxV = 0;
  for (const [i, def] of definitions.entries()) {
    const { u, v } = plan?.positions.get(def.name) || {
      u: (i % cols) * 9,
      v: Math.floor(i / cols) * 9,
    };
    const design = roomDesign(def);
    const r = {
      ...def,
      u,
      v,
      design,
      edges: [],
      center: { u: u + 3, v: v + 3 },
    };
    r.propTiles = propTiles
      .filter(([u, v]) => hasFloor(design.shape, u, v))
      .map(([u, v]) => (design.mirrored ? [v, u] : [u, v]));
    rooms.set(def.name, r);
    for (let a = 0; a < 7; a++)
      for (let b = 0; b < 7; b++) {
        if (!hasFloor(design.shape, a, b)) continue;
        const solid =
          (a === 1 && b === 2) || (a === 2 && b === 5) || (a === 5 && b === 2);
        const tile = {
          u: u + (design.mirrored ? b : a),
          v: v + (design.mirrored ? a : b),
          col: a,
          row: b,
          room: r,
          solid,
        };
        tiles.set(tileKey(tile.u, tile.v), tile);
      }
    maxU = Math.max(maxU, u + 6);
    maxV = Math.max(maxV, v + 6);
  }
  for (const t of tiles.values()) {
    t.sides = neighbors.filter(
      ([du, dv]) => !tiles.has(tileKey(t.u + du, t.v + dv)),
    );
    for (const [du, dv] of t.sides) {
      const mid = { u: t.u + du / 2, v: t.v + dv / 2 };
      t.room.edges.push({
        a: worldPoint({ u: mid.u + dv / 2, v: mid.v - du / 2 }),
        b: worldPoint({ u: mid.u - dv / 2, v: mid.v + du / 2 }),
        depth: t.u + t.v + (du + dv < 0 ? -0.50 : 0.82),
      });
    }
  }
  if (definitions.length) gates.add(tileKey(0, 3));
  const gate = (r, t) => {
    const dx = t.u - r.u,
      dy = t.v - r.v;
    const [du, dv] =
      Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
    const p = { u: r.u + 3 + du * 3, v: r.v + 3 + dv * 3 };
    gates.add(tileKey(p.u, p.v));
    return { u: p.u + du, v: p.v + dv };
  };
  const connect = (r, t) => {
    if (!r || !t || t === r) return;
    const a = gate(r, t),
      b = gate(t, r);
    const path = route(
      a,
      b,
      (u, v) =>
        u >= -2 &&
        v >= -2 &&
        u <= maxU + 2 &&
        v <= maxV + 2 &&
        !tiles.get(tileKey(u, v))?.room,
    );
    for (const p of [a, ...path]) tiles.set(tileKey(p.u, p.v), p);
  };
  const ordered = [...rooms.values()];
  if (plan) {
    const pave = (a, b) => {
      const turns = corridor(a, b);
      for (const end of [turns[0], turns.at(-1)])
        gates.add(tileKey(end.u, end.v));
      let { u, v } = turns[0];
      for (const p of turns.slice(1)) {
        const du = Math.sign(p.u - u),
          dv = Math.sign(p.v - v);
        while (u !== p.u || v !== p.v) {
          u += du;
          v += dv;
          const key = tileKey(u, v);
          if (!tiles.has(key)) tiles.set(key, { u, v });
        }
      }
    };
    // Join every district internally, then attach it to the nearest connected room.
    const joined = [];
    const nearest = (r, candidates) =>
      candidates.reduce((a, b) =>
        Math.abs(b.u - r.u) + Math.abs(b.v - r.v) <
        Math.abs(a.u - r.u) + Math.abs(a.v - r.v)
          ? b
          : a,
      );
    for (const g of plan.groups) {
      const local = g.rooms
        .map((r) => rooms.get(r.name))
        .sort((a, b) => a.v - b.v || a.u - b.u);
      if (joined.length) pave(local[0], nearest(local[0], joined));
      for (let i = 1; i < local.length; i++)
        pave(local[i], nearest(local[i], local.slice(0, i)));
      joined.push(...local);
    }
    for (const r of ordered)
      for (const id of new Set(r.calls))
        if (rooms.has(id) && id !== r.name) pave(r, rooms.get(id));
    return { rooms, tiles, gates };
  }
  for (let i = 1; i < ordered.length; i++)
    connect(ordered[i], ordered[i % cols ? i - 1 : i - cols]);
  for (const r of rooms.values())
    for (const name of new Set(r.calls)) connect(r, rooms.get(name));
  return { rooms, tiles, gates, connect };
}

export class Dungeon {
  constructor(canvas, actions) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.actions = actions;
    this.image = new Image();
    this.buttons = new Map();
    this.labels = new Map();
    this.nameTags = new Map();
    this.rooms = new Map();
    this.tiles = new Map();
    this.gates = new Set();
    this.atlasView = new AtlasView(this);
    this.camera = { x: 0, y: 0, zoom: 1 };
    this.following = true;
    this.hits = [];
    this.breakpoints = new Set();
    this.fileBreakpoints = new Map();
    this.reset();
    this.bind();
    new ResizeObserver(() => {
      this.resize();
      if (!this.userCamera) this.fit();
    }).observe(canvas);
    let last = 0;
    const frame = (now) => {
      const dt = Math.min((now - last) / 1000, 0.08);
      if (dt >= 0.025) {
        this.render(now, dt);
        last = now;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  reset() {
    this.slots = new Map();
    this.names = new Map();
    this.workerCount = 0;
    this.allocCount = 0;
    this.freeSlots = [];
    this.plotSlots = new Map();
    this.nextSlot = 0;
    this.heapPage = 0;
    this.released = [];
    this.recentFree = new Map();
    this.effects = new Map();
    this.traceEffects = new TraceEffects();
    this.tracked = null;
    this.location = null;
    this.actors = new Map();
    this.heap = new Map();
    this.faults = [];
    this.focusThread = null;
    this.pc = null;
    this.paused = false;
    this.pointer = null;
    this.pulse = null;
    this.recording = false;
    this.freezeMotion = false;
  }
  model(rooms, order, plan) {
    const topology = JSON.stringify(
      rooms.map((r) => [r.name, r.file, r.label, r.calls, roomDesign(r).key]),
    );
    if (!order && !plan && this.topology === topology) {
      // Source ranges and declarations can change without moving any floor tile.
      for (const def of rooms) Object.assign(this.rooms.get(def.name), def);
      return;
    }
    this.topology = topology;
    const lookup = new Map(rooms.map((r) => [r.name, r]));
    this.plan = this.actions.view && rooms.length >= clusteredAt
      ? plan || planDistricts(rooms, (this.canvas.clientWidth || 800)/(this.canvas.clientHeight || 500), this.rooms)
      : null;
    rooms = this.plan ? rooms : (
      order || arrange(rooms, new Map(), [...this.rooms.keys()]).order
    ).map((id) => lookup.get(id));
    for (const label of this.labels.values()) label.remove();
    this.labels.clear();
    const files = [...new Set(rooms.map(room => room.file).filter(Boolean))];
    this.fileLabels = new Map(files.map(file => {
      const parts = file.split('/');
      let length = 1, short = parts.at(-1);
      while (length < parts.length && files.some(other => other !== file && other.endsWith('/' + short)))
        short = parts.slice(-++length).join('/');
      return [file, short];
    }));
    for (const room of rooms) {
      const b = document.createElement('button');
      b.className = 'room-pin';
      b.hidden = true;
      b.textContent = (room.label || room.name) + (room.scope ? '' : '()');
      b.setAttribute('aria-label', b.textContent);
      const design = roomDesign(room);
      b.dataset.roomKind = design.key;
      b.style.setProperty('--room-ink', design.ink);
      b.title =
        b.textContent +
        ' · ' +
        design.title +
        (room.file ? ' · ' + room.file.split('/').at(-1) : '');
      if (files.length > 1 && room.file) {
        const flag = document.createElement('small');
        flag.className = 'file-sigil';
        flag.textContent = this.fileLabels.get(room.file);
        const inks = ['#f8b578','#bca7dd','#89cabd','#f1c86e','#a9bedc','#df9ea8'];
        flag.style.color = inks[files.indexOf(room.file) % inks.length];
        b.append(flag);
      }
      b.onclick = () => this.actions.pick({ type: 'room', fn: room.name });
      b.ondblclick = () => this.actions.definition(room.name);
      b.oncontextmenu = (e) => {
        e.preventDefault();
        const box = this.canvas.getBoundingClientRect();
        this.actions.menu(room.name, {
          x: e.clientX - box.left,
          y: e.clientY - box.top,
        });
      };
      this.canvas.parentNode.insertBefore(b, this.canvas.nextSibling);
      this.labels.set(room.name, b);
    }
    Object.assign(this, layout(rooms, this.plan));
    this.atlasView.reset();
    this.sorted = [...this.tiles.values()].sort(
      (a, b) => a.u + a.v - b.u - b.v,
    );
    if (!this.rooms.has(this.selected)) this.selected = rooms[0]?.name;
    this.surround = new Map();
    for (const tile of this.sorted)
      for (let du = -2; du <= 2; du++)
        for (let dv = -2; dv <= 2; dv++) {
          const u = tile.u + du,
            v = tile.v + dv,
            key = tileKey(u, v);
          if (!this.tiles.has(key)) this.surround.set(key, { u, v });
        }
    // Reserve the outer border for scenery. The central passages carry execution.
    for (const p of this.surround.values()) {
      const seed = (Math.imul(p.u + 90, 73856093) ^ Math.imul(p.v + 60, 19349663)) >>> 0;
      p.soil = seed % 6 < 3 ? 0 : 1 + seed % 2;
      const touchesPath = neighbors.some(([u, v]) => this.tiles.has(tileKey(p.u + u, p.v + v)));
      if (touchesPath) continue;
      if (seed % 17 === 0) p.scenery = ['crookedYew', 51];
      else if (seed % 19 === 0) p.scenery = ['pumpkins', 32];
      else if (seed % 23 === 0) p.scenery = ['ironFence', 32];
    }
    this.groundRows = depthRows(this.surround.values());
    this.floorRows = depthRows(this.sorted);
    this.extent = {
      left: Infinity,
      right: -Infinity,
      top: Infinity,
      bottom: -Infinity,
    };
    for (const tile of this.sorted) extend(this.extent, tile);
    this.userCamera = false;
    this.fit();
  }
  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.round(r.width);
    this.canvas.height = Math.round(r.height);
  }
  fit(animate = false) {
    this.viewGoal = null;
    this.inspectingYard = false;
    this.district = null;
    this.roomTarget = null;
    this.followZoom = null;
    if (!this.tiles.size) return;
    const extent = { ...this.extent };
    for (const h of this.heap.values())
      if (h.page === this.heapPage) {
        for (const corner of plotCorners(h)) extend(extent, corner);
      }
    const minX = extent.left - 24,
      maxX = extent.right + 24;
    const minY = extent.top - 37,
      maxY = extent.bottom + 26;
    const fitted = {
      x: (maxX + minX) / 2,
      y: (maxY + minY) / 2,
      zoom: Math.max(
        this.plan ? 0.015 : 0.23,
        Math.min(
          this.plan ? 0.39 : 3.4,
          (this.canvas.width - 42) / (maxX - minX),
          (this.canvas.height - 88) / (maxY - minY),
        ),
      ),
    };
    if (animate) this.viewGoal = fitted;
    else this.camera = fitted;
  }
  get level() {
    if (!this.plan || this.inspectingYard || this.camera.zoom >= 1)
      return 'detail';
    return this.camera.zoom < 0.42 ? 'overview' : 'district';
  }
  focusDistrict(i) {
    const g = this.plan?.groups[i];
    if (!g) return;
    this.district = i;
    this.fly(
      g.center,
      Math.max(
        0.47,
        Math.min(0.85, this.canvas.width / 970, this.canvas.height / 510),
      ),
    );
  }
  focusRoom(id) {
    const r = this.rooms.get(id);
    if (!r) return;
    this.district = this.plan?.membership.get(id);
    this.fly(r.center, Math.max(1.45, this.camera.zoom));
  }
  fly(center, zoom) {
    this.userCamera = true;
    this.following = false;
    this.inspectingYard = false;
    this.roomTarget = null;
    this.followZoom = null;
    this.viewGoal = { ...worldPoint(center), zoom };
  }
  screen(p) {
    const z = this.camera.zoom;
    return {
      x: (p.x - this.camera.x) * z + this.canvas.width / 2,
      y: (p.y - this.camera.y) * z + this.canvas.height / 2,
    };
  }
  zoom(factor, anchor) {
    this.followZoom = null;
    const start = this.viewGoal || this.camera;
    this.viewGoal = {
      ...start,
      zoom: Math.max(
        this.plan?.groups.length ? 0.015 : 0.23,
        Math.min(5, start.zoom * factor),
      ),
    };
    this.following = false;
    this.userCamera = true;
    this.roomTarget = null;
    if (anchor) {
      const k = 1 / this.camera.zoom - 1 / this.viewGoal.zoom;
      this.viewGoal.x = this.camera.x + (anchor.x - this.canvas.width / 2) * k;
      this.viewGoal.y = this.camera.y + (anchor.y - this.canvas.height / 2) * k;
      this.camera = this.viewGoal;
      this.viewGoal = null;
      this.district = null;
    }
  }
  follow() {
    this.viewGoal = null;
    this.inspectingYard = false;
    const r = this.rooms.get(this.location?.fn);
    if (r)
      this.viewGoal = {
        ...worldPoint(r.center),
        zoom: Math.max(1.45, this.camera.zoom),
      };
    this.roomTarget = null;
    this.following = true;
    this.userCamera = true;
    this.followZoom = Math.max(this.camera.zoom, 1.8);
  }
  bind() {
    const c = this.canvas, scene = c.parentNode;
    const overMap = e => e.target === c || !!e.target.closest('.room-pin,.object-hit,.name-tag,.district-pin');
    let down,
      moved = false;
    const local = (e) => {
      const b = c.getBoundingClientRect();
      return { x: e.clientX - b.left, y: e.clientY - b.top };
    };
    const hit = (e) => {
      const { x, y } = local(e);
      return [...this.hits]
        .reverse()
        .find((h) => x >= h.x && y >= h.y && x < h.x + h.w && y < h.y + h.h);
    };
    let pointerId, suppressClick = false;
    scene.onpointerdown = (e) => {
      if (!overMap(e) || pointerId != null || ![0,1].includes(e.button)) return;
      pointerId = e.pointerId;
      down = local(e);
      moved = suppressClick = false;
    };
    scene.onpointermove = (e) => {
      if (!down || e.pointerId !== pointerId) return;
      const p = local(e),
        dx = p.x - down.x,
        dy = p.y - down.y;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved) {
        scene.setPointerCapture(pointerId);
        this.actions.manualCamera?.();
        this.district = null;
        scene.classList.add('map-dragging');
      }
      moved = true;
      this.viewGoal = null;
      this.roomTarget = null;
      this.following = false;
      this.userCamera = true;
      this.camera.x -= dx / this.camera.zoom;
      this.camera.y -= dy / this.camera.zoom;
      down = p;
    };
    const finish = e => {
      if (pointerId !== e.pointerId) return;
      suppressClick = moved;
      pointerId = null;
      down = null;
      scene.classList.remove('map-dragging');
    };
    scene.addEventListener('pointerup', finish);
    scene.addEventListener('pointercancel', finish);
    scene.addEventListener('pointerleave', e => { if (!moved) finish(e); });
    scene.addEventListener('click', e => {
      if (suppressClick && e.detail) {
        suppressClick = false;
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    }, true);
    c.onclick = (e) => {
      if (e.button !== 0) return;
      const h = hit(e);
      if (h) this.actions.pick(h);
    };
    c.ondblclick = (e) => {
      const h = hit(e);
      if (h?.fn) this.actions.definition(h.fn);
    };
    c.oncontextmenu = (e) => {
      e.preventDefault();
      const h = hit(e);
      if (h?.fn) this.actions.menu(h.fn, local(e));
    };
    scene.addEventListener('wheel', (e) => {
      if (!overMap(e)) return;
      e.preventDefault();
      this.actions.manualCamera?.();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? c.clientHeight : 1;
      if (e.shiftKey || (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY))) {
        this.viewGoal = this.roomTarget = this.district = null;
        this.userCamera = true; this.following = false;
        this.camera.x += (e.deltaX || e.deltaY) * unit / this.camera.zoom;
        if (!e.shiftKey) this.camera.y += e.deltaY * unit / this.camera.zoom;
      } else this.zoom(Math.exp(Math.max(-.55, Math.min(.55, -e.deltaY * unit * (e.ctrlKey ? .015 : .003)))), local(e));
    }, {passive:false});
    c.tabIndex = 0;
    c.title = 'Drag to pan · Scroll or pinch to zoom · Arrow keys to pan · Home to fit';
    c.onkeydown = e => {
      const delta = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]}[e.key];
      if (!delta && !['Home','+','=','-'].includes(e.key)) return;
      e.preventDefault();
      this.actions.manualCamera?.();
      if (e.key === 'Home') return this.fit(true);
      if (!delta) return this.zoom(e.key === '-' ? .8 : 1.25);
      this.viewGoal = this.roomTarget = this.district = null;
      this.userCamera = true;
      this.camera.x += delta[0] * 60 / this.camera.zoom;
      this.camera.y += delta[1] * 60 / this.camera.zoom;
    };
  }
  threadName(id) {
    return this.names.get(id) || 'Thread ' + id;
  }
  target(r, id, line, turn = 0) {
    if (!this.slots.has(id)) this.slots.set(id, this.slots.size);
    const lane = threadLanes[this.slots.get(id) % threadLanes.length];
    const branch = r.branches.findLast(b => line >= b.line && line <= b.end);
    const step = branch
      ? r.branches.indexOf(branch) + Number(!!branch.alternative && line >= branch.alternative)
      : line || 0;
    const [u, v] = lane[(step + turn) % lane.length];
    return {u: r.u + u, v: r.v + v};
  }
  walk(actor, dest) {
    const last = actor.path.at(-1) || actor;
    if (same(last, dest)) return;
    const allowed = (u, v, prev) => {
      const a = this.tiles.get(tileKey(prev.u, prev.v)),
        b = this.tiles.get(tileKey(u, v));
      if (!b || b.solid) return false;
      if (b.sides?.length && !this.gates.has(tileKey(u, v))) return false;
      return (
        a?.room === b.room ||
        this.gates.has(tileKey(u, v)) ||
        this.gates.has(tileKey(prev.u, prev.v))
      );
    };
    actor.path.push(...route(last, dest, allowed));
  }
  roomAt(p) {
    return this.tiles.get(tileKey(Math.round(p.u), Math.round(p.v)))?.room;
  }
  headTo(a, dest, direct = false) {
    a.destination = dest;
    const end = a.path.at(-1);
    if (end && !direct) {
      // Finish the doorway crossing already on screen. Only the next destination
      // changes when events arrive faster than the character can walk.
      const endRoom = this.roomAt(end);
      if (endRoom !== this.roomAt(a) || endRoom === this.roomAt(dest)) return;
    }
    if (end) a.path.splice(1); // Finish the current tile edge before turning.
    this.walk(a, dest);
  }
  resumeFrom(previous) {
    for (const [id, a] of this.actors) {
      const before = previous.get(id);
      if (!before || before.dead || a.dead) continue;
      const dest = a.destination || { u: a.u, v: a.v };
      a.u = before.u;
      a.v = before.v;
      a.dir = before.dir;
      a.born = before.born;
      a.path = before.path.slice(0, 1);
      this.headTo(a, dest, true);
    }
  }
  actor(id, r, time) {
    let a = this.actors.get(id);
    if (!a) {
      a = {
        id,
        fn: r.name,
        ...this.target(r, id, r.entry),
        born: time,
        path: [],
        stack: [],
        dir: 'south',
      };
      this.actors.set(id, a);
    }
    return a;
  }
  declaration(room, variable, thread, now, prefix = 'Declare') {
    const offset = room.propTiles[room.variables.indexOf(variable)];
    const tile = offset ? { u: room.u + offset[0], v: room.v + offset[1] } : room.center;
    this.traceEffects.show('declare', room, now, {
      thread, tile, sprite: variable.sprite,
      text: prefix + ' ' + variable.name,
    });
    this.effects.set('line:' + room.name + ':' + variable.line, now);
  }
  declarationLine(room, line, thread, now) {
    for (const v of room.variables)
      if (v.line === line && v.kind !== 'parameter') this.declaration(room, v, thread, now);
  }
  observe(e, { seek = false } = {}) {
    const r = this.rooms.get(e.fn);
    if (!r) return;
    const now = performance.now();
    if (e.kind === 'leak' || e.kind === 'uaf') {
      const addr = BigInt(e.ptr);
      const owner =
        e.kind === 'leak'
          ? this.heap.get(e.ptr)
          : [...this.recentFree.values()]
              .reverse()
              .find(
                (h) =>
                  addr >= BigInt(h.ptr) &&
                  addr < BigInt(h.ptr) + BigInt(h.bytes),
              );
      if (owner && e.kind === 'leak') owner.corrupt = 'leak';
      this.faults.push({
        ...e,
        ...(owner
          ? { u: owner.u, v: owner.v, page: owner.page, number: owner.number }
          : r.center),
        born: now,
      });
      return;
    }
    const a = this.actor(e.thread, r, seek ? -10000 : now);
    if (!this.names.has(e.thread)) {
      if (e.kind === 'thread-start')
        this.names.set(e.thread, 'Worker ' + ++this.workerCount);
      else if (e.kind === 'enter' && (r.label || r.name) === 'main')
        this.names.set(e.thread, 'Main thread');
    }
    if (!this.focusThread) this.focusThread = e.thread;
    if (e.kind === 'enter') {
      a.stack.push(r.name);
      if (!seek) {
        for (const v of r.variables) {
          if (v.atEntry) this.declaration(r, v, e.thread, now);
          else if (v.kind === 'parameter') this.declaration(r, v, e.thread, now, 'Parameter');
          else if (v.array?.onEntry) this.declaration(r, v, e.thread, now, 'Stack');
        }
      }
    }
    let next = r;
    if (e.kind === 'exit') {
      a.stack.pop();
      next = this.rooms.get(a.stack.at(-1)) || r;
      if (!a.stack.length && (r.label || r.name) === 'main') a.exiting = true;
    }
    if (e.kind === 'thread-exit') a.exiting = true;
    if (e.kind === 'wait') a.wait = true;
    if (e.kind === 'wake') a.wait = false;
    if (
      [
        'enter',
        'exit',
        'execute',
        'thread-start',
        'wait',
        'debug-stop',
      ].includes(e.kind)
    ) {
      const loop =
        e.kind === 'execute' &&
        next.branches.findLast(
          (b) =>
            ['for', 'do', 'while'].includes(b.kind) &&
            e.line >= b.line &&
            e.line <= b.end,
        );
      if (loop) a.loopEdge = (a.loopEdge || 0) + 1;
      const line = next.name === e.returnTo?.fn ? e.returnTo.line : e.line;
      const dest = this.target(next, e.thread, line, loop ? a.loopEdge : 0);
      // A coverage hook can precede the entry hook at the same function prologue.
      if (e.kind === 'execute' && a.stack.length && a.stack.at(-1) !== r.name)
        return;
      // At fast replay, collapse local steps and trips invisible at this scale.
      // Stack updates, event ordering and the observed source location still use every event.
      const fastReplay = this.recording && this.playbackSpeed >= 2;
      if (
        seek ||
        (fastReplay && (this.level === 'overview' || this.roomAt(a) === next))
      ) {
        a.destination = dest;
        Object.assign(a, dest);
        a.path = [];
      } else {
        this.headTo(a, dest);
      }
      if (!seek && (e.kind === 'execute' || e.kind === 'debug-stop'))
        this.declarationLine(r, e.line, e.thread, now);
      a.fn = next.name;
      a.line = line;
      this.pulse = { ...dest, time: now };
    }
    if (e.kind === 'alloc') {
      const slot = this.freeSlots.pop() ?? this.nextSlot++;
      const h = {
        ...e,
        ...plot(slot, e.bytes),
        number: ++this.allocCount,
        born: seek ? -10000 : now,
      };
      this.heap.set(e.ptr, h);
      this.plotSlots.set(slot, h);
      this.recentFree.delete(e.ptr);
      if (!seek) {
        const owners = r.variables.filter(v => v.allocationLine === e.line);
        if (owners.length === 1) this.declaration(r, owners[0], e.thread, now);
        this.traceEffects.show('alloc', r, now, {
          thread: e.thread, heap: h, text: 'Alloc +' + h.bytes + ' B',
        });
        a.touch = now;
      }
    }
    if (e.kind === 'free') {
      const h = this.heap.get(e.ptr);
      if (h) {
        this.heap.delete(e.ptr);
        this.plotSlots.delete(h.slot);
        this.freeSlots.push(h.slot);
        this.recentFree.set(e.ptr, h);
        if (!seek) {
          this.released.push({ ...h, dead: now });
          this.traceEffects.show('free', r, now, {
            thread: e.thread, heap: h, text: 'Free −' + h.bytes + ' B',
          });
        }
        if (this.pointer?.heap === h) this.pointer = null;
      }
      if (!seek) a.touch = now;
    }
    if (
      seek &&
      (e.kind === 'thread-exit' ||
        (e.kind === 'exit' && (r.label || r.name) === 'main'))
    )
      this.actors.delete(e.thread);
  }
  inspectHeap(page = this.heapPage) {
    this.inspectingYard = true;
    this.viewGoal = null;
    this.roomTarget = null;
    this.heapPage = page;
    const marks = [...this.heap.values(), ...this.faults].filter(
      (h) => h.page === page,
    );
    const pts = marks.flatMap(plotCorners).map(worldPoint);
    const xs = pts.map((p) => p.x),
      ys = pts.map((p) => p.y);
    const minX = pts.length ? Math.min(...xs) : -200,
      maxX = pts.length ? Math.max(...xs) : -70;
    const minY = pts.length ? Math.min(...ys) : -40,
      maxY = pts.length ? Math.max(...ys) : 55;
    this.camera = {
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2 - 6,
      zoom: Math.max(
        0.5,
        Math.min(
          2.7,
          (this.canvas.width - 60) / (maxX - minX + 100),
          (this.canvas.height - 64) / (maxY - minY + 70),
        ),
      ),
    };
    this.following = false;
    this.userCamera = true;
  }
  checkpoint() {
    const actors = new Map(
      [...this.actors]
        .filter(([, a]) => !a.dead && !a.exiting)
        .map(([id, a]) => [
          id,
          { ...a, ...a.destination, path: [], born: -10000, touch: 0 },
        ]),
    );
    return structuredClone({
      actors,
      slots: this.slots,
      names: this.names,
      heap: this.heap,
      plotSlots: this.plotSlots,
      faults: this.faults,
      workerCount: this.workerCount,
      allocCount: this.allocCount,
      nextSlot: this.nextSlot,
      freeSlots: this.freeSlots,
      recentFree: this.recentFree,
      focusThread: this.focusThread,
    });
  }
  restore(snapshot) {
    const page = this.heapPage,
      tracked = this.tracked;
    this.reset();
    if (snapshot) Object.assign(this, structuredClone(snapshot));
    this.heapPage = page;
    this.tracked = tracked;
    this.recording = true;
    this.freezeMotion = true;
  }
  settle() {
    this.freezeMotion = true;
    this.effects.clear();
    this.traceEffects.active.clear();
    for (const a of this.actors.values()) {
      if (a.destination) Object.assign(a, a.destination);
      a.path.length = 0;
      a.settling = false;
    }
  }
  stopped(thread, frame, { seek = false } = {}) {
    this.paused = true;
    this.focusThread = thread;
    for (const actor of this.actors.values()) actor.settling = false;
    this.pc = null;
    if (this.following) {
      this.userCamera = true;
      this.followZoom = Math.max(this.camera.zoom, 2.15);
    }
    if (!frame?.local) return;
    const r = this.rooms.get(frame.name);
    if (!r) return;
    const now = performance.now(),
      a = this.actor(thread, r, now);
    if (!seek) this.declarationLine(r, frame.line, thread, now);
    const dest = this.target(r, thread, frame.line);
    this.headTo(a, dest, true);
    Object.assign(a, { fn: r.name, line: frame.line, settling: true });
    delete a.dead;
    delete a.exiting;
    this.pc = { ...dest, fn: r.name, line: frame.line };
    if (seek) this.settle();
    this.pulse = { ...dest, time: now };
    this.selected = r.name;
  }
  hit(type, fn, p, w, h, data = {}) {
    const s = this.screen(p),
      z = this.camera.zoom;
    this.hits.push({
      type,
      fn,
      ...data,
      x: s.x - (w * z) / 2,
      y: s.y - h * z,
      w: w * z,
      h: h * z,
    });
  }
  sprite(name, x, y, w = 32, h = w, image = this.image) {
    const b = this.atlas?.frames[name]?.frame;
    if (b)
      this.ctx.drawImage(
        image,
        b.x,
        b.y,
        b.w,
        b.h,
        Math.round(x - w / 2),
        Math.round(y - h),
        w,
        h,
      );
  }
  masonry(name, x, bottom, design, accent = false) {
    const key = name + design.ink + accent;
    this.floorArt ??= new Map();
    if (!this.floorArt.has(key)) {
      const f = this.atlas.frames[name].frame,
        tile = document.createElement('canvas');
      tile.width = f.w;
      tile.height = f.h;
      const c = tile.getContext('2d');
      c.drawImage(this.image, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
      c.globalCompositeOperation = 'source-atop';
      c.fillStyle = design.ink + (accent ? '24' : '0c');
      c.fillRect(0, 0, f.w, f.h);
      this.floorArt.set(key, tile);
    }
    this.ctx.drawImage(this.floorArt.get(key), x - 16, bottom - 32, 32, 32);
  }
  outline(objects, room, ink, width) {
    const c = this.ctx;
    // Edge light sits on its own wall, behind any character or prop in front.
    for (const {a, b, depth} of room.edges) {
      objects.push({depth, draw: () => {
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.strokeStyle = ink;
        c.lineWidth = width;
        c.lineCap = 'round';
        c.stroke();
        c.lineWidth = 1;
        c.lineCap = 'butt';
      }});
    }
  }
  clip(name, ms) {
    const a = this.atlas.animations[name];
    if (!a) return name;
    let t = Math.max(
      0,
      a.loop ? ms % a.duration : Math.min(ms, a.duration - 1),
    );
    for (const n of a.frames) {
      t -= this.atlas.frames[n].duration;
      if (t < 0) return n;
    }
    return a.frames.at(-1);
  }
  advance(a, now, dt) {
    if (
      this.freezeMotion ||
      (this.paused && !a.settling) ||
      a.dead ||
      now - a.born < 300
    )
      return;
    const rate = this.recording ? Math.sqrt(this.playbackSpeed || 1) : 1;
    const catchUp =
      this.recording && this.playbackSpeed >= 4
        ? Math.min(96, a.path.length * 2)
        : 0;
    let budget = dt * Math.max(Math.min(12, 7.4 * rate), catchUp);
    while (budget > 0) {
      if (!a.path.length && a.destination && !same(a, a.destination))
        this.walk(a, a.destination);
      const next = a.path[0];
      if (!next) break;
      const du = next.u - a.u,
        dv = next.v - a.v;
      const distance = Math.hypot(du, dv);
      if (distance) {
        const step = Math.min(budget, distance);
        a.u += (du * step) / distance;
        a.v += (dv * step) / distance;
        a.dir = du > 0 ? 'east' : du < 0 ? 'west' : dv > 0 ? 'south' : 'north';
        budget -= step;
        if (step < distance) break;
      }
      Object.assign(a, a.path.shift());
      const gate = tileKey(a.u, a.v);
      if (this.gates.has(gate)) this.effects.set('gate:' + gate, now);
    }
    if (
      !a.path.length &&
      a.exiting &&
      (!a.destination || same(a, a.destination))
    )
      a.dead = now;
  }
  drawActor(a, now) {
    const p = worldPoint(a),
      active = a.id === this.location?.thread;
    const phase = a.dead
      ? 'thread-disappear'
      : now - a.born < 380
        ? 'thread-spawn'
        : this.freezeMotion || (this.paused && !a.settling)
          ? 'thread-idle'
          : a.path.length
            ? 'stride-' + a.dir
            : a.touch && now - a.touch < 220
              ? 'thread-interact'
              : a.wait
                ? 'thread-wait'
                : 'thread-idle';
    return {
      depth: a.u + a.v + 0.15,
      draw: () => {
        this.shadow(p, 7);
        if (phase === 'thread-spawn' || phase === 'thread-disappear')
          this.sprite(
            this.clip('stepRune', now - (a.dead || a.born)),
            p.x,
            p.y + 13,
            32,
          );
        if (active) {
          const c = this.ctx;
          c.strokeStyle = markerInk[this.location.mode];
          c.fillStyle = c.strokeStyle + '2a';
          c.beginPath();
          c.ellipse(p.x, p.y + 2, 11, 4.5, 0, 0, 2 * Math.PI);
          c.fill();
          c.stroke();
          this.sprite(
            this.paused ? 'stopRune1' : 'stepRune1',
            p.x,
            p.y + 13,
            25,
          );
        }
        this.sprite(
          this.clip(phase, a.dead ? now - a.dead : now - a.born),
          p.x,
          p.y + 3,
          26,
          26,
          this.robes[(this.slots.get(a.id) || 0) % this.robes.length],
        );
        this.hit('thread', a.fn, { x: p.x, y: p.y + 4 }, 20, 27, {
          thread: a.id,
        });
      },
    };
  }
  shadow(p, size) {
    const c = this.ctx;
    c.fillStyle = '#15101f88';
    c.beginPath();
    c.ellipse(p.x, p.y, size, size * 0.4, 0, 0, 2 * Math.PI);
    c.fill();
  }
  positionControls(width, height) {
    const visible = new Set();
    for (const h of this.hits) {
      if (
        h.type === 'room' ||
        h.ground ||
        h.x + h.w < 0 ||
        h.y + h.h < 0 ||
        h.x > width ||
        h.y > height
      )
        continue;
      const key = [
        h.type,
        h.thread || h.event?.ptr || h.variable?.name,
        h.variable?.line,
        h.fn,
      ].join('/');
      visible.add(key);
      let b = this.buttons.get(key);
      if (!b) {
        b = document.createElement('button');
        b.className = 'object-hit';
        this.canvas.parentNode.insertBefore(b, this.canvas.nextSibling);
        b.onclick = () => this.actions.pick(b.hit);
        b.ondblclick = () => this.actions.definition(b.hit.fn);
        b.oncontextmenu = (e) => {
          e.preventDefault();
          const r = this.canvas.getBoundingClientRect();
          this.actions.menu(b.hit.fn, {
            x: e.clientX - r.left,
            y: e.clientY - r.top,
          });
        };
        this.buttons.set(key, b);
      }
      b.hit = h;
      b.dataset.kind = h.type;
      b.dataset.thread = h.thread || '';
      b.dataset.fn = h.fn;
      b.title =
        h.type === 'thread'
          ? 'Inspect ' + this.threadName(h.thread) + ' · ' + h.thread
          : h.type === 'variable'
            ? 'Inspect ' +
              h.variable.name +
              ' in ' +
              (this.rooms.get(h.fn)?.label || h.fn)
            : h.type + ' ' + h.event.ptr;
      b.setAttribute('aria-label', b.title);
      b.style.left = h.x + 'px';
      b.style.top = h.y + 'px';
      b.style.width = h.w + 'px';
      b.style.height = h.h + 'px';
    }
    for (const [key, b] of this.buttons)
      if (!visible.has(key)) {
        b.remove();
        this.buttons.delete(key);
      }
  }
  positionNames(width, height) {
    const canvas = this.canvas, scene = canvas.parentNode;
    const box = canvas.getBoundingClientRect();
    const occupied = [];
    const reserve = el => {
      if (!el || el.hidden) return;
      const rect = el.getBoundingClientRect();
      occupied.push({x: rect.left - box.left, y: rect.top - box.top, w: rect.width, h: rect.height});
    };
    // At reading zoom, keep the room's identifying prop visible behind floating tags.
    const z = this.camera.zoom;
    if (z > 1.15) {
      const room = this.rooms.get(this.location?.fn ?? this.selected);
      if (room) {
        const {mirrored, key} = room.design;
        const p = this.screen(worldPoint({u: room.u + (mirrored ? 2 : 1), v: room.v + (mirrored ? 1 : 2)}));
        const size = (key === 'hall' ? 53 : 46) * z;
        occupied.push({x: p.x - .36*size, y: p.y - .76*size, w: .72*size, h: .61*size});
      }
    }
    for (const el of this.atlasView.shown) reserve(el);
    for (const el of scene.querySelectorAll('.worldtools,.selected,#context,#roomCompass')) reserve(el);

    const items = [];
    const shown = new Set();
    const c = this.ctx;
    c.font = '600 10px Menlo,monospace';
    for (const [key, button] of this.buttons) {
      const h = button.hit;
      // Keep plates out of the upper part of every visible sprite.
      occupied.push({x: h.x + h.w * .25, y: h.y + 2, w: h.w * .5, h: h.h * .72});
      const pointed = button.matches(':hover,:focus-visible') || this.nameTags.get(key)?.matches(':hover,:focus-visible');
      const current = h.type === 'thread' && h.thread === this.location?.thread;
      let name, ink, priority;
      if (h.type === 'thread') {
        name = this.threadName(h.thread);
        ink = threadInks[(this.slots.get(h.thread) || 0) % threadInks.length];
        priority = 3;
      } else if (h.type === 'error') {
        name = h.event.kind === 'leak' ? 'Memory leak' : 'Use after free';
        ink = '#ffa5a2'; priority = 4;
      } else if (h.type === 'heap') {
        name = 'Heap ' + h.event.number + ' · ' + h.event.bytes + ' B' +
          (h.event.corrupt ? ' · Leak' : this.atRecordedExit ? ' · Unreleased' : '');
        ink = h.event.corrupt ? '#ffa5a2' : this.atRecordedExit ? '#f5cf86' : '#a5e3b2'; priority = 2;
      } else if (h.type === 'variable' && h.variable.array && (pointed || this.location?.fn === h.fn || this.selected === h.fn)) {
        const v = h.variable;
        const local = !this.rooms.get(h.fn)?.scope && !['static','global'].includes(v.kind);
        name = (local ? 'Stack · ' : 'Static · ') + v.name + '[' + (v.array.count || v.array.bound || '') + ']';
        ink = '#efc785'; priority = 2;
      } else if (h.type === 'variable' && (pointed || this.pointer?.name === h.variable.name && this.pointer.fn === h.fn)) {
        name = h.variable.name;
        ink = '#e7c48f'; priority = 1;
      } else continue;
      items.push({key, h, name, ink, current, priority: priority + (current ? 6 : 0) + (pointed ? 12 : 0)});
    }
    items.sort((a, b) => b.priority - a.priority || a.key.localeCompare(b.key));
    const gap = 3, tagHeight = 18;
    for (const item of items) {
      const {key, h, name, ink, current} = item;
      const anchor = h.x + h.w / 2;
      const w = Math.min(width - 8, Math.ceil(c.measureText(name).width) + 16);
      if (w < 1 || anchor < 0 || anchor > width || h.y + h.h < 0 || h.y > height) continue;
      let spot;
      // Prefer a short leader, with a small bias toward a plate above the sprite.
      let bestCost = Infinity;
      for (let row = 0; row < 5; row++) {
        if (row * 21 > bestCost) break;
        for (const y of [h.y - tagHeight - 2 - row * 21, h.y + h.h + 2 + row * 21]) {
          if (y < 2 || y + tagHeight > height - 2) continue;
          for (const shift of [0, -1, 1, -2, 2]) {
            const x = Math.round(Math.max(3, Math.min(width - w - 3, anchor - w/2 + shift * (w/2 + gap))));
            const cost = Math.hypot(x + w/2 - anchor, row * 21) + (y > h.y ? 8 : 0);
            if (cost >= bestCost) continue;
            if (!occupied.some(r => x < r.x + r.w + gap && x + w + gap > r.x && y < r.y + r.h + gap && y + tagHeight + gap > r.y)) {
              spot = {x, y: Math.round(y), w, h: tagHeight};
              bestCost = cost;
            }
          }
        }
      }
      if (!spot) continue;
      occupied.push(spot);
      shown.add(key);
      let tag = this.nameTags.get(key);
      if (!tag) {
        tag = document.createElement('button');
        tag.type = 'button';
        tag.className = 'name-tag';
        tag.onclick = () => this.actions.pick(tag.hit);
        scene.append(tag);
        this.nameTags.set(key, tag);
      }
      tag.hit = h;
      if (tag.textContent !== name) tag.textContent = name;
      tag.title = this.buttons.get(key).title;
      tag.dataset.kind = h.type;
      tag.dataset.current = String(current);
      tag.style.setProperty('--ink', ink);
      if (current) tag.style.setProperty('--current-ink', markerInk[this.location.mode]);
      tag.style.left = spot.x + 'px';
      tag.style.top = spot.y + 'px';
      tag.style.width = w + 'px';
      const above = spot.y + tagHeight <= h.y;
      const fromX = Math.max(spot.x + 3, Math.min(spot.x + w - 3, anchor));
      const fromY = above ? spot.y + tagHeight : spot.y;
      c.strokeStyle = ink + 'ae';
      c.beginPath();
      c.moveTo(fromX, fromY);
      c.lineTo(anchor, above ? h.y + 3 : h.y + h.h - 2);
      c.stroke();
    }
    for (const [key, tag] of this.nameTags) {
      if (shown.has(key)) continue;
      tag.remove();
      this.nameTags.delete(key);
    }
  }
  render(now, dt) {
    if (!this.atlas || !this.image.naturalWidth || !this.sorted) return;
    if (!this.robes) {
      this.robes = [this.image];
      for (const ramp of [
        [0x215557, 0x3b8985, 0x8fd4bb],
        [0x623648, 0x9e5963, 0xe8a898],
        [0x364766, 0x587ca4, 0xa6c9e7],
      ]) {
        const sheet = document.createElement('canvas');
        sheet.width = this.image.width;
        sheet.height = this.image.height;
        const context = sheet.getContext('2d');
        context.drawImage(this.image, 0, 0);
        const pixels = context.getImageData(0, 0, sheet.width, sheet.height),
          data = pixels.data;
        for (let i = 0; i < data.length; i += 4) {
          const pos = [0x4c336f, 0x7853a0, 0xb78ee0].indexOf(
            (data[i] << 16) | (data[i + 1] << 8) | data[i + 2],
          );
          if (pos >= 0) {
            data[i] = ramp[pos] >> 16;
            data[i + 1] = (ramp[pos] >> 8) & 255;
            data[i + 2] = ramp[pos] & 255;
          }
        }
        context.putImageData(pixels, 0, 0);
        this.robes.push(sheet);
      }
    }
    const c = this.ctx,
      W = this.canvas.width,
      H = this.canvas.height;
    for (const actor of this.actors.values()) this.advance(actor, now, dt);
    const a = this.actors.get(
      this.tracked ?? this.location?.thread ?? this.focusThread,
    );
    const reduced =
      this.motionPreference.matches ||
      document.body.dataset.reducedMotion === 'true';
    if (this.viewGoal) {
      const goal = this.viewGoal,
        k = reduced ? 1 : 1 - Math.exp(-dt * 10);
      for (const key of ['x', 'y', 'zoom'])
        this.camera[key] += (goal[key] - this.camera[key]) * k;
      if (
        Math.hypot(this.camera.x - goal.x, this.camera.y - goal.y) < 0.5 &&
        Math.abs(this.camera.zoom - goal.zoom) < 0.002
      ) {
        this.camera = { ...goal };
        this.viewGoal = null;
      }
    } else if (this.roomTarget) {
      const target = worldPoint(this.roomTarget);
      const k = this.reduceCameraMotion ? 1 : 1 - Math.exp(-dt * 8);
      this.camera.x += (target.x - this.camera.x) * k;
      this.camera.y += (target.y - this.camera.y) * k;
      if (Math.hypot(target.x-this.camera.x,target.y-this.camera.y) < 1) this.roomTarget = null;
    } else if (this.following && a && !a.dead) {
      const target = worldPoint(a),
        k = reduced ? 1 : 1 - Math.exp(-dt * 5);
      if (this.followZoom != null)
        this.camera.zoom += (this.followZoom - this.camera.zoom) * k;
      // A dead band lets the selected thread cross a room without dragging the camera.
      const pan = (axis, span) => {
        const delta = target[axis] - this.camera[axis],
          margin = (0.15 * span) / this.camera.zoom;
        if (Math.abs(delta) > margin)
          this.camera[axis] += (delta - Math.sign(delta) * margin) * k;
      };
      if (this.level !== 'overview' || this.followZoom) {
        pan('x', W);
        pan('y', H);
      }
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (!W || !H) return;
    if (!this.sky || this.skyWidth !== W || this.skyHeight !== H) {
      this.sky = nightBackdrop(W, H, this.image, this.atlas);
      this.skyWidth = W;
      this.skyHeight = H;
    }
    c.imageSmoothingEnabled = false;
    const level = this.level;
    if (this.lastLevel && this.lastLevel !== level && !reduced) {
      this.fadeLayer ??= document.createElement('canvas');
      this.fadeLayer.width = W;
      this.fadeLayer.height = H;
      this.fadeLayer.getContext('2d').drawImage(this.canvas, 0, 0);
      this.fadeStart = now;
    }
    this.lastLevel = level;
    c.drawImage(this.sky, 0, 0, W, H);
    const location = this.location,
      room = this.rooms.get(location?.fn);
    const actor = this.actors.get(location?.thread);
    const physical = actor && !actor.dead ? this.roomAt(actor) : null;
    const presenceKey = [
      room?.name,
      room?.design.key,
      location?.line,
      location?.mode,
      location?.thread,
      physical?.name,
      !!actor && !actor.dead,
    ].join('|');
    if (presenceKey !== this.presenceKey) {
      this.presenceKey = presenceKey;
      this.actions.presence?.({
        room,
        physical,
        point: location,
        actor: actor?.dead ? null : actor,
      });
    }
    this.atlasView.update(level);
    if (level !== 'detail') {
      this.hits = [];
      this.positionControls(W, H);
      for (const tag of this.nameTags.values()) tag.remove();
      this.nameTags.clear();
      this.atlasView.draw(level);
      drawCallRoute(this, now);
      this.traceEffects.draw(this, now, reduced);
      this.fade(now);
      return;
    }
    const z = this.camera.zoom;
    c.setTransform(
      z,
      0,
      0,
      z,
      W / 2 - this.camera.x * z,
      H / 2 - this.camera.y * z,
    );
    c.imageSmoothingEnabled = false;
    this.hits = [];
    const ambientTime = document.body.dataset.reducedMotion === 'true' || this.motionPreference.matches ? 0 : now;
    const objects = [];
    if (this.heap.size || this.released.length || this.faults.length) {
      // The cemetery shares a causeway with the entrance. Its acreage never moves a room.
      for (let u = -13; u <= -3; u++)
        for (let v = -1; v <= 15; v++) {
          const p = worldPoint({ u, v });
          this.sprite(
            'earth' + (Math.abs(u * 31 + v * 7) % 6 === 0 ? 1 : 0),
            p.x,
            p.y + 20,
          );
          if ((u === -13 || v === -1) && (u + v) % 5 === 0)
            objects.push({
              depth: u + v - 0.4,
              draw: () => this.sprite('grave', p.x, p.y + 3, 19),
            });
        }
      for (let u = -5; u <= -1; u++) {
        const p = worldPoint({ u, v: 3 });
        this.sprite('processionStone0', p.x, p.y + 16);
      }
    }
    const firstDepth=Math.floor((this.camera.y-H/(2*z)-65)/8);
    const lastDepth=Math.ceil((this.camera.y+H/(2*z)+65)/8);
    for (const ground of visibleDepths(this.groundRows,firstDepth,lastDepth)) {
      const p = worldPoint(ground), s = this.screen(p);
      if (s.x < -45*z || s.x > W+45*z || s.y < -35*z || s.y > H+65*z) continue;
      if (ground.u < 0 && ground.v === 3 && (this.heap.size || this.released.length || this.faults.length)) continue;
      this.sprite('leafLoam' + ground.soil, p.x, p.y + 16);
      if (ground.scenery) {
        const [name, size] = ground.scenery;
        objects.push({depth: ground.u + ground.v, draw: () => this.sprite(name, p.x, p.y + 7, size)});
      }
    }
    for (const t of visibleDepths(this.floorRows, firstDepth, lastDepth)) {
      const p = worldPoint(t),
        s = this.screen(p);
      if (
        s.x < -55 * z ||
        s.x > W + 55 * z ||
        s.y < -50 * z ||
        s.y > H + 60 * z
      )
        continue;
      const r = t.room,
        du = t.col,
        dv = t.row;
      if (!r) {
        this.sprite('processionStone' + Math.abs((t.u * 7 + t.v) % 3), p.x, p.y + 16);
        continue;
      }
      const accent = inlay(r.design.pattern, du, dv);
      const stone = 'isoFloor' + Math.abs((t.u * 53 + t.v * 23) % 4);
      const inlayTile = r.design.key === 'hall' ? 'oxbloodRunner' :
        r.design.key === 'water' ? 'cryptWater' : 'ritualSlate';
      this.masonry(accent ? inlayTile : stone, p.x, p.y + 16, r.design, accent);
      // Transform the room tile hit in reverse isometric coordinates in pick fallback.
      this.hit('room', r.name, { x: p.x, y: p.y + 6 }, 19, 12);
      const gate = this.gates.has(tileKey(t.u, t.v));
      if (gate) {
        objects.push({
          depth: t.u + t.v - 0.4,
          draw: () => {
            const lit =
              now - (this.effects.get('gate:' + tileKey(t.u, t.v)) ?? -10000) <
                560 ||
              (a && a.path.slice(0, 2).some((n) => same(n, t)));
            this.sprite('harvestGate', p.x, p.y + 5, 34);
            if (!lit) this.sprite('door', p.x, p.y + 2, 16);
            else this.sprite(this.clip('stepRune', now), p.x, p.y + 12, 25);
          },
        });
        continue;
      }
      for (const [u, v] of t.sides) {
        const side = v < 0 ? 'right' : 'left';
        if (v < 0 || u < 0)
          objects.push({
            depth: t.u + t.v - 0.55,
            draw: () => this.masonry(((du + 2*dv) % 3 === 1 ? 'chapelWall' : 'isoWall') + side,
              p.x, p.y + 8, r.design),
          });
      }
      for (const [u, v] of t.sides) {
        const side = u > 0 ? 'right' : 'left';
        if (u > 0 || v > 0)
          objects.push({
            depth: t.u + t.v + 0.8,
            draw: () => this.masonry('isoRim' + side, p.x, p.y + 16, r.design),
          });
      }
      if ((du === 0 && dv === 2) || (dv === 0 && du === 4)) {
        objects.push({
          depth: t.u + t.v - 0.3,
          draw: () => {
            this.sprite(this.clip('emberPost', ambientTime + du * 200), p.x, p.y + 9, 33);
            const g = c.createRadialGradient(
              p.x,
              p.y - 17,
              1,
              p.x,
              p.y - 17,
              24,
            );
            g.addColorStop(0, '#ffae5268');
            g.addColorStop(1, '#ff781800');
            c.fillStyle = g;
            c.fillRect(p.x - 24, p.y - 41, 48, 48);
          },
        });
      }
      if (
        (du === 0 && dv === 0) ||
        (du === 6 && dv === 0) ||
        (du === 0 && dv === 6)
      )
        objects.push({
          depth: t.u + t.v + 0.12,
          draw: () => this.sprite('column', p.x, p.y + 3, 31),
        });
      if ((du === 5 && dv === 2) || (du === 2 && dv === 5))
        objects.push({
          depth: t.u + t.v + 0.1,
          draw: () =>
            this.sprite(
              this.clip(du === 5 ? r.design.right : r.design.left, ambientTime),
              p.x,
              p.y + 6,
              33,
            ),
        });
      if (du === 3 && dv === 5 && r.design.key === 'water')
        this.sprite('grate', p.x, p.y + 14, 25);
      const branch = dv === 3 && r.branches[du - 2];
      if (branch && du >= 2 && du <= 4) {
        const frame =
          branch.kind === 'switch'
            ? 'gateSwitch'
            : branch.kind === 'if'
              ? 'gateIf'
              : 'gateLoop';
        this.sprite(frame, p.x, p.y + 10, 26);
        const line = this.location?.line;
        if (
          this.pulse &&
          this.location?.fn === r.name &&
          line > branch.line &&
          line <= branch.end &&
          now - this.pulse.time < 350
        ) {
          const side =
            branch.alternative && line >= branch.alternative ? 1 : -1;
          this.sprite(
            this.clip('stepRune', now - this.pulse.time),
            p.x + side * 8,
            p.y + 14,
            23,
          );
        }
      }
      if (du === 1 && dv === 2)
        objects.push({
          depth: t.u + t.v - 0.2,
          draw: () => {
            const size = r.design.key === 'hall' ? 53 : 46;
            this.shadow(p, 8);
            this.sprite(this.clip(r.design.landmark, ambientTime), p.x, p.y + 5, size);
          },
        });
    }
    if (
      room &&
      actor &&
      !actor.dead &&
      actor.path.length &&
      physical !== room
    ) {
      // Show the near end of the actual walking route, including its door tiles.
      for (const n of actor.path.slice(0, 6)) {
        const p = worldPoint(n);
        this.sprite('mote', p.x, p.y + 7, 17);
      }
    }
    const pins = [];
    for (const r of this.rooms.values()) {
      const mid = this.screen(worldPoint(r.center));
      if (
        mid.x < -120 * z ||
        mid.x > W + 120 * z ||
        mid.y < -80 * z ||
        mid.y > H + 100 * z
      )
        continue;
      const visibleProps = document.body.dataset.layout === 'dungeon' ? 0 : r.propTiles.length;
      r.variables.slice(0, visibleProps).forEach((v, i) => {
        const [u, row] = r.propTiles[i];
        const pos = { u: r.u + u, v: r.v + row },
          p = worldPoint(pos);
        objects.push({
          depth: pos.u + pos.v + 0.1,
          draw: () => {
            this.shadow(p, 3.5);
            this.sprite(v.sprite, p.x, p.y + 7, 24);
            if (v.array || v.fields) {
              const total = v.array
                ? v.array.count || Number(v.array.bound) || 1
                : v.fields.length;
              const age =
                now -
                (this.effects.get('line:' + r.name + ':' + v.line) ?? -10000);
              const cells = Math.min(total, 5);
              for (let cell = 0; cell < cells && (reduced || cell * 45 <= age); cell++) {
                const x = p.x + (cell - (cells - 1) / 2) * 6,
                  y = p.y + 7 + cell * 1.4;
                this.sprite(v.array ? 'isoFloor4' : 'isoFloor3', x, y + 1, 12);
                this.sprite(v.array ? 'chest' : 'book', x, y - 1, 10);
                if (this.camera.zoom > 1.5 && this.selected === r.name) {
                  c.font = 'bold 4px monospace';
                  c.fillStyle = '#f5dfac';
                  c.fillText(
                    v.array ? String(cell) : v.fields[cell].slice(0, 2),
                    x - 2,
                    y + 3,
                  );
                }
              }
            }
            if (
              now -
                (this.effects.get('value:' + r.name + ':' + v.name) ?? -10000) <
              600
            )
              this.sprite(this.clip('stepRune', now), p.x, p.y + 12, 27);
            this.hit('variable', r.name, { x: p.x, y: p.y + 2 }, 18, 16, {
              variable: v,
            });
            if (this.pointer?.name === v.name && this.pointer.fn === r.name) {
              const heap = this.pointer.heap;
              if (heap) {
                const q = worldPoint(heap);
                c.strokeStyle = '#9ef1d0';
                c.setLineDash([2, 2]);
                c.beginPath();
                c.moveTo(p.x, p.y - 6);
                c.lineTo(q.x, q.y - 6);
                c.stroke();
                c.setLineDash([]);
              }
            }
          },
        });
      });
      const cen = worldPoint({ u: r.u + 3, v: r.v + 6 });
      objects.push({
        depth: r.u + r.v + 16,
        draw: () => {
          const isBp = [
            ...(this.fileBreakpoints.get(r.file) || this.breakpoints),
          ].some((n) => n >= r.start && n <= r.end);
          const pin = this.labels.get(r.name),
            s = this.screen({ x: cen.x, y: cen.y + 14 });
          if (pin) {
            pins.push({
              pin,
              x: s.x,
              y: s.y,
              priority:
                location?.fn === r.name
                  ? 3
                  : this.selected === r.name
                    ? 2
                    : isBp
                      ? 1
                      : 0,
            });
            pin.dataset.selected = String(this.selected === r.name);
            pin.dataset.breakpoint = String(isBp);
            pin.dataset.pc = String(this.pc?.fn === r.name);
            pin.dataset.traveler = String(
              physical === r && !!room && r !== room,
            );
            if (location?.fn === r.name) pin.dataset.location = location.mode;
            else delete pin.dataset.location;
          }
          if (isBp)
            this.sprite(
              'stopRune1',
              cen.x - 4 * (r.label || r.name).length - 12,
              cen.y + 21,
              15,
            );
          this.hit(
            'room',
            r.name,
            { x: cen.x, y: cen.y + 21 },
            Math.max(39, (r.label || r.name).length * 6 + 14),
            16,
          );
        },
      });
    }
    const mark = this.pc || this.pulse;
    if (mark && (this.pc || now - mark.time < 350)) {
      const p = worldPoint(mark);
      this.sprite(
        this.pc ? 'stopRune1' : this.clip('stepRune', now - mark.time),
        p.x,
        p.y + 16,
      );
    }
    for (const [id, actor] of this.actors) {
      if (actor.dead && now - actor.dead > 400) {
        this.actors.delete(id);
        continue;
      }
      objects.push(this.drawActor(actor, now));
    }
    const pagePlots = [];
    for (let i = 0; i < plotsPerPage; i++) {
      const h = this.plotSlots.get(this.heapPage * plotsPerPage + i);
      if (h) pagePlots.push(h);
    }
    this.released = this.released.filter(
      (h) => now - h.dead < 650 && !this.plotSlots.has(h.slot),
    );
    for (const h of [...this.released, ...pagePlots]) {
      if (h.page !== this.heapPage || (reduced && h.dead)) continue;
      const fade = reduced ? 1 : h.dead
        ? 1 - (now - h.dead) / 650
        : Math.min(1, (now - h.born + 50) / 400);
      c.save();
      c.globalAlpha = Math.max(0, fade);
      for (let du = 0; du < h.size; du++)
        for (let dv = 0; dv < h.rows; dv++) {
          const p = worldPoint({ u: h.u + du, v: h.v + dv });
          this.sprite(h.corrupt ? 'earth1' : 'graveSoil', p.x, p.y + 16);
          if ((du === 0 || du === h.size - 1) && dv === 0)
            this.sprite('grave', p.x, p.y + 4, 21);
          if (this.atRecordedExit && !h.dead && !h.corrupt && du === 0 && dv === h.rows - 1)
            this.sprite(this.clip('burn', ambientTime), p.x, p.y + 1, 22);
          if (!h.dead)
            this.hit('heap', h.fn, { x: p.x, y: p.y + 6 }, 23, 12, {
              event: h,
              ground: true,
            });
        }
      c.restore();
      const gait = wander(h, reduced ? 0 : now),
        p = worldPoint(gait);
      objects.push({
        depth: gait.u + gait.v + 0.2,
        draw: () => {
          const phase = reduced ? 'idle' : h.dead
            ? 'disappear'
            : now - h.born < 400
              ? 'spawn'
              : gait.moving
                ? 'walk'
                : 'idle';
          this.shadow(p, 6);
          if (!h.dead && !gait.moving)
            this.sprite(this.clip('stepRune', reduced ? 0 : now), p.x, p.y + 8, 14);
          this.sprite(
            this.clip('ghost-' + phase, reduced ? 0 : now - (h.dead || h.born)),
            p.x,
            p.y + 2 - (h.dead && !reduced ? (now - h.dead) / 55 : 0),
            26,
          );
          if (!h.dead)
            this.hit('heap', h.fn, { x: p.x, y: p.y + 2 }, 20, 25, {
              event: h,
            });
        },
      });
    }
    for (const f of this.faults) {
      if (f.page !== undefined && f.page !== this.heapPage) continue;
      const p = worldPoint(f);
      objects.push({
        depth: f.u + f.v + 0.4,
        draw: () => {
          this.sprite(
            this.clip(
              f.kind === 'uaf' ? 'zombie-walk' : 'zombie-idle',
              now - f.born,
            ),
            p.x,
            p.y,
            30,
          );
          if (f.kind === 'uaf')
            this.sprite(this.clip('stopRune', now), p.x, p.y + 14, 32);
          this.hit('error', f.fn, p, 24, 28, { event: f });
        },
      });
    }
    if (room) {
      const ink = markerInk[location.mode] || '#f1dc9a';
      this.outline(objects, room, ink, 2.6 / z);
    } else if (this.rooms.has(this.selected)) {
      this.outline(objects, this.rooms.get(this.selected), '#f4cd916f', 1.6 / z);
    }
    drawCallRoute(this, now);
    objects.sort((a, b) => a.depth - b.depth).forEach((o) => o.draw());
    this.positionControls(W, H);
    c.setTransform(1, 0, 0, 1, 0, 0);
    this.atlasView.place(pins);
    this.positionNames(W, H);
    this.traceEffects.draw(this, now, reduced);
    this.fade(now);
  }
  fade(now) {
    const opacity = 1 - (now - this.fadeStart) / 150;
    if (!(opacity > 0)) return;
    this.ctx.globalAlpha = Math.min(1, opacity);
    this.ctx.drawImage(this.fadeLayer, 0, 0);
    this.ctx.globalAlpha = 1;
  }
}

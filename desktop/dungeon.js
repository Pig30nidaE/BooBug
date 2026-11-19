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
const propTiles = [[2,1],[1,2],[4,1],[1,4],[5,1],[1,5],[3,1],[1,3],[1,1]];
const heapTiles = [[2,5],[5,3],[4,5],[5,2],[3,5],[5,4],[5,5]];
const threadLanes = [
  [[2,2],[4,4]], [[2,4],[2,3]], [[3,3],[3,2]], [[4,2],[4,3]],
];
const threadInks = ['#caa7f0', '#97ddc3', '#f3b6a9', '#afcff3'];
const markerInk = {live: '#75beff', paused: '#e2bd72', replay: '#c6a5ed', last: '#c6a5ed'};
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
function layout(definitions) {
  const rooms = new Map(),
    tiles = new Map(),
    gates = new Set();
  const cols = Math.max(2, Math.ceil(Math.sqrt(definitions.length)));
  let maxU = 0,
    maxV = 0;
  for (const [i, def] of definitions.entries()) {
    const u = (i % cols) * 11,
      v = Math.floor(i / cols) * 11;
    const r = { ...def, u, v, center: { u: u + 3, v: v + 3 } };
    rooms.set(def.name, r);
    for (let a = 0; a < 7; a++)
      for (let b = 0; b < 7; b++)
        tiles.set(tileKey(u + a, v + b), { u: u + a, v: v + b, room: r });
    maxU = Math.max(maxU, u + 6);
    maxV = Math.max(maxV, v + 6);
  }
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
  for (const r of rooms.values())
    for (const name of r.calls) connect(r, rooms.get(name));
  return { rooms, tiles, gates, connect };
}

export class Dungeon {
  constructor(canvas, actions) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.actions = actions;
    this.image = new Image();
    this.buttons = new Map();
    this.labels = new Map();
    this.nameTags = new Map();
    this.rooms = new Map();
    this.tiles = new Map();
    this.gates = new Set();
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
  model(rooms) {
    for (const label of this.labels.values()) label.remove();
    this.labels.clear();
    for (const room of rooms) {
      const b = document.createElement('button');
      b.className = 'room-pin';
      b.textContent = (room.label || room.name) + (room.scope ? '' : '()');
      b.setAttribute('aria-label', b.textContent);
      b.title = 'Select ' + room.name + '; double-click for definition';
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
    Object.assign(this, layout(rooms));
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
    this.userCamera = false;
    this.fit();
  }
  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.round(r.width);
    this.canvas.height = Math.round(r.height);
  }
  fit() {
    if (!this.tiles.size) return;
    const p = [...this.tiles.values()].map(worldPoint);
    const minX = Math.min(...p.map((p) => p.x)) - 24,
      maxX = Math.max(...p.map((p) => p.x)) + 24;
    const minY = Math.min(...p.map((p) => p.y)) - 37,
      maxY = Math.max(...p.map((p) => p.y)) + 26;
    this.camera = {
      x: (maxX + minX) / 2,
      y: (maxY + minY) / 2,
      zoom: Math.max(
        0.23,
        Math.min(
          3.4,
          (this.canvas.width - 42) / (maxX - minX),
          (this.canvas.height - 88) / (maxY - minY),
        ),
      ),
    };
  }
  screen(p) {
    const z = this.camera.zoom;
    return {
      x: (p.x - this.camera.x) * z + this.canvas.width / 2,
      y: (p.y - this.camera.y) * z + this.canvas.height / 2,
    };
  }
  zoom(factor) {
    this.camera.zoom = Math.max(0.23, Math.min(5, this.camera.zoom * factor));
    this.userCamera = true;
  }
  follow() {
    this.following = true;
    this.userCamera = true;
    this.camera.zoom = Math.max(this.camera.zoom, 1.8);
  }
  bind() {
    const c = this.canvas;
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
    c.onpointerdown = (e) => {
      if (e.button !== 0) return;
      down = local(e);
      moved = false;
      c.setPointerCapture(e.pointerId);
    };
    c.onpointermove = (e) => {
      if (!down) return;
      const p = local(e),
        dx = p.x - down.x,
        dy = p.y - down.y;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      moved = true;
      this.following = false;
      this.userCamera = true;
      this.camera.x -= dx / this.camera.zoom;
      this.camera.y -= dy / this.camera.zoom;
      down = p;
    };
    c.onpointerup = (e) => {
      down = null;
      if (moved || e.button !== 0) return;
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
    c.onwheel = (e) => {
      e.preventDefault();
      this.zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12);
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
      if (!b) return false;
      return (
        a?.room === b.room ||
        this.gates.has(tileKey(u, v)) ||
        this.gates.has(tileKey(prev.u, prev.v))
      );
    };
    let path = route(last, dest, allowed);
    if (
      !path.length &&
      !same({ u: Math.round(last.u), v: Math.round(last.v) }, dest)
    ) {
      const origin = this.tiles.get(
        tileKey(Math.round(last.u), Math.round(last.v)),
      )?.room;
      const target = this.tiles.get(tileKey(dest.u, dest.v))?.room;
      if (origin && target && origin !== target) {
        this.connect(origin, target);
        this.sorted = [...this.tiles.values()].sort(
          (a, b) => a.u + a.v - b.u - b.v,
        );
        path = route(last, dest, allowed);
      }
    }
    actor.path.push(...path);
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
  observe(e, { seek = false } = {}) {
    const r = this.rooms.get(e.fn);
    if (!r) return;
    const now = performance.now(),
      a = this.actor(e.thread, r, now);
    if (!this.names.has(e.thread)) {
      if (e.kind === 'thread-start') this.names.set(e.thread, 'Worker ' + ++this.workerCount);
      else if (e.kind === 'enter' && (r.label || r.name) === 'main') this.names.set(e.thread, 'Main thread');
    }
    if (!this.focusThread) this.focusThread = e.thread;
    if (e.kind === 'enter') a.stack.push(r.name);
    let next = r;
    if (e.kind === 'exit') {
      a.stack.pop();
      next = this.rooms.get(a.stack.at(-1)) || r;
      if (!a.stack.length && (r.label || r.name) === 'main') a.dead = now;
    }
    if (e.kind === 'thread-exit') a.dead = now;
    if (e.kind === 'wait') a.wait = true;
    if (e.kind === 'wake') a.wait = false;
    if (['enter', 'exit', 'execute', 'thread-start', 'wait'].includes(e.kind)) {
      const loop =
        e.kind === 'execute' &&
        next.branches.findLast(
          (b) =>
            ['for', 'do', 'while'].includes(b.kind) &&
            e.line >= b.line &&
            e.line <= b.end,
        );
      if (loop) a.loopEdge = (a.loopEdge || 0) + 1;
      const dest = this.target(next, e.thread, e.line, loop ? a.loopEdge : 0);
      if (seek) {
        Object.assign(a, dest);
        a.path = [];
      } else {
        if (!this.recording && a.path.length > 28) a.path = [];
        this.walk(a, dest);
      }
      a.fn = next.name;
      a.line = e.line;
      this.pulse = { ...dest, time: now };
    }
    if (e.kind === 'alloc') {
      this.heap.set(e.ptr, { ...e, ...this.memorySlot(r), number: ++this.allocCount, born: now });
      a.touch = now;
    }
    if (e.kind === 'free') {
      const h = this.heap.get(e.ptr);
      if (h) {
        if (seek) this.heap.delete(e.ptr);
        else h.dead = now;
      }
      a.touch = now;
    }
    if (
      seek &&
      (e.kind === 'thread-exit' || (e.kind === 'exit' && (r.label || r.name) === 'main'))
    )
      this.actors.delete(e.thread);
    if (e.kind === 'uaf' || e.kind === 'leak')
      this.faults.push({
        ...e,
        ...this.target(r, e.thread, e.line),
        born: now,
      });
  }
  memorySlot(r) {
    const occupied = new Set(
      [...this.heap.values()]
        .filter((h) => h.fn === r.name && !h.dead)
        .map((h) => tileKey(h.u, h.v)),
    );
    for (const [u, v] of heapTiles) {
      const p = {u: r.u + u, v: r.v + v};
      if (!occupied.has(tileKey(p.u, p.v))) return p;
    }
    // Fan extra allocations along the same front ledge.
    for (let tier = 1; ; tier++) {
      const inset = 0.36 * (1 - 1 / (tier + 1));
      for (const [u, v] of heapTiles) {
        const p = {u: r.u + u - inset, v: r.v + v - inset};
        if (!occupied.has(tileKey(p.u, p.v))) return p;
      }
    }
  }
  stopped(thread, frame) {
    this.paused = true;
    this.focusThread = thread;
    for (const actor of this.actors.values()) {
      const lastRoom = this.rooms.get(actor.fn);
      if (lastRoom) Object.assign(actor, this.target(lastRoom,actor.id,actor.line), {path:[]});
    }
    this.pc = null;
    if (this.following) {
      this.userCamera = true;
      this.camera.zoom = Math.max(this.camera.zoom, 2.15);
    }
    if (!frame?.local) return;
    const r = this.rooms.get(frame.name);
    if (!r) return;
    const now = performance.now(),
      a = this.actor(thread, r, now);
    const dest = this.target(r, thread, frame.line);
    Object.assign(a, dest, { fn: r.name, path: [], line: frame.line });
    delete a.dead;
    this.pc = { ...dest, fn: r.name, line: frame.line };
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
  drawActor(a, now, dt) {
    if (!this.paused && !this.freezeMotion && a.path.length) {
      const next = a.path[0],
        du = next.u - a.u,
        dv = next.v - a.v,
        dist = Math.hypot(du, dv);
      const speed =
        (this.recording ? 11 : Math.min(35, 10 + a.path.length / 2)) * dt;
      if (dist <= speed) {
        Object.assign(a, next);
        a.path.shift();
      } else {
        a.u += (du * speed) / dist;
        a.v += (dv * speed) / dist;
      }
      const dx = du - dv,
        dy = du + dv;
      a.dir = dy < 0 ? (dx < 0 ? 'west' : 'north') : dx < 0 ? 'south' : 'east';
    }
    const p = worldPoint(a),
      active = a.id === this.location?.thread;
    const phase = a.dead
      ? 'thread-disappear'
      : now - a.born < 380
        ? 'thread-spawn'
        : this.paused
          ? 'thread-idle'
          : a.touch && now - a.touch < 220
            ? 'thread-interact'
            : a.wait
              ? 'thread-wait'
              : a.path.length
                ? 'stride-' + a.dir
                : 'thread-idle';
    return {
      depth: a.u + a.v + 0.15,
      draw: () => {
        this.shadow(p, 7);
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
            ? 'Inspect ' + h.variable.name + ' in ' + (this.rooms.get(h.fn)?.label || h.fn)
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
    for (const el of this.labels.values()) reserve(el);
    for (const el of scene.querySelectorAll('.worldtools,.selected,#context')) reserve(el);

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
        name = 'Heap ' + h.event.number;
        ink = '#a5e3b2'; priority = 2;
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
    const a = this.actors.get(this.location?.thread ?? this.focusThread);
    if (this.following && a && !a.dead) {
      const target = worldPoint(a),
        k = 1 - Math.exp(-dt * 5);
      this.camera.x += (target.x - this.camera.x) * k;
      this.camera.y += (target.y - this.camera.y) * k;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#181523';
    c.fillRect(0, 0, W, H);
    const fog = c.createRadialGradient(
      W * 0.48,
      H * 0.48,
      0,
      W * 0.48,
      H * 0.48,
      Math.max(W, H) * 0.7,
    );
    fog.addColorStop(0, '#433149');
    fog.addColorStop(0.68, '#292235');
    fog.addColorStop(1, '#171521');
    c.fillStyle = fog;
    c.fillRect(0, 0, W, H);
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
    const objects = [];
    for (const p of this.surround.values()) {
      const tile = worldPoint(p),
        seed = Math.abs(p.u * 37 + p.v * 19);
      this.sprite('earth' + (seed % 7 === 0 ? 1 : 0), tile.x, tile.y + 20);
      if (seed % 17 === 0)
        objects.push({
          depth: p.u + p.v - 0.2,
          draw: () =>
            this.sprite(seed % 2 ? 'pine' : 'tree', tile.x, tile.y + 5, 33),
        });
      else if (seed % 13 === 0)
        objects.push({
          depth: p.u + p.v - 0.2,
          draw: () => this.sprite('grave', tile.x, tile.y + 5, 23),
        });
    }
    for (const t of this.sorted) {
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
        du = t.u - r?.u,
        dv = t.v - r?.v;
      const variant = !r
        ? 5
        : du === 3 && dv === 3
          ? 5
          : (du === 2 || du === 4) && dv === 3
            ? 4
            : Math.abs((t.u * 53 + t.v * 23) % 4);
      this.sprite('isoFloor' + variant, p.x, p.y + 16);
      if (!r) continue;
      // Transform the room tile hit in reverse isometric coordinates in pick fallback.
      this.hit('room', r.name, { x: p.x, y: p.y + 6 }, 19, 12);
      const gate = this.gates.has(tileKey(t.u, t.v));
      if (gate) {
        objects.push({
          depth: t.u + t.v - 0.4,
          draw: () => this.sprite('arch', p.x, p.y + 2, 29),
        });
        continue;
      }
      for (const [edge, side] of [
        [dv === 0, 'right'],
        [du === 0, 'left'],
      ]) {
        if (edge)
          objects.push({
            depth: t.u + t.v - 0.55,
            draw: () => this.sprite('isoWall' + side, p.x, p.y + 8),
          });
      }
      for (const [edge, side] of [
        [du === 6, 'right'],
        [dv === 6, 'left'],
      ]) {
        if (edge)
          objects.push({
            depth: t.u + t.v + 0.8,
            draw: () => this.sprite('isoRim' + side, p.x, p.y + 16),
          });
      }
      if ((du === 0 && dv === 1) || (dv === 0 && du === 5)) {
        objects.push({
          depth: t.u + t.v - 0.3,
          draw: () => {
            this.sprite(this.clip('burn', now + du * 200), p.x, p.y - 4, 24);
            const g = c.createRadialGradient(
              p.x,
              p.y - 17,
              1,
              p.x,
              p.y - 17,
              24,
            );
            g.addColorStop(0, '#ffb85845');
            g.addColorStop(1, '#ff985500');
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
      if (du === 6 && dv === 5)
        objects.push({
          depth: t.u + t.v + 0.1,
          draw: () =>
            this.sprite(
              (r.label || r.name) === 'main' ? 'pumpkins' : 'candleRing',
              p.x,
              p.y + 6,
              27,
            ),
        });
      if (du === 3 && dv === 5) this.sprite('grate', p.x, p.y + 14, 25);
      const branch = dv === 3 && r.branches[du - 2];
      if (branch && du >= 2 && du <= 4) {
        const frame = branch.kind === 'switch' ? 'gateSwitch' : branch.kind === 'if' ? 'gateIf' : 'gateLoop';
        this.sprite(frame, p.x, p.y + 10, 26);
      }
      if (du === 1 && dv === 0)
        objects.push({
          depth: t.u + t.v - 0.2,
          draw: () =>
            this.sprite(
              this.clip(r.fixture || ((r.label || r.name) === 'main' ? 'altar' : 'shelf'), now),
              p.x,
              p.y + 3,
              29,
            ),
        });
    }
    const location = this.location;
    const room = this.rooms.get(location?.fn);
    if (room) {
      // The last observed source room can precede the sprite on a long walk.
      c.beginPath();
      for (const [i, [du, dv]] of [[0,0],[6,0],[6,6],[0,6]].entries()) {
        const p = worldPoint({u: room.u + du, v: room.v + dv});
        if (i === 0) c.moveTo(p.x, p.y);
        else c.lineTo(p.x, p.y);
      }
      c.closePath();
      c.fillStyle = markerInk[location.mode] + '18';
      c.strokeStyle = markerInk[location.mode] + 'b0';
      c.lineWidth = 1.4;
      c.fill();
      c.stroke();
      c.lineWidth = 1;
    }
    for (const r of this.rooms.values()) {
      r.variables.slice(0, propTiles.length).forEach((v, i) => {
        const [u, row] = propTiles[i];
        const pos = { u: r.u + u, v: r.v + row },
          p = worldPoint(pos);
        objects.push({
          depth: pos.u + pos.v + 0.1,
          draw: () => {
            this.shadow(p, 5);
            this.sprite(v.sprite, p.x, p.y + 4, 24);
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
          const isBp = [...(this.fileBreakpoints.get(r.file) || this.breakpoints)].some(
            (n) => n >= r.start && n <= r.end,
          );
          const pin = this.labels.get(r.name),
            s = this.screen({ x: cen.x, y: cen.y + 14 });
          if (pin) {
            pin.style.left = s.x + 'px';
            pin.style.top = s.y + 'px';
            pin.hidden = s.x < 0 || s.x > W || s.y < 4 || s.y > H - 8;
            pin.dataset.selected = String(this.selected === r.name);
            pin.dataset.breakpoint = String(isBp);
            pin.dataset.pc = String(this.pc?.fn === r.name);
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
      objects.push(this.drawActor(actor, now, dt));
    }
    for (const [key, h] of this.heap) {
      if (h.dead && now - h.dead > 400) {
        this.heap.delete(key);
        continue;
      }
      const p = worldPoint(h);
      objects.push({
        depth: h.u + h.v + 0.2,
        draw: () => {
          const phase = h.dead
            ? 'disappear'
            : now - h.born < 400
              ? 'spawn'
              : 'idle';
          this.shadow(p, 6);
          this.sprite(
            this.clip('ghost-' + phase, now - (h.dead || h.born)),
            p.x,
            p.y + 2,
            26,
          );
          this.hit('heap', h.fn, { x: p.x, y: p.y }, 18, 23, { event: h });
        },
      });
    }
    for (const f of this.faults) {
      const p = worldPoint(f);
      objects.push({
        depth: f.u + f.v + 0.4,
        draw: () => {
          this.sprite(
            this.clip(
              f.kind === 'uaf' ? 'zombie-idle' : 'ghost-idle',
              now - f.born,
            ),
            p.x,
            p.y,
            30,
          );
          this.hit('error', f.fn, p, 24, 28, { event: f });
        },
      });
    }
    objects.sort((a, b) => a.depth - b.depth).forEach((o) => o.draw());
    this.positionControls(W, H);
    c.setTransform(1, 0, 0, 1, 0, 0);
    this.positionNames(W, H);
  }
}

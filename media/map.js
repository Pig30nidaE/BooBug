/* Coordinates are in native world pixels. Only sprites from the Pixelbolt atlas
   represent game objects. Labels and selection marks are UI overlays. */
class DungeonMap {
  constructor(canvas, select) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.image = new Image();
    this.image.src = document.body.dataset.sheet;
    this.rooms = [];
    this.actors = new Map();
    this.heap = new Map();
    this.faults = [];
    this.reduce = matchMedia('(prefers-reduced-motion: reduce)');
    canvas.onclick = (e) => {
      const bounds = canvas.getBoundingClientRect();
      const x = ((e.clientX - bounds.left) * canvas.width) / bounds.width,
        y = ((e.clientY - bounds.top) * canvas.height) / bounds.height;
      const hit = this.rooms.find(
        (r) =>
          x >= r.x - 4 && x <= r.x + 136 && y >= r.y - 20 && y <= r.y + 120,
      );
      if (hit) select(hit.name);
    };
    let last = -100;
    const tick = (t) => {
      if (
        !document.hidden &&
        this.atlas &&
        this.image.naturalWidth &&
        t - last >= 65
      ) {
        this.draw(t);
        last = t;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  setModel(model, selected) {
    this.selected = selected;
    this.rooms = model.rooms.map((room, i) => ({
      ...room,
      x: i % 2 ? 269 : 37,
      y: 64 + Math.floor(i / 2) * 172 + (i % 2) * 20,
    }));
    this.canvas.height = Math.max(
      224,
      Math.ceil(this.rooms.length / 2) * 172 + 52,
    );
  }
  clear() {
    this.actors.clear();
    this.heap.clear();
    this.faults = [];
  }
  event(e, now = performance.now()) {
    if (!this.rooms.some((r) => r.name === e.fn)) return;
    let actor = this.actors.get(e.thread);
    if (!actor) {
      actor = {
        id: e.thread,
        fn: e.fn,
        birth: now,
        last: now,
        stack: [],
        steps: 0,
      };
      this.actors.set(e.thread, actor);
    }
    actor.last = now;
    actor.fn = e.fn;
    if (e.kind === 'enter') {
      actor.stack.push(e.fn);
      delete actor.exit;
    }
    if (e.kind === 'execute') actor.steps++;
    if (e.kind === 'exit') {
      actor.stack.pop();
      if (actor.stack.length) actor.fn = actor.stack.at(-1);
      else actor.exit = now;
    }
    if (e.kind === 'alloc') this.heap.set(e.ptr, { ...e, birth: now });
    if (e.kind === 'free') {
      const ghost = this.heap.get(e.ptr);
      if (ghost) ghost.exit = now;
    }
    if (e.kind === 'uaf') this.faults.push({ ...e, birth: now });
  }
  sprite(name, x, y, w = 22, h = w, ctx = this.ctx) {
    const box = this.atlas?.frames[name]?.frame;
    if (box)
      ctx.drawImage(
        this.image,
        box.x,
        box.y,
        box.w,
        box.h,
        Math.round(x),
        Math.round(y),
        w,
        h,
      );
  }
  animation(name, time) {
    const anim = this.atlas.animations[name];
    let pos = anim.loop
      ? time % anim.duration
      : Math.min(time, anim.duration - 1);
    for (const f of anim.frames) {
      pos -= this.atlas.frames[f].duration;
      if (pos < 0) return f;
    }
    return anim.frames.at(-1);
  }
  draw(t) {
    const ctx = this.ctx,
      w = this.canvas.width,
      h = this.canvas.height;
    const time = this.reduce.matches ? 0 : t;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#191724';
    ctx.fillRect(0, 0, w, h);
    const sky = ctx.createLinearGradient(0, 0, 0, 185);
    sky.addColorStop(0, '#342840');
    sky.addColorStop(0.6, '#272234');
    sky.addColorStop(1, '#191724');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 52; i++)
      this.sprite('mote', (i * 89) % w, (i * 59 + 9) % h, 8 + (i % 3) * 3);
    this.sprite('moon', 335, 1, 46);
    ctx.globalAlpha = 0.32;
    for (let i = 0; i < 23; i++)
      this.sprite('pine', i * 21 - 11, 26 + ((i * 37) % 20), 32 + (i % 3) * 8);
    ctx.globalAlpha = 1;
    for (let i = 0; i < 18; i++) {
      const x = (i * 73 + 3) % w,
        y = 90 + ((i * 61) % (h - 115));
      if (
        !this.rooms.some(
          (r) => x > r.x - 44 && x < r.x + 145 && y > r.y - 28 && y < r.y + 90,
        )
      )
        this.sprite(i % 4 === 0 ? 'tree' : 'pine', x, y, i % 4 === 0 ? 35 : 29);
    }
    for (const room of this.rooms) {
      for (const fn of room.calls) {
        const target = this.rooms.find((r) => r.name === fn);
        if (!target || target === room) continue;
        const a = room.x + 66,
          b = target.x + 66,
          ay = room.y + 38,
          by = target.y + 38,
          mid = (a + b) / 2;
        const horizontal = (x1, x2, y) => {
          for (let x = Math.min(x1, x2); x < Math.max(x1, x2); x += 14)
            this.sprite('path', x, y - 14, 16, 28);
        };
        horizontal(a, mid, ay);
        horizontal(mid, b, by);
        for (let y = Math.min(ay, by); y <= Math.max(ay, by); y += 5)
          this.sprite('path', mid - 6, y - 8, 12, 18);
      }
    }
    if (!this.rooms.length) {
      ctx.font = '11px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#d1bdcd';
      ctx.fillText('No function definitions', w / 2, 110);
    }
    for (const r of this.rooms) this.drawRoom(r, t, time);
    for (const icon of document.querySelectorAll('canvas.icon')) {
      if (icon.dataset.drawn) continue;
      this.sprite(icon.dataset.icon, 0, 0, 32, 32, icon.getContext('2d'));
      icon.dataset.drawn = 'yes';
    }
  }
  drawRoom(r, t, time) {
    const x = r.x,
      y = r.y,
      ctx = this.ctx,
      main = r.name === 'main';
    for (let row = 0; row < 4; row++)
      for (let col = 0; col < 6; col++)
        this.sprite(
          'floor' + ((row * 7 + col * 3) % 4),
          x + col * 22,
          y + row * 22,
        );
    for (let i = 0; i < 6; i++) {
      this.sprite('ledge', x + i * 22, y + 86, 22, 19);
      this.sprite('wall', x + i * 22, y - 8, 22, 20);
    }
    this.sprite(
      main ? 'spire' : 'keep',
      x - 6,
      y - (main ? 24 : 15),
      main ? 38 : 29,
    );
    this.sprite(
      main ? 'spire' : 'keep',
      x + 109,
      y - (main ? 24 : 15),
      main ? 38 : 29,
    );
    this.sprite('door', x + 51, y - 14, 30);
    if (main) this.sprite('banner', x + 27, y - 9, 24);
    else this.sprite('grave', x + 89, y - 3, 22);
    const flame = this.animation('burn', time);
    this.sprite(flame, x + 37, y - 10, 21);
    this.sprite(flame, x + 76, y - 10, 21);
    for (let i = 0; i < Math.min(5, r.branches.length); i++)
      this.sprite('fork', x + 12 + i * 23, y + 58, 20);
    for (let i = 0; i < Math.min(6, r.variables.length); i++)
      this.sprite(r.variables[i].sprite, x + 3 + i * 21, y + 68, 22);
    const members = [...this.actors.values()].filter(
      (a) => a.fn === r.name && (!a.exit || t - a.exit < 400),
    );
    members.forEach((a, i) => {
      const col = i % 4,
        row = Math.floor(i / 4),
        walking = !this.reduce.matches && t - a.last < 340;
      const ax = x + 8 + col * 28,
        ay = y + 13 + (row % 2) * 15;
      const pose = a.exit
        ? 'disappear'
        : t - a.birth < 400
          ? 'spawn'
          : walking
            ? 'walk'
            : 'idle';
      const elapsed = a.exit
        ? t - a.exit
        : pose === 'spawn'
          ? t - a.birth
          : time + a.id * 73;
      this.sprite(this.animation('thread-' + pose, elapsed), ax, ay, 24);
      this.badge('T' + a.id, ax + 12, ay + 29, '#ffcb90');
    });
    const ghosts = [...this.heap.values()].filter(
      (g) => g.fn === r.name && (!g.exit || t - g.exit < 400),
    );
    ghosts.forEach((g, i) => {
      const gx = x + 13 + (i % 5) * 23,
        gy = y + 46 + (Math.floor(i / 5) % 2) * 7;
      const sources = r.variables.filter((v) => v.allocationLine === g.line);
      const origin =
        sources.length === 1 ? r.variables.indexOf(sources[0]) : -1;
      if (origin >= 0 && origin < 6) {
        const dest = x + 13 + origin * 21;
        ctx.strokeStyle = '#80c2ba';
        ctx.setLineDash([1, 2]);
        ctx.beginPath();
        ctx.moveTo(dest, y + 79);
        ctx.lineTo(gx + 11, gy + 10);
        ctx.stroke();
        ctx.setLineDash([]);
        this.sprite('rune', (dest + gx) / 2, gy + 7, 12);
      }
      const pose = g.exit
        ? 'disappear'
        : t - g.birth < 400
          ? 'spawn'
          : t - g.birth < 880
            ? 'walk'
            : 'idle';
      this.sprite(
        this.animation(
          'ghost-' + pose,
          g.exit ? t - g.exit : pose === 'spawn' ? t - g.birth : time + i * 40,
        ),
        gx,
        gy,
        23,
      );
    });
    const fault = this.faults.findLast((f) => f.fn === r.name);
    if (fault) {
      const age = t - fault.birth;
      const phase =
        age < 400
          ? 'spawn'
          : age < 950
            ? 'walk'
            : age < 3300
              ? 'idle'
              : 'disappear';
      if (age < 3700)
        this.sprite(
          this.animation(
            'zombie-' + phase,
            phase === 'disappear' ? age - 3300 : age,
          ),
          x + 87,
          y + 23,
          32,
        );
      else this.sprite('grave', x + 87, y + 23, 32);
    }
    if (r.name === this.selected) {
      ctx.fillStyle = '#edbb82';
      for (const [cx, cy, dx, dy] of [
        [x - 3, y - 3, 1, 1],
        [x + 134, y - 3, -1, 1],
        [x - 3, y + 88, 1, -1],
        [x + 134, y + 88, -1, -1],
      ]) {
        ctx.fillRect(cx, cy, dx * 6, 1);
        ctx.fillRect(cx, cy, 1, dy * 6);
      }
    }
    this.badge(
      r.name + '()',
      x + 66,
      y + 111,
      r.name === this.selected ? '#ffcb90' : '#d7c5e5',
      10,
    );
  }
  badge(label, x, y, color, size = 7) {
    const c = this.ctx;
    c.font = 'bold ' + size + 'px monospace';
    c.textAlign = 'center';
    const width = c.measureText(label).width + 8;
    c.fillStyle = '#201a29';
    c.fillRect(x - width / 2, y - size, width, size + 3);
    c.fillStyle = color;
    c.fillText(label, x, y);
  }
}

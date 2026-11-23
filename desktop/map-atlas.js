import { inlay } from './room-design.js';
// Project the same room centers at all three scales. Only the drawing changes.
const project = ({ u, v }) => ({ x: (u - v) * 16, y: (u + v) * 8 });
const labelOf = (r) => r.label || r.name;
const collides = (a, b) =>
  a.x < b.x + b.w + 3 &&
  b.x < a.x + a.w + 3 &&
  a.y < b.y + b.h + 2 &&
  b.y < a.y + a.h + 2;
const inks = ['#d7a575', '#97bcae', '#c8a4c8', '#a8b8d6', '#c4bd8a'];

export class AtlasView {
  constructor(map) {
    this.map = map;
    this.shown = new Set();
    this.districtPins = [];
    this.captions = new Map();
    this.miniatures = new Map();
  }
  reset() {
    for (const pin of this.districtPins) pin.remove();
    this.districtPins = [];
    this.captions.clear();
    this.shown.clear();
    this.expanded = null;
    this.lastState = null;
    const map = this.map;
    for (const [i, g] of (map.plan?.groups || []).entries()) {
      const pin = document.createElement('button');
      pin.className = 'district-pin';
      pin.dataset.district = String(i);
      pin.hidden = true;
      pin.style.setProperty('--district-ink', inks[i % inks.length]);
      const title = document.createElement('strong'),
        count = document.createElement('small');
      title.textContent =
        g.part && g.leaders.length ? labelOf(g.leaders[0]) : g.title;
      count.textContent = (g.part ? g.title + ' · ' : '') + g.count + ' fn';
      pin.append(title, count);
      pin.title = g.file + ' · ' + count.textContent;
      pin.onclick = () => {
        map.focusDistrict(i);
        map.actions.district?.(i);
      };
      map.canvas.after(pin);
      this.districtPins.push(pin);
    }
  }
  update(level) {
    const map = this.map,
      groups = map.plan?.groups;
    let index = map.district;
    if (groups && index == null && level !== 'overview') {
      let best = Infinity;
      groups.forEach((g, i) => {
        const p = project(g.center),
          d = Math.hypot(p.x - map.camera.x, p.y - map.camera.y);
        if (d < best) {
          best = d;
          index = i;
        }
      });
    }
    this.expanded = index;
    const state = [
      level,
      index,
      map.selected,
      map.location?.fn,
      map.location?.mode,
    ].join('|');
    if (this.lastState !== state) {
      this.lastState = state;
      map.actions.view?.(level, index);
    }
  }

  // Reserve screen-space rectangles in priority order. Measure only when text changes.
  place(items) {
    const { canvas, ctx } = this.map,
      W = canvas.width,
      H = canvas.height,
      occupied = [],
      shown = new Set();
    const scene = canvas.getBoundingClientRect();
    for (const el of canvas.parentNode.querySelectorAll(
      '#mapNav:not([hidden]),.map-location',
    )) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height)
        occupied.push({
          x: r.left - scene.left,
          y: r.top - scene.top,
          w: r.width,
          h: r.height,
        });
    }
    for (const item of items.sort((a, b) => b.priority - a.priority)) {
      const { pin, x, y } = item;
      if (x < 0 || x > W || y < 0 || y > H) continue;
      const district = pin.classList.contains('district-pin');
      const caption = pin.textContent;
      const key = (district ? 'group:' : 'room:') + caption;
      let width = this.captions.get(key);
      if (width === undefined) {
        ctx.font = district
          ? '600 12px Menlo,monospace'
          : '600 11px Menlo,monospace';
        width = district
          ? Math.max(
              88,
              ctx.measureText(pin.firstChild.textContent).width + 22,
              ctx.measureText(pin.lastChild.textContent).width + 16,
            )
          : ctx.measureText(caption).width + 36;
        this.captions.set(key, width);
      }
      const w = Math.min(W - 8, width),
        h = district ? 35 : 21;
      if (w <= 0 || H < h + 4) continue;
      // In a narrow editor column several room centers can share one label width.
      // Try adjacent lanes before suppressing a label, and draw a leader when it moves.
      const rows = this.map.plan ? [0, 1, -1] : [0, 1, -1, 2, -2, 3, -3, 4, -4];
      let spot;
      for (const row of rows) {
        for (const column of [0, -0.5, 0.5]) {
          const rect = {
            x: Math.max(4, Math.min(W - w - 4, x - w / 2 + column * w)),
            y: Math.max(3, Math.min(H - h - 3, y - h / 2 + row * (h + 3))),
            w,
            h,
          };
          if (!occupied.some((r) => collides(rect, r))) {
            spot = rect;
            break;
          }
        }
        if (spot) break;
      }
      if (!spot) continue;
      occupied.push(spot);
      const cx = spot.x + w / 2,
        cy = spot.y + h / 2;
      if (Math.abs(cx - x) > 8 || Math.abs(cy - y) > h) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(cx, cy);
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#b4a1b099';
        ctx.stroke();
      }
      pin.style.left = cx + 'px';
      pin.style.top = cy + 'px';
      pin.hidden = false;
      shown.add(pin);
    }
    for (const pin of this.shown) if (!shown.has(pin)) pin.hidden = true;
    this.shown = shown;
  }
  miniature(room) {
    const { map } = this,
      { design } = room;
    const key = design.key + design.mirrored;
    if (this.miniatures.has(key)) return this.miniatures.get(key);
    const tile = document.createElement('canvas');
    tile.width = 232;
    tile.height = 152;
    const c = tile.getContext('2d');
    c.imageSmoothingEnabled = false;
    const stamp = (name, x, y, size = 32) => {
      const f = map.atlas.frames[name]?.frame;
      if (f)
        c.drawImage(
          map.image,
          f.x,
          f.y,
          f.w,
          f.h,
          x - size / 2,
          y - size,
          size,
          size,
        );
    };
    const walls = [];
    for (let depth = 0; depth <= 12; depth++)
      for (let u = 0; u <= 6; u++) {
        const v = depth - u;
        if (v < 0 || v > 6) continue;
        const t = map.tiles.get(room.u + u + ',' + (room.v + v));
        if (t?.room !== room) continue;
        const x = 116 + (u - v) * 16,
          y = 42 + depth * 8;
        const paving = design.key === 'hall' ? 'oxbloodRunner' : design.key === 'water' ? 'cryptWater' : 'ritualSlate';
        stamp(inlay(design.pattern, u, v) ? paving : 'isoFloor' + ((u + v) % 4), x, y + 16);
        for (const [du, dv] of t.sides) {
          const side =
            du < 0
              ? 'isoWallleft'
              : dv < 0
                ? 'isoWallright'
                : du > 0
                  ? 'isoRimright'
                  : 'isoRimleft';
          walls.push([side, x, y + (du + dv < 0 ? 8 : 16), 32]);
        }
        if (u === 1 && v === 2)
          walls.push([map.clip(design.landmark, 0), x, y + 6, 50]);
        if (u === 5 && v === 2)
          walls.push([map.clip(design.right, 0), x, y + 5, 32]);
        if (u === 0 && v === 3)
          walls.push([map.clip('emberPost', 0), x, y + 7, 34]);
      }
    for (const args of walls) stamp(...args);
    this.miniatures.set(key, tile);
    return tile;
  }
  draw(level) {
    const map = this.map,
      { ctx: c, plan } = map,
      z = map.camera.zoom;
    const centers = plan.groups.map((g) => map.screen(project(g.center)));
    const pins = [];
    const focused = map.location?.fn,
      selected = map.selected;
    const point = (id) => map.screen(project(map.rooms.get(id).center));
    function line(a, b, ink, width) {
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.strokeStyle = ink;
      c.lineWidth = width;
      c.stroke();
    }
    // Draw only the strongest inter-district calls. The inspector lists the full membership.
    for (const e of plan.edges.slice(0, plan.groups.length * 2)) {
      line(
        centers[e.a],
        centers[e.b],
        '#bda58c99',
        Math.min(3, 0.8 + Math.log2(1 + e.weight) * 0.45),
      );
    }
    plan.groups.forEach((g, i) => {
      const center = centers[i],
        expanded = level === 'district' && i === this.expanded;
      if (
        center.x < -600 * z ||
        center.y < -400 * z ||
        center.x > map.canvas.width + 600 * z ||
        center.y > map.canvas.height + 400 * z
      )
        return;
      if (!expanded) {
        const representative = map.rooms.get((g.leaders[0] || g.rooms[0]).name);
        const preview = this.miniature(representative);
        const scale = Math.max(0.16, Math.min(0.82, z * 1.9));
        c.drawImage(
          preview,
          Math.round(center.x - (preview.width * scale) / 2),
          Math.round(center.y - preview.height * scale * 0.7),
          preview.width * scale,
          preview.height * scale,
        );
        const pin = this.districtPins[i];
        pins.push({
          pin,
          x: center.x,
          y: center.y + preview.height * scale * 0.3 + 12,
          priority: 5,
        });
        const w = preview.width * scale,
          h = preview.height * scale;
        map.hits.push({
          type: 'district',
          district: i,
          x: center.x - w / 2,
          y: center.y - 0.7 * h,
          w,
          h,
        });
        for (const [id, priority] of [
          [focused, 9],
          [selected, 8],
        ]) {
          if (
            plan.membership.get(id) !== i ||
            (priority === 8 && id === focused)
          )
            continue;
          const label = map.labels.get(id);
          if (id === focused) label.dataset.location = map.location.mode;
          else delete label.dataset.location;
          label.dataset.selected = String(id === selected);
          pins.push({
            pin: label,
            x: center.x,
            y:
              center.y -
              h * 0.62 -
              (id !== focused && plan.membership.get(focused) === i ? 23 : 0),
            priority,
          });
        }
        return;
      }
      const leaders = new Set(g.leaders.slice(0, 3).map((r) => r.name));
      for (const r of g.rooms)
        for (const to of new Set(r.calls)) {
          if (
            plan.membership.get(to) === i &&
            (leaders.has(r.name) || leaders.has(to))
          )
            line(point(r.name), point(to), '#e2b98a', 2);
        }
      const ordered = g.rooms
        .map((r) => map.rooms.get(r.name))
        .sort((a, b) => a.u + a.v - b.u - b.v);
      for (const r of ordered) {
        const p = point(r.name),
          active = r.name === focused,
          picked = r.name === selected;
        const ink = active
          ? map.location.mode === 'paused'
            ? '#ffda88'
            : '#ddc3f8'
          : picked
            ? '#ffe0ad'
            : inks[i % inks.length];
        const w = 84 * z,
          h = w / 2;
        c.beginPath();
        c.moveTo(p.x, p.y - h);
        c.lineTo(p.x + w, p.y);
        c.lineTo(p.x, p.y + h);
        c.lineTo(p.x - w, p.y);
        c.closePath();
        c.fillStyle = '#362b37';
        c.fill();
        c.strokeStyle = ink;
        c.lineWidth = active || picked ? 2 : 1;
        c.stroke();
        const miniature = this.miniature(r);
        c.drawImage(miniature, p.x - w, p.y - h * 1.65, w * 2, h * 2.65);
        if (active || picked || leaders.has(r.name)) {
          const pin = map.labels.get(r.name);
          if (active) pin.dataset.location = map.location.mode;
          else delete pin.dataset.location;
          pin.dataset.selected = String(picked);
          pins.push({
            pin,
            x: p.x,
            y: p.y - h - 9,
            priority: active ? 9 : picked ? 8 : 3,
          });
        }
      }
      for (const r of ordered) {
        const p = point(r.name);
        map.hits.push({
          type: 'atlas-room',
          fn: r.name,
          x: p.x - 65 * z,
          y: p.y - 34 * z,
          w: 130 * z,
          h: 68 * z,
        });
      }
    });
    this.place(pins);
  }
}

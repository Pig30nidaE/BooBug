// Short-lived render state. Debugger and replay state live in the dungeon.
const styles = {
  declare: { ink: '#ffd786', light: '#fff4cf', length: 880 },
  alloc: { ink: '#83e6c3', light: '#e7fff4', length: 940 },
  free: { ink: '#c9a5fa', light: '#f4e7ff', length: 780 },
};

const project = ({ u, v }) => ({ x: (u - v) * 16, y: (u + v) * 8 });

export class TraceEffects {
  constructor() {
    this.active = new Map();
  }

  show(kind, room, now, { text, sprite, tile = room.center, heap, thread }) {
    // A tight allocation loop can deliver hundreds of events before one paint.
    // Keep the latest observation per room, thread and kind. Keep alloc and free distinct.
    const key = JSON.stringify([room.name, thread, kind, kind === 'declare' ? text : null]);
    this.active.delete(key);
    this.active.set(key, { kind, fn: room.name, now, text, sprite, tile, heap });
    if (this.active.size > 12) this.active.delete(this.active.keys().next().value);
  }

  draw(map, now, reduced) {
    if (!this.active.size) return;
    const c = map.ctx;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.font = 'bold 11px Menlo, monospace';
    c.textBaseline = 'middle';
    const plates = [];
    for (const [key, fx] of this.active) {
      const t = Math.max(0, now - fx.now) / styles[fx.kind].length;
      if (t >= 1) {
        this.active.delete(key);
        continue;
      }
      const room = map.rooms.get(fx.fn);
      if (!room) continue;
      let tile = fx.tile;
      if (map.inspectingYard) {
        if (!fx.heap || fx.heap.page !== map.heapPage) continue;
        const occupant = map.plotSlots.get(fx.heap.slot);
        if (occupant && occupant.number !== fx.heap.number) continue;
        tile = fx.heap;
      } else if (map.level !== 'detail') {
        const district = map.plan.membership.get(room.name);
        tile = map.level === 'overview' || district !== map.atlasView.expanded
          ? map.plan.groups[district].center : room.center;
      }
      const { x, y } = map.screen(project(tile));
      if (x < 0 || y < 0 || x > map.canvas.width || y > map.canvas.height) continue;
      const size = Math.max(0.85, Math.min(1.8, map.camera.zoom));
      c.save();
      c.globalAlpha = reduced ? 1 : Math.min(1, (1 - t) / 0.22);
      c.translate(Math.round(x), Math.round(y));
      c.scale(size, size);
      drawSpell(map, fx, reduced ? 0.45 : t, map.inspectingYard);
      c.restore();
      plates.push({ x, y: y - 36 * size, fx, alpha: reduced ? 1 : Math.min(1, (1 - t) / 0.22) });
    }
    // Draw the newest caption first and keep nearby casts in separate rows.
    const placed = [];
    for (const { x, y, fx, alpha } of plates.reverse()) {
      const width = Math.ceil(c.measureText(fx.text).width) + 14;
      const left = Math.max(2, Math.min(map.canvas.width - width - 2, Math.round(x - width / 2)));
      const top = Math.max(2, Math.round(y) - 16);
      for (const dy of [0, -18, 18]) {
        const row = top + dy;
        if (row < 1 || row + 16 > map.canvas.height) continue;
        if (placed.some(p => Math.abs(p.y - row) < 17 && p.x < left + width && p.end > left)) continue;
        placed.push({ x: left, end: left + width, y: row });
        c.globalAlpha = alpha;
        c.fillStyle = '#201927';
        c.fillRect(left, row, width, 16);
        c.fillStyle = styles[fx.kind].ink;
        c.fillRect(left, row + 2, 2, 12);
        c.fillText(fx.text, left + 7, row + 8);
        break;
      }
    }
    c.restore();
  }
}

function drawSpell(map, fx, t, inYard) {
  const c = map.ctx;
  const { ink, light } = styles[fx.kind];
  const rise = 1 - (1 - t) ** 3;
  const closing = fx.kind === 'free';
  const spread = closing ? 1 - t * t : rise;
  const radius = 5 + 11 * spread;
  c.lineWidth = 1.5;
  c.strokeStyle = ink;
  c.fillStyle = '#24182c';
  c.beginPath();
  c.moveTo(-radius, 2);
  c.lineTo(0, 2 - radius / 2);
  c.lineTo(radius, 2);
  c.lineTo(0, 2 + radius / 2);
  c.closePath();
  c.fill();
  c.stroke();

  if (fx.kind === 'declare') {
    // A page lifts off the lectern, then its gold corners settle into place.
    const height = 6 + 11 * rise;
    map.sprite(fx.sprite, 0, -height, 16);
    c.fillStyle = light;
    for (const side of [-1, 1]) {
      const x = Math.round(side * (6 + 4 * rise));
      c.fillRect(x, -height - 6, 2, 5);
      c.fillRect(x - (side > 0 ? 2 : 0), -height - 6, 4, 2);
    }
    return;
  }

  // Mint wisps spiral out to summon a ghost. Violet wisps fold back into the seal.
  for (let i = 0; i < 4; i++) {
    const angle = i * Math.PI / 2 + spread * 1.4;
    const x = Math.round(Math.cos(angle) * radius);
    const y = Math.round(Math.sin(angle) * radius * 0.48 - 13 * spread);
    c.fillStyle = ink;
    c.fillRect(x - 2, y - 2, 4, 4);
    c.fillStyle = light;
    c.fillRect(x - 1, y - 2, 2, 2);
  }
  if (!inYard) {
    // In the yard the plot already has its own ghost.
    const size = closing ? 19 - 12 * t * t : 10 + 10 * rise;
    const ghost = map.clip(closing ? 'ghost-disappear' : 'ghost-spawn', t * 350);
    map.sprite(ghost, 0, 2 - 12 * spread, size);
  }
}

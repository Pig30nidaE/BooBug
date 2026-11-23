const project = ({u, v}) => ({x: (u - v) * 16, y: (u + v) * 8});
const layouts = new WeakMap();

// Cache tile paths per layout. The same doors and passability rules drive the actors.
function tilesBetween(map, from, to) {
  let paths = layouts.get(map.rooms);
  if (!paths) layouts.set(map.rooms, paths = new Map());
  const key = from.name + '\0' + to.name;
  if (!paths.has(key)) {
    const walker = {...from.center, path: []};
    map.walk(walker, to.center);
    if (paths.size >= 96) paths.delete(paths.keys().next().value);
    paths.set(key, walker.path.length ? [from.center, ...walker.path] : []);
  }
  return paths.get(key);
}

function anchor(map, room) {
  const district = map.plan?.membership.get(room.name);
  const collapsed = map.level === 'overview' ||
    (map.level === 'district' && map.atlasView.expanded !== district);
  return collapsed && district != null ? map.plan.groups[district].center : room.center;
}

export function drawCallRoute(map, now) {
  const move = map.callTransition;
  if (!move?.from || !move.to || map.inspectingYard) return;
  const from = map.rooms.get(move.from), to = map.rooms.get(move.to);
  if (!from || !to) return;
  const c = map.ctx, detail = map.level === 'detail';
  const returning = move.kind === 'return';
  const ink = returning ? '#89e4d1' : '#ffcf85';
  const a = anchor(map, from), b = anchor(map, to);
  const reduced = map.motionPreference.matches || document.body.dataset.reducedMotion === 'true';
  const points = (detail && from !== to ? tilesBetween(map, from, to) : [a, b])
    .map(p => map.screen(project(p)));
  if (!points.length) return;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.lineJoin = 'round';
  c.strokeStyle = ink;
  c.fillStyle = ink;
  const mark = points.at(-1);
  if (from === to) {
    // Stacked floor rings share one room. Arrows distinguish entering from unwinding.
    const radius = detail ? Math.max(11, Math.min(32, map.camera.zoom * 13)) : 13;
    c.lineWidth = 2;
    for (let i = 0; i < Math.min(move.depth, 4); i++) {
      c.globalAlpha = 1 - i * .13;
      c.beginPath();
      c.ellipse(mark.x, mark.y - 2 - i * 4, radius, radius * .48, 0, .45, Math.PI * 2 - .28);
      c.stroke();
    }
    c.globalAlpha = 1;
    const y = mark.y - 2 - (Math.min(move.depth,4) - 1) * 4;
    const sign = returning ? 1 : -1;
    c.beginPath(); c.moveTo(mark.x + radius, y + sign * 6);
    c.lineTo(mark.x + radius - 4, y - sign * 2); c.lineTo(mark.x + radius + 4, y - sign * 2);
    c.closePath(); c.fill();
  } else if (a.u !== b.u || a.v !== b.v) {
    c.beginPath();
    points.forEach((p,i) => i ? c.lineTo(p.x,p.y) : c.moveTo(p.x,p.y));
    c.strokeStyle = '#201422'; c.lineWidth = 4.8; c.stroke();
    c.strokeStyle = ink; c.lineWidth = 2;
    if (returning) c.setLineDash([6, 3]);
    c.stroke(); c.setLineDash([]);
    // Directional embers advance along the route; its arrowheads remain legible at rest.
    let offset = reduced || !map.callRouteMoving ? 14 : 8 + now / 85 % 32;
    for (let i = 1; i < points.length; i++) {
      const p = points[i-1], q = points[i];
      const dx = q.x - p.x, dy = q.y - p.y, length = Math.hypot(dx,dy);
      if (!length) continue;
      const ux = dx / length, uy = dy / length;
      while (offset <= length) {
        const x = p.x + ux * offset, y = p.y + uy * offset;
        c.beginPath(); c.moveTo(x+ux*4,y+uy*4);
        c.lineTo(x-ux*3-uy*3,y-uy*3+ux*3); c.lineTo(x-ux*3+uy*3,y-uy*3-ux*3);
        c.closePath(); c.fill();
        offset += 32;
      }
      offset -= length;
    }
  }
  c.restore();
}

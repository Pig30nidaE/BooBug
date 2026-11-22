import { arrange, weightedCalls } from './room-layout.js';

// Room footprints are 7 × 7. Two clear lanes between slots carry all door routes.
const pitch = 9;
const capacity = 12;
export const clusteredAt = 24;
const directory = (file) => file.slice(0, file.lastIndexOf('/'));
const byName = (a, b) => a.name.localeCompare(b.name);

function communities(rooms, links) {
  const files = new Map(),
    groups = [];
  for (const r of rooms) {
    const file = r.file || '';
    if (!files.has(file)) files.set(file, []);
    files.get(file).push(r);
  }
  const rank = new Map(
    [...links].map(([id, neighbors]) => [
      id,
      [...neighbors.values()].reduce((a, b) => a + b, 0),
    ]),
  );
  for (const [file, members] of files) {
    const pending = new Set(members);
    const count = Math.ceil(members.length / capacity);
    for (let n = 0; n < count; n++) {
      const size = Math.ceil(pending.size / (count - n));
      const chosen = [],
        affinity = new Map();
      while (chosen.length < size) {
        let best,
          score = -Infinity;
        for (const r of pending) {
          const value =
            (r.label === 'main' ? 1e8 : 0) +
            (affinity.get(r.name) || 0) * 100 +
            Math.min(rank.get(r.name), 50);
          if (value > score) {
            score = value;
            best = r;
          }
        }
        chosen.push(best);
        pending.delete(best);
        for (const [to, weight] of links.get(best.name))
          affinity.set(to, (affinity.get(to) || 0) + weight);
      }
      const basename = file.split('/').pop() || 'Functions';
      groups.push({
        file,
        title: basename,
        part: count > 1 ? n + 1 : 0,
        rooms: chosen,
      });
    }
  }
  // Tiny sibling files share a district when they belong to the same module.
  const packed = [];
  for (const g of groups) {
    const sibling =
      g.rooms.length <= 3 &&
      packed.find(
        (p) =>
          p.small &&
          p.rooms.length + g.rooms.length <= capacity &&
          directory(p.file) === directory(g.file),
      );
    if (sibling) {
      sibling.rooms.push(...g.rooms);
      sibling.title = directory(g.file).split('/').pop() || 'Module';
    } else packed.push({ ...g, small: g.rooms.length <= 3 });
  }
  return packed;
}

const distance = (a, b) => Math.abs(a.u - b.u) + Math.abs(a.v - b.v);
function crosses(a, b, c, d) {
  const side = (a, b, p) =>
    Math.sign((b.u - a.u) * (p.v - a.v) - (b.v - a.v) * (p.u - a.u));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

export function planDistricts(
  rooms,
  aspect,
  previous = new Map(),
  observed = new Map(),
  existing,
) {
  const links = weightedCalls(rooms, observed);
  // Keep source communities intact when optimizing a recording.
  const groups = existing
    ? existing.groups.map((g) => ({ ...g, rooms: [...g.rooms] }))
    : communities(rooms, links);
  const membership = new Map();
  groups.forEach((g, i) => g.rooms.forEach((r) => membership.set(r.name, i)));
  const relations = new Map();
  for (const [id, neighbors] of links)
    for (const [to, weight] of neighbors) {
      const a = membership.get(id),
        b = membership.get(to);
      if (a >= b) continue;
      const key = a + ',' + b;
      const e = relations.get(key) || { a, b, weight: 0 };
      e.weight += weight;
      relations.set(key, e);
    }
  const edges = [...relations.values()].sort(
    (a, b) => b.weight - a.weight || a.a - b.a || a.b - b.b,
  );
  const cols = Math.max(
    1,
    Math.ceil(
      Math.sqrt((groups.length * Math.max(0.35, Math.min(3, aspect))) / 2),
    ),
  );
  const origins = groups.map((g, i) => {
    if (existing) return g.origin;
    const x = i % cols,
      y = Math.floor(i / cols);
    return { u: (x + y) * 3 * pitch, v: (y - x) * 3 * pitch };
  });
  const anchor = groups.findIndex((g) =>
    g.rooms.some((r) => r.label === 'main'),
  );
  if (!existing && anchor > 0)
    [origins[0], origins[anchor]] = [origins[anchor], origins[0]];
  function districtCost() {
    let cost = 0;
    for (const { a, b, weight } of edges)
      cost += distance(origins[a], origins[b]) * Math.sqrt(weight);
    // Only arterial connections affect crossing cost; bound work on very large graphs.
    const major = edges.slice(0, 24);
    for (let i = 0; i < major.length; i++)
      for (const f of major.slice(i + 1)) {
        const e = major[i];
        if (crosses(origins[e.a], origins[e.b], origins[f.a], origins[f.b]))
          cost += pitch * 2;
      }
    for (const [i, g] of groups.entries()) {
      const prior = previous.get(g.rooms[0].name);
      if (prior) cost += 0.5 * distance(origins[i], prior);
    }
    return cost;
  }
  if (groups.length <= 64) {
    let best = districtCost();
    for (let i = 0; i < groups.length; i++)
      for (let j = i + 1; j < groups.length; j++) {
        if (i === anchor || j === anchor) continue;
        [origins[i], origins[j]] = [origins[j], origins[i]];
        const score = districtCost();
        if (score < best) best = score;
        else [origins[i], origins[j]] = [origins[j], origins[i]];
      }
  }
  const positions = new Map();
  for (const [i, g] of groups.entries()) {
    const prior = g.rooms
      .filter((r) => previous.has(r.name))
      .sort((a, b) => {
        const p = previous.get(a.name),
          q = previous.get(b.name);
        return p.v - q.v || p.u - q.u;
      })
      .map((r) => r.name);
    const rowLength = Math.ceil(Math.sqrt(g.rooms.length));
    // Use the same square slot metric as the existing bounded local optimizer.
    const local = arrange(g.rooms, observed, prior).order;
    g.origin = origins[i];
    g.leaders = g.rooms
      .filter((r) => !r.scope)
      .sort(
        (a, b) =>
          Number(b.label === 'main') - Number(a.label === 'main') ||
          links.get(b.name).size - links.get(a.name).size ||
          byName(a, b),
      );
    g.label =
      g.title +
      (g.part && g.leaders.length
        ? ' / ' + (g.leaders[0].label || g.leaders[0].name)
        : '');
    g.count = g.leaders.length;
    local.forEach((id, k) =>
      positions.set(id, {
        u: g.origin.u + (k % rowLength) * pitch,
        v: g.origin.v + Math.floor(k / rowLength) * pitch,
      }),
    );
    const points = local.map((id) => positions.get(id));
    g.center = {
      u:
        (Math.min(...points.map((p) => p.u)) +
          Math.max(...points.map((p) => p.u))) /
          2 +
        3,
      v:
        (Math.min(...points.map((p) => p.v)) +
          Math.max(...points.map((p) => p.v))) /
          2 +
        3,
    };
  }
  function cost(pos) {
    let sum = 0;
    for (const [a, neighbors] of links)
      for (const [b, w] of neighbors)
        sum += (w * distance(pos.get(a), pos.get(b))) / (2 * pitch);
    return sum;
  }
  return {
    groups,
    edges,
    membership,
    positions,
    before: existing ? cost(previous) : null,
    after: cost(positions),
  };
}

// Long routes use clear grid lanes. Paths can share stone without crossing any other room.
export function corridor(a, b) {
  const signU = b.u >= a.u ? 1 : -1,
    signV = b.v >= a.v ? 1 : -1;
  const center = (r) => ({ u: r.u + 3, v: r.v + 3 });
  const start = center(a),
    end = center(b);
  if (
    (a.u === b.u && Math.abs(a.v - b.v) === pitch) ||
    (a.v === b.v && Math.abs(a.u - b.u) === pitch)
  ) {
    const du = Math.sign(b.u - a.u),
      dv = Math.sign(b.v - a.v);
    return [
      { u: start.u + du * 3, v: start.v + dv * 3 },
      { u: end.u - du * 3, v: end.v - dv * 3 },
    ];
  }
  const laneV = a.v + (signV > 0 ? 7 : -2),
    laneU = b.u + (signU > 0 ? -2 : 7);
  return [
    { u: start.u, v: start.v + 3 * signV },
    { u: start.u, v: laneV },
    { u: laneU, v: laneV },
    { u: laneU, v: end.v },
    { u: end.u - 3 * signU, v: end.v },
  ];
}

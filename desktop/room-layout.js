export function weightedCalls(rooms, observed = new Map()) {
  const edges = new Map(rooms.map((r) => [r.name, new Map()]));
  function edge(a, b, w) {
    if (a === b || !edges.has(a) || !edges.has(b)) return;
    for (const [from, to] of [
      [a, b],
      [b, a],
    ])
      edges.get(from).set(to, (edges.get(from).get(to) || 0) + w);
  }
  for (const r of rooms) for (const fn of new Set(r.calls)) edge(r.name, fn, 1);
  for (const [a, calls] of observed)
    for (const [b, n] of calls) edge(a, b, Math.min(4, Math.log2(1 + n)));
  return edges;
}

// Assign functions to fixed-size grid slots. Main keeps the entrance slot.
export function arrange(rooms, observed = new Map(), previous = []) {
  const byName = new Map(rooms.map((r) => [r.name, r]));
  const order = [
    ...previous.filter((n) => byName.has(n)),
    ...rooms.map((r) => r.name).filter((n) => !previous.includes(n)),
  ];
  const main = rooms.find((r) => (r.label || r.name) === 'main');
  if (main) {
    order.splice(order.indexOf(main.name), 1);
    order.unshift(main.name);
  }
  const cols = Math.max(2, Math.ceil(Math.sqrt(order.length)));
  const edges = weightedCalls(rooms, observed);
  const pos = new Map(order.map((n, i) => [n, i]));
  const distance = (i, j) =>
    Math.abs((i % cols) - (j % cols)) +
    Math.abs(Math.floor(i / cols) - Math.floor(j / cols));
  const cost = (name, i) =>
    [...edges.get(name)].reduce(
      (sum, [n, w]) => sum + w * distance(i, pos.get(n)),
      0,
    );
  const score = () => order.reduce((sum, n, i) => sum + cost(n, i) / 2, 0);
  const before = score(),
    original = order.slice();
  // Bounded local swaps, with a small preference for keeping existing neighbors.
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (let i = main ? 1 : 0; i < order.length; i++) {
      let best = i,
        saving = previous.length ? 0.5 : 0.001;
      for (let j = i + 1; j < Math.min(order.length, i + 48); j++) {
        const a = order[i],
          b = order[j],
          old = cost(a, i) + cost(b, j);
        pos.set(a, j);
        pos.set(b, i);
        const gain = old - cost(a, j) - cost(b, i);
        pos.set(a, i);
        pos.set(b, j);
        if (gain > saving) {
          saving = gain;
          best = j;
        }
      }
      if (best !== i) {
        const other = order[best];
        order[best] = order[i];
        order[i] = other;
        pos.set(other, i);
        pos.set(order[best], best);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const after = score(),
    keep = previous.length && before - after < Math.max(0.5, before * 0.025);
  return {
    order: keep ? original : order,
    before,
    after: keep ? before : after,
  };
}

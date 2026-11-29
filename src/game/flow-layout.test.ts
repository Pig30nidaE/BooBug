import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { type FlowNode, parseFlow } from './code-flow.ts';
import { DOOR, type Edge, type FlowLayout, layoutFlow, routeOnEdges } from './flow-layout.ts';

const layout = (src: string) => layoutFlow(parseFlow(src.split('\n')));
const at = (l: FlowLayout, line: number) => {
  const n = l.placed.find((p) => p.node.line === line);
  assert.ok(n, `no station on line ${line}`);
  return n;
};

// Every stand is reachable from the door walking only with the flow.
function reachable(edges: readonly Edge[], from: { x: number; z: number }) {
  const key = (q: { x: number; z: number }) => `${Math.round(q.x * 100)},${Math.round(q.z * 100)}`;
  const next = new Map<string, string[]>();
  for (const e of edges) next.set(key(e.a), [...(next.get(key(e.a)) ?? []), key(e.b)]);
  const seen = new Set([key(from)]);
  const todo = [key(from)];
  while (todo.length > 0) {
    for (const k of next.get(todo.pop() as string) ?? []) {
      if (!seen.has(k)) {
        seen.add(k);
        todo.push(k);
      }
    }
  }
  return (q: { x: number; z: number }) => seen.has(key(q));
}

const MAIN = `int main() {
  int total = fill(3);
  int lost = malloc(32);
  if (total > 4) {
    total = total - 1;
  } else {
    total = total + 1;
  }
  return total;
}`;

test('an if/else forks into a left then-lane and a right else-lane that merge again', () => {
  const l = layout(MAIN);
  assert.equal(l.branches.length, 1);
  const head = at(l, 4);
  const then = at(l, 5);
  const other = at(l, 7);
  const ret = at(l, 9);
  assert.ok(then.stand.x < head.stand.x && other.stand.x > head.stand.x);
  assert.equal(then.arm, 'then');
  assert.equal(other.arm, 'else');
  assert.equal(then.branchHeader, 4);
  assert.ok(ret.stand.z < then.stand.z && ret.stand.z < other.stand.z, 'return comes after the merge');
  assert.equal(ret.stand.x, head.stand.x, 'merged corridor continues on the same line');
  const b = l.branches[0];
  assert.ok(b.divider.x > then.stand.x && b.divider.x < other.stand.x);
});

test('a loop sends the end of its body back to the header along a return lane', () => {
  const l = layout(`int fill(int count) {
  int i = 0;
  while (i < count) {
    sq = square(i);
    i = i + 1;
  }
  return i;
}`);
  assert.equal(l.loops.length, 1);
  const head = at(l, 3);
  const last = at(l, 5);
  const after = at(l, 7);
  assert.equal(last.inLoop, true);
  assert.equal(after.inLoop, false);
  // Walking from the last body statement to the header takes the lane on the right,
  // not back up through the body.
  const route = routeOnEdges(l.edges, last.stand, head.stand);
  assert.ok(route.some((q) => q.x > head.stand.x + 0.5), 'route uses the return lane');
  assert.ok(!route.some((q) => Math.abs(q.x - head.stand.x) < 0.01 && Math.abs(q.z - at(l, 4).stand.z) < 0.01));
});

test('shapes nest: an if inside a loop sits inside the loop lanes', () => {
  const l = layout(`int f(int n) {
  while (n > 0) {
    if (n % 2) {
      odd();
    }
    n = n - 1;
  }
  return n;
}`);
  assert.equal(l.loops.length, 1);
  assert.equal(l.branches.length, 1);
  const lane = l.loops[0].lane;
  const laneX = Math.max(...lane.map((q) => q.x));
  assert.ok(at(l, 4).stand.x < laneX && at(l, 4).inLoop);
  assert.equal(at(l, 4).arm, 'then');
});

test('more code makes a longer road, not a wider room', () => {
  const body = (n: number) =>
    ['int big(void) {', ...Array.from({ length: n }, (_, i) => `  int v${i} = ${i};`), '  return v0;', '}'].join('\n');
  const short = layout(body(4));
  const long = layout(body(20));
  assert.ok(long.depth > short.depth + 20, `depth ${short.depth} -> ${long.depth}`);
  assert.equal(long.halfWidth, short.halfWidth);
  for (const p of long.placed) assert.equal(p.stand.x, 0, `line ${p.node.line} left the road`);
  const ok = reachable(long.edges, DOOR);
  for (const p of long.placed) assert.ok(ok(p.stand), `line ${p.node.line} unreachable`);
});

test('a small helper makes a small room', () => {
  const small = layout('int sq(int n) {\n  int r = n * n;\n  return r;\n}');
  assert.equal(small.depth, 7.8);
  assert.ok(small.halfWidth < layout(MAIN).halfWidth);
});

const DISPATCH = `int main(int argc, char **argv) {
  if (argc < 2) return usage();
  if (strcmp(argv[1], "a") == 0) return run_a();
  if (strcmp(argv[1], "b") == 0) return run_b();
  return 1;
}`;

test('an if without else is a side road off a straight main road', () => {
  const l = layout(`int f(int x) {
  if (x > 0) {
    x = x - 1;
  }
  return x;
}`);
  const b = l.branches[0];
  assert.equal(b.elsePoint.x, b.origin.x, 'the main road goes straight on');
  assert.ok(b.thenPoint.x < b.origin.x - 2, 'the then road branches off to the side');
  assert.equal(at(l, 5).stand.x, 0, 'code after the if is back on the main road');
  assert.deepEqual(b.thenPath.at(-1), b.mergePoint, 'the side road rejoins');
});

test('a lane that returns is a dead end and does not rejoin the road', () => {
  const l = layout(DISPATCH);
  assert.equal(l.branches.length, 3);
  for (const b of l.branches) {
    const end = b.thenPath.at(-1) as { x: number; z: number };
    assert.ok(end.x < -2, 'the then lane ends on its side road');
    const rejoins = l.edges.some((e) => Math.abs(e.a.x - end.x) < 1e-9 && Math.abs(e.a.z - end.z) < 1e-9);
    assert.equal(rejoins, false, `line ${b.headerLine}: the return lane must not continue`);
  }
  // The main road is one straight line down the room.
  for (const line of [2, 3, 4, 5]) assert.equal(at(l, line).stand.x, 0);
  const ok = reachable(l.edges, DOOR);
  for (const p of l.placed) assert.ok(ok(p.stand), `line ${p.node.line} unreachable`);
});

// Random structured bodies.
const nodeArb: fc.Arbitrary<FlowNode> = fc.letrec<{ node: FlowNode; list: FlowNode[] }>((tie) => ({
  node: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    fc.constant<FlowNode>({ kind: 'stmt', line: 0, code: 'x = 1;' }),
    fc.tuple(tie('list'), tie('list')).map(([a, b]): FlowNode => ({
      kind: 'if', line: 0, code: 'if (x)', label: 'if (x)', then: a, else: b,
    })),
    tie('list').map((b): FlowNode => ({ kind: 'loop', line: 0, code: 'while (x)', label: 'while (x)', body: b })),
  ),
  list: fc.array(tie('node'), { maxLength: 4 }),
})).node;

const bodies = fc.array(nodeArb, { minLength: 1, maxLength: 12 });

test('Feature: manor-flow, Property 2: stations never overlap', () => {
  fc.assert(
    fc.property(bodies, (nodes) => {
      const l = layoutFlow(nodes);
      for (let i = 0; i < l.placed.length; i++) {
        for (let j = i + 1; j < l.placed.length; j++) {
          const a = l.placed[i].stand;
          const b = l.placed[j].stand;
          assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 0.6, `stands ${i} and ${j} overlap`);
        }
      }
    }),
    { numRuns: 120 },
  );
});

test('Feature: manor-flow, Property 3: everything stays inside the walls', () => {
  fc.assert(
    fc.property(bodies, (nodes) => {
      const l = layoutFlow(nodes);
      const back = -2 - l.depth;
      for (const p of l.placed) {
        for (const q of [p.stand, p.prop]) {
          assert.ok(Math.abs(q.x) <= l.halfWidth - 0.3, `x ${q.x} outside half ${l.halfWidth}`);
          assert.ok(q.z <= -2.3 && q.z >= back + 0.3, `z ${q.z} outside depth ${l.depth}`);
        }
      }
    }),
    { numRuns: 120 },
  );
});

test('Feature: manor-flow, Property 4: every station is reachable from the door with the flow', () => {
  fc.assert(
    fc.property(bodies, (nodes) => {
      const l = layoutFlow(nodes);
      const ok = reachable(l.edges, DOOR);
      for (const p of l.placed) assert.ok(ok(p.stand));
    }),
    { numRuns: 120 },
  );
});

test('an if is a Y-shaped fork with its signpost in the split', () => {
  const l = layout(MAIN);
  const b = l.branches[0];
  const same = (p: { x: number; z: number }, q: { x: number; z: number }) =>
    Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.z - q.z) < 1e-9;
  // Both lanes leave the fork point diagonally, in one segment each.
  assert.ok(l.edges.some((e) => same(e.a, b.origin) && same(e.b, b.thenPoint)));
  assert.ok(l.edges.some((e) => same(e.a, b.origin) && same(e.b, b.elsePoint)));
  // The signpost (the header's prop) stands between the two lanes, past the fork.
  const sign = at(l, 4).prop;
  assert.ok(sign.x > b.thenPoint.x && sign.x < b.elsePoint.x);
  assert.ok(sign.z < b.origin.z && sign.z > b.thenPoint.z);
  // Each arm's road runs from the fork to the merge.
  assert.deepEqual(b.thenPath[0], b.origin);
  assert.deepEqual(b.thenPath.at(-1), b.mergePoint);
  assert.deepEqual(b.elsePath.at(-1), b.mergePoint);
});

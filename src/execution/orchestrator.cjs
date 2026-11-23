// Orchestrator core (design 2, 4, 9, 13). Pure: no vscode, no electron, no process I/O.
// It takes host messages (contracts/execution-state.d.ts), runs LLM inference in a priority
// queue, and sends room views back. Snapshot runs (LLDB) come later (E6, E7).
const path = require('node:path');
const { scan } = require('../room-state.cjs');
const { locationOf } = require('./location.cjs');
const { createQueue } = require('./queue.cjs');

/** @typedef {import('../../contracts/execution-state').RoomView} RoomView */

const PRIORITY = { focus: 0, rest: 3 };

/**
 * @param {{
 *   send: (msg: object) => void,
 *   makeEngine: (settings: Record<string, unknown>) => Promise<{ stateFor: Function } | { error: string }>,
 *   concurrency?: number,
 * }} options
 */
function createOrchestrator({ send, makeEngine, concurrency = 2 }) {
  let project = null; // { root, files: Map<abs, text>, input, revision, units }
  let engine = null;
  let focus = null;
  let seq = 0;
  let phase;
  const lastSent = new Map(); // room -> JSON of the last view sent
  const pending = new Set(); // rooms told "pending" that still need a view

  function emit(type, payload) {
    send({ v: 1, type, id: 'orc-' + ++seq, revision: project?.revision ?? '', payload });
  }
  function status(next) {
    if (phase === next) return;
    phase = next;
    emit('run.status', { phase: next });
  }
  function notice(kind, text, rooms = []) {
    emit('run.notice', { kind, rooms, text });
  }

  const queue = createQueue({
    concurrency,
    onBusy: () => status('inferring'),
    onIdle: () => status('idle'),
    onError: (e, meta) => notice('error', String(e?.message || e), meta.room ? [meta.room] : []),
  });

  const relative = (abs) => path.relative(project.root, abs).split(path.sep).join('/');
  const files = () => [...project.files].map(([file, text]) => ({ file, text }));

  function baseView(unit) {
    return {
      room: unit.id,
      scenario: 'base',
      kind: 'sleeping',
      badges: [],
      pending: false,
      calls: 0,
      statements: unit.statements.map((s) => ({ location: locationOf(unit, s, relative), vars: {}, heap: [] })),
      verification: { status: 'pending', match: 0, mismatch: 0, unreached: 0 },
      snapshots: [],
    };
  }

  /** Room view from an inference: every value is 'estimated' and waits for verification. */
  function inferredView(unit, state) {
    const view = baseView(unit);
    const byId = new Map(state.statements.map((s) => [s.id, s.state]));
    view.statements = unit.statements.map((s) => {
      const st = byId.get(s.id);
      const vars = {};
      for (const [name, text] of Object.entries(st?.vars || {}))
        vars[name] = { text, source: 'estimated', check: 'pending' };
      const out = {
        location: locationOf(unit, s, relative),
        vars,
        heap: (st?.heap || []).map((h) => ({ ...h, source: 'estimated', check: 'pending' })),
      };
      if (st?.note) out.note = st.note;
      return out;
    });
    if (state.summary) view.summary = state.summary;
    if (state.wake) view.wake = { hint: state.wake, source: 'estimated' };
    if (state.input) view.assumedInput = state.input;
    return view;
  }

  /** Send a view unless it is the same as last time. A room told "pending" always gets one. */
  function sendView(view) {
    const json = JSON.stringify(view);
    if (!pending.delete(view.room) && lastSent.get(view.room) === json) return;
    lastSent.set(view.room, json);
    emit('room.view', view);
  }

  function schedule(unit, origin) {
    const room = unit.id;
    queue.add(
      room,
      room === focus ? PRIORITY.focus : PRIORITY.rest,
      async () => {
        if (!project || !engine) return;
        const revision = project.revision;
        const state = await engine.stateFor(files(), room, revision, { input: project.input });
        if (!project || project.revision !== revision) return; // the code changed meanwhile
        const current = project.units.fns.get(room);
        if (!current) return;
        if (state.status !== 'ready') {
          notice('error', state.reason || 'Inference failed.', [room]);
          if (pending.has(room)) sendView(baseView(current));
          return;
        }
        sendView(inferredView(current, state));
      },
      { origin, room },
    );
  }

  async function open(msg, p) {
    if (typeof p.root !== 'string' || !Array.isArray(p.files)) return notice('error', 'project.open needs root and files.');
    const root = path.resolve(p.root);
    const map = new Map();
    for (const f of p.files) {
      const abs = path.resolve(root, String(f.path));
      if (abs !== root && abs.startsWith(root + path.sep) && typeof f.text === 'string') map.set(abs, f.text);
    }
    queue.cancel(() => true);
    lastSent.clear();
    pending.clear();
    project = { root, files: map, input: typeof p.input === 'string' ? p.input : undefined, revision: msg.revision, units: null };
    project.units = await scan(files());
    const made = await makeEngine(p.settings || {});
    engine = made && typeof made.stateFor === 'function' ? made : null;
    if (!engine) notice('error', made?.error || 'No model is available. Rooms show code only.');
    for (const unit of project.units.fns.values()) sendView(baseView(unit));
    if (engine) for (const unit of project.units.fns.values()) schedule(unit, msg.id);
  }

  async function changed(msg, p) {
    if (!project) return notice('error', 'code.changed before project.open.');
    for (const f of p.files || []) {
      const abs = path.resolve(project.root, String(f.path));
      if (abs.startsWith(project.root + path.sep) && typeof f.text === 'string') project.files.set(abs, f.text);
    }
    const before = project.units;
    project.revision = msg.revision;
    project.units = await scan(files());
    for (const unit of project.units.fns.values()) {
      const old = before.fns.get(unit.id);
      if (!old) sendView(baseView(unit));
      else if (old.bodyHash !== unit.bodyHash || old.headHash !== unit.headHash) {
        pending.add(unit.id);
        emit('room.pending', { room: unit.id, reason: 'edited' });
      }
    }
    // Every room is scheduled; unchanged ones come from the cache and are not resent.
    if (engine) for (const unit of project.units.fns.values()) schedule(unit, msg.id);
  }

  function setFocus(room) {
    focus = room ?? null;
    if (focus) queue.prioritize(focus, PRIORITY.focus);
  }

  /** Handle one host message. Messages for an older revision are dropped. */
  async function handle(msg) {
    if (!msg || msg.v !== 1 || typeof msg.type !== 'string') return notice('error', 'Bad message.');
    const p = msg.payload || {};
    if (msg.type === 'project.open') return open(msg, p);
    if (msg.type === 'code.changed') return changed(msg, p);
    if (!project || msg.revision !== project.revision) return;
    switch (msg.type) {
      case 'focus':
      case 'room.entered':
        return setFocus(p.room);
      case 'room.left':
        if (focus === p.room) {
          focus = null;
          queue.prioritize(p.room, PRIORITY.rest);
        }
        return;
      case 'request.cancel':
        return queue.cancel((meta) => meta.origin === p.id);
      default:
        return; // later tasks: scenario.*, input.*, snapshot.select ...
    }
  }

  return { handle, idle: () => queue.idle() };
}

module.exports = { createOrchestrator };

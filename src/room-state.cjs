// Infer what a function looks like inside, one function at a time, with an LLM.
// Pure core: no vscode, no electron. The provider adapter is passed in.
//
// A function is sent to the model again only when its cache key changes. The key holds
// the body without comments, the summaries of the functions it calls, the types and
// globals it uses, the model id and the prompt version. Callers depend on callee
// summaries, so a callee edit that keeps its summary stops there (early cutoff).
const crypto = require('node:crypto');
const { getParser } = require('./analyze.cjs');
const path = require('node:path');
const { extractJson } = require('./execution/json.cjs');
const { createMemoryStore } = require('./execution/cache.cjs');

/** @typedef {import('../contracts/room-state').RoomState} RoomState */
/** @typedef {import('../contracts/room-state').FunctionSummary} FunctionSummary */
/** @typedef {import('../contracts/room-state').StatementState} StatementState */
/** @typedef {import('../contracts/room-state').PromptBlock} PromptBlock */
/** @typedef {import('../contracts/room-state').ModelAdapter} ModelAdapter */

const PROMPT_VERSION = 'room-state/2';
const MAX_INPUT = 4096;
// Functions that read program input directly. Only these depend on the input in the cache key;
// the others see the input through their entry state.
const INPUT_CALLS = new Set(['read', 'scanf', 'fscanf', 'fgets', 'getline', 'getchar', 'fgetc', 'getc', 'fread', 'recv', 'recvfrom']);
const readsInput = (u) => u.name === 'main' || u.calls.some((c) => INPUT_CALLS.has(c));
const HEAP_STATUS = new Set(['allocated', 'freed', 'leaked', 'unknown']);
const CONTAINERS = new Set([
  'translation_unit',
  'preproc_if',
  'preproc_ifdef',
  'preproc_else',
  'preproc_elif',
  'preproc_elifdef',
]);

function sha(...parts) {
  const h = crypto.createHash('sha256');
  for (const p of parts) h.update(String(p)).update('\0');
  return h.digest('hex');
}

/** JSON with sorted keys, so equal values always give the same text. */
function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + stable(value[k]))
        .join(',') +
      '}'
    );
  return JSON.stringify(value ?? null);
}

/** Tokens without comments. Whitespace and line numbers do not change the result. */
function tokens(node, out = []) {
  if (node.type === 'comment') return out;
  if (node.childCount === 0) {
    out.push(node.text);
    return out;
  }
  for (let i = 0; i < node.childCount; i++) tokens(node.child(i), out);
  return out;
}
const norm = (node) => tokens(node).join(' ');

function declName(declarator) {
  let n = declarator;
  while (n && n.type !== 'identifier' && n.type !== 'type_identifier')
    n =
      n.childForFieldName('declarator') ||
      (n.type === 'parenthesized_declarator' ? n.firstNamedChild : null);
  return n?.text;
}

function* topItems(node) {
  for (const c of node.namedChildren) {
    if (CONTAINERS.has(c.type)) yield* topItems(c);
    else yield c;
  }
}

function isStatement(n) {
  return n.type === 'declaration' || (n.type.endsWith('_statement') && n.type !== 'compound_statement');
}

function childStatements(node) {
  const out = [];
  for (const c of node.namedChildren) {
    if (c.type === 'comment') continue;
    if (c.type === 'compound_statement' || c.type === 'else_clause') out.push(...childStatements(c));
    else if (isStatement(c)) out.push(c);
  }
  return out;
}

/** Statements of a body. Ids are position paths: "2", "2.1". */
function statements(node, prefix = '', out = []) {
  const top = !prefix;
  childStatements(node).forEach((s, i) => {
    const id = prefix ? prefix + '.' + i : String(i);
    out.push({
      id,
      top: Number(id.split('.')[0]),
      line: s.startPosition.row + 1,
      endLine: s.endPosition.row + 1,
      hash: sha(norm(s)),
      text: s.text,
    });
    statements(s, id, out);
  });
  if (top) {
    // Which of the statements with the same hash this is, in source order.
    const seen = new Map();
    for (const s of out) {
      s.ordinal = seen.get(s.hash) || 0;
      seen.set(s.hash, s.ordinal + 1);
    }
  }
  return out;
}

function addTo(map, name, entry) {
  const list = map.get(name) || [];
  list.push(entry);
  map.set(name, list);
}

/** Prefer the same file, then a non-static one. */
function pick(list, file) {
  if (!list?.length) return undefined;
  return list.find((x) => x.file === file) || list.find((x) => !x.isStatic) || undefined;
}

/** Split every file into functions, types and globals. Local and fast: no model call. */
async function scan(project) {
  const parser = await getParser();
  const fns = new Map(),
    byName = new Map(),
    types = new Map(),
    globals = new Map();
  for (const { file, text } of project) {
    const tree = parser.parse(text);
    try {
      for (const top of topItems(tree.rootNode)) {
        if (top.type === 'preproc_def' || top.type === 'preproc_function_def') {
          const name = top.childForFieldName('name')?.text;
          if (name) addTo(globals, name, { file, text: norm(top) });
          continue;
        }
        if (top.type === 'function_definition') {
          const name = declName(top.childForFieldName('declarator'));
          const body = top.childForFieldName('body');
          if (!name || !body) continue;
          const head = [];
          for (let i = 0; i < top.childCount; i++)
            if (top.child(i).id !== body.id) tokens(top.child(i), head);
          const unit = {
            id: file + '::' + name,
            file,
            name,
            isStatic: top.namedChildren.some(
              (n) => n.type === 'storage_class_specifier' && n.text === 'static',
            ),
            startLine: top.startPosition.row + 1,
            source: top.text,
            headHash: sha(head.join(' ')),
            bodyHash: sha(norm(body)),
            statements: statements(body),
            calls: [
              ...new Set(
                top
                  .descendantsOfType('call_expression')
                  .map((c) => c.childForFieldName('function'))
                  .filter((f) => f?.type === 'identifier')
                  .map((f) => f.text),
              ),
            ],
            typeNames: new Set(top.descendantsOfType('type_identifier').map((n) => n.text)),
            idents: new Set(top.descendantsOfType('identifier').map((n) => n.text)),
          };
          fns.set(unit.id, unit);
          addTo(byName, name, unit);
          continue;
        }
        // Type definitions: typedef names and struct/union/enum tags with a body.
        const defined = [];
        if (top.type === 'type_definition')
          for (const d of top.childrenForFieldName('declarator')) defined.push(declName(d));
        for (const s of [top, ...top.descendantsOfType(['struct_specifier', 'union_specifier', 'enum_specifier'])])
          if (['struct_specifier', 'union_specifier', 'enum_specifier'].includes(s.type) && s.childForFieldName('body'))
            defined.push(s.childForFieldName('name')?.text);
        const uses = new Set(top.descendantsOfType('type_identifier').map((n) => n.text));
        for (const name of new Set(defined.filter(Boolean))) addTo(types, name, { file, text: norm(top), uses });
        // Global variables (not function prototypes).
        if (top.type === 'declaration')
          for (const d of top.childrenForFieldName('declarator')) {
            if (d.type === 'function_declarator' || d.descendantsOfType('function_declarator').length) continue;
            const name = declName(d);
            if (name)
              addTo(globals, name, {
                file,
                text: norm(top),
                isStatic: top.namedChildren.some((n) => n.type === 'storage_class_specifier' && n.text === 'static'),
              });
          }
      }
    } finally {
      tree.delete();
    }
  }
  return { fns, byName, types, globals };
}

function callees(u, units) {
  const out = [];
  for (const name of u.calls) {
    const c = pick(units.byName.get(name), u.file);
    if (c && !out.includes(c)) out.push(c);
  }
  return out;
}

/** Types the function uses, following type definitions to the end. */
function typesUsed(u, units) {
  const seen = new Map(),
    queue = [...u.typeNames];
  while (queue.length) {
    const name = queue.shift();
    if (seen.has(name)) continue;
    const def = pick(units.types.get(name), u.file);
    if (!def) continue;
    seen.set(name, def.text);
    queue.push(...def.uses);
  }
  return [...seen].sort(([a], [b]) => a.localeCompare(b));
}

function globalsUsed(u, units) {
  return [...u.idents]
    .map((name) => [name, pick(units.globals.get(name), u.file)?.text])
    .filter(([, text]) => text)
    .sort(([a], [b]) => a.localeCompare(b));
}

/** Strongly connected groups reachable from the target, callees first (Tarjan). */
function groupsFrom(target, units) {
  let index = 0;
  const idx = new Map(),
    low = new Map(),
    stack = [],
    on = new Set(),
    groups = [];
  const visit = (u) => {
    idx.set(u, index);
    low.set(u, index++);
    stack.push(u);
    on.add(u);
    for (const c of callees(u, units)) {
      if (!idx.has(c)) {
        visit(c);
        low.set(u, Math.min(low.get(u), low.get(c)));
      } else if (on.has(c)) low.set(u, Math.min(low.get(u), idx.get(c)));
    }
    if (low.get(u) === idx.get(u)) {
      const group = [];
      let x;
      do {
        x = stack.pop();
        on.delete(x);
        group.push(x);
      } while (x !== u);
      groups.push(group);
    }
  };
  visit(target);
  return groups;
}

const SYSTEM = `You explain what a C function looks like inside, statement by statement, for a learning game.
You do not run the code. Infer the state from the code, the callee summaries, the types and the globals.
When a value depends on the caller, say so in words, for example "n (argument, unknown)".
A state is the state right after the statement runs.
Answer with JSON only, in this shape:
{"summary":{"returns":"text","params":["text"],"effects":["text"],"mayReturnNull":false},
 "states":{"<statement id>":{"vars":{"name":"value"},"heap":[{"name":"buf","status":"allocated","bytes":"n"}],"note":"text"}},
 "wake":"what must change (input, code or callers) for this function to run, or null if it runs as is",
 "input":"the program input you assumed, in a few words, or null"}
heap status is one of: allocated, freed, leaked, unknown.
Give states only for the statement ids listed in ASK. Statements in KNOWN are already done; keep them consistent.
If PREVIOUS SUMMARY is given and the function still behaves the same for its callers, return that summary unchanged.
If PROGRAM INPUT is given, assume the program reads exactly that input.`;

/** @returns {PromptBlock[]} Stable parts first so a provider can cache them. */
function buildPrompt(u, deps, units, groupMembers, ask, known, previousSummary, input) {
  const blocks = [{ role: 'system', text: SYSTEM, cache: true }];
  if (deps.types.length)
    blocks.push({ role: 'user', text: 'TYPES:\n' + deps.types.map(([, t]) => t).join('\n') });
  if (deps.globals.length)
    blocks.push({ role: 'user', text: 'GLOBALS AND MACROS:\n' + deps.globals.map(([, t]) => t).join('\n') });
  if (input !== undefined) {
    const shown = input.length > MAX_INPUT ? input.slice(0, MAX_INPUT) + `\n[... ${input.length - MAX_INPUT} more characters]` : input;
    blocks.push({ role: 'user', text: 'PROGRAM INPUT (stdin):\n' + shown });
  }
  const calleeText = deps.callees.map((c) =>
    groupMembers.has(c.id)
      ? `${c.name}() (calls back into this function):\n${units.fns.get(c.id).source}`
      : `${c.name}(): ${stable(c.summary)}`,
  );
  if (calleeText.length) blocks.push({ role: 'user', text: 'CALLEES:\n' + calleeText.join('\n') });
  blocks.at(-1).cache = true;
  const numbered = u.source
    .split('\n')
    .map((line, i) => String(u.startLine + i).padStart(4) + '  ' + line)
    .join('\n');
  const table = u.statements
    .map((s) => `${s.id}\tline ${s.line}\t${s.text.split('\n')[0].trim().slice(0, 80)}`)
    .join('\n');
  blocks.push({ role: 'user', text: `FUNCTION SOURCE:\n${numbered}\n\nSTATEMENTS:\n${table}` });
  const question = [`FUNCTION: ${u.name}`, `ASK: ${JSON.stringify(ask)}`];
  if (Object.keys(known).length) question.push(`KNOWN: ${stable(known)}`);
  if (previousSummary) question.push(`PREVIOUS SUMMARY: ${stable(previousSummary)}`);
  question.push('Give the summary and the states for the ASK ids.');
  blocks.push({ role: 'user', text: question.join('\n') });
  return blocks;
}

const text = (v) => (v === null || ['string', 'number', 'boolean'].includes(typeof v) ? String(v) : null);
const texts = (v) => (Array.isArray(v) ? v.map(text).filter((x) => x !== null) : null);

/** Check the model answer. Returns null when the shape is wrong. */
function parseAnswer(raw, ask) {
  const data = extractJson(raw);
  if (data === undefined) return null;
  const s = data?.summary;
  if (!s || typeof s !== 'object' || typeof s.returns !== 'string' || typeof s.mayReturnNull !== 'boolean')
    return null;
  const params = texts(s.params),
    effects = texts(s.effects);
  if (!params || !effects) return null;
  if (!data.states || typeof data.states !== 'object' || Array.isArray(data.states)) return null;
  /** @type {Record<string, StatementState>} */
  const states = {};
  for (const id of ask) {
    const st = data.states[id];
    if (!st || typeof st !== 'object') continue;
    const vars = {};
    if (st.vars && typeof st.vars === 'object')
      for (const [k, v] of Object.entries(st.vars)) if (text(v) !== null) vars[k] = text(v);
    const heap = Array.isArray(st.heap)
      ? st.heap
          .filter((h) => h && typeof h.name === 'string' && HEAP_STATUS.has(h.status))
          .map((h) => (text(h.bytes) !== null ? { name: h.name, status: h.status, bytes: text(h.bytes) } : { name: h.name, status: h.status }))
      : [];
    states[id] = typeof st.note === 'string' ? { vars, heap, note: st.note } : { vars, heap };
  }
  return {
    summary: { returns: s.returns, params, effects, mayReturnNull: s.mayReturnNull },
    states,
    wake: typeof data.wake === 'string' && data.wake.trim() ? data.wake.trim() : null,
    input: typeof data.input === 'string' && data.input.trim() ? data.input.trim() : null,
  };
}

/**
 * @param {{ model: ModelAdapter, modelId?: string }} options
 */
/** Common folder of all project files, so the model sees project-relative names. */
function projectRoot(files) {
  const dirs = files.map((f) => path.dirname(f).split(path.sep));
  const first = dirs[0] || [];
  let n = first.length;
  for (const d of dirs) {
    let i = 0;
    while (i < n && i < d.length && d[i] === first[i]) i++;
    n = i;
  }
  return first.slice(0, n).join(path.sep) || path.sep;
}

/**
 * @param {{ model: ModelAdapter, modelId?: string, providerId?: string, store?: ReturnType<typeof createMemoryStore> }} options
 *   store: where inferences are cached. A function whose inference was never cached is
 *   analysed with the project files readable (first analysis). After that it is inferred
 *   from cached summaries and the changed code only, without file access.
 */
function createRoomStateEngine({ model, modelId = 'unknown', providerId = 'unknown', store = createMemoryStore() }) {
  const inflight = new Map(); // key -> Promise
  let calls = 0;

  async function once(key, run) {
    if (inflight.has(key)) return inflight.get(key);
    const job = (async () => {
      const hit = await store.getInference(key);
      if (hit) return hit;
      return run();
    })().finally(() => inflight.delete(key));
    inflight.set(key, job);
    return job;
  }

  async function infer(u, deps, depsHash, units, members, project, input) {
    const record = await store.functionRecord(u.id);
    const prevResult = record ? await store.getInference(record.key) : undefined;
    /** @type {Record<string, StatementState>} */
    const known = {};
    if (prevResult && record.headHash === u.headHash && record.depsHash === depsHash) {
      const before = record.statements.filter((s) => !s.id.includes('.')),
        now = u.statements.filter((s) => !s.id.includes('.'));
      let k = 0;
      while (k < before.length && k < now.length && before[k].hash === now[k].hash) k++;
      for (const s of u.statements)
        if (s.top < k && prevResult.states[s.id]) known[s.id] = prevResult.states[s.id];
    }
    const ask = u.statements.filter((s) => !known[s.id]).map((s) => s.id);
    const blocks = buildPrompt(u, deps, units, members, ask, known, prevResult?.summary, deps.input ? input : undefined);
    // First analysis of this function: let the model read the project files for context.
    let workspace;
    if (!record) {
      const root = projectRoot(project.map((f) => f.file));
      const files = project.map((f) => ({ path: path.relative(root, f.file), text: f.text }));
      workspace = { files };
      blocks.splice(blocks.length - 1, 0, {
        role: 'user',
        text: `WORKSPACE: this is the first analysis of ${u.name}(). You may read these project files for context: ${files.map((f) => f.path).join(', ')}. ${u.name}() is in ${path.relative(root, u.file)}.`,
      });
    }
    let raw;
    try {
      calls++;
      const res = await model.complete({ task: 'infer', blocks, workspace });
      raw = typeof res === 'string' ? res : res?.text;
    } catch (e) {
      return { error: `The model call failed: ${e?.message || e}` };
    }
    const answer = parseAnswer(raw, ask);
    if (!answer) return { error: `The model answer for ${u.name}() had the wrong shape.` };
    const result = { summary: answer.summary, states: { ...known, ...answer.states }, wake: answer.wake, input: answer.input };
    await store.putInference(key(u, depsHash), u.id, result, { provider: providerId, model: modelId }, {
      headHash: u.headHash,
      depsHash,
      statements: u.statements.map(({ id, hash }) => ({ id, hash })),
    });
    return result;
  }

  const key = (u, depsHash) => sha(PROMPT_VERSION, providerId, modelId, u.headHash, u.bodyHash, depsHash);

  /**
   * @param {{ file: string, text: string }[]} project
   * @param {string} roomId `<file>::<function>`
   * @param {string} [revision]
   * @param {{ input?: string }} [options] input: the program's stdin, given to functions that read input
   * @returns {Promise<RoomState>}
   */
  async function stateFor(project, roomId, revision = '', options = {}) {
    const input = typeof options.input === 'string' ? options.input : undefined;
    const fail = (reason) => ({
      room: roomId,
      revision,
      source: 'llm',
      status: 'error',
      reason,
      statements: [],
      cached: false,
    });
    const units = await scan(project);
    const target = units.fns.get(roomId);
    if (!target) return fail('This room is not a function in the project.');
    let fresh = false;
    const summaries = new Map();
    let result;
    for (const group of groupsFrom(target, units)) {
      const members = new Set(group.map((u) => u.id));
      for (const u of group) {
        const deps = { types: typesUsed(u, units), globals: globalsUsed(u, units), callees: [] };
        for (const c of callees(u, units)) {
          if (c.id === u.id) continue;
          deps.callees.push(
            members.has(c.id)
              ? { id: c.id, name: c.name, headHash: c.headHash, bodyHash: c.bodyHash }
              : { id: c.id, name: c.name, summary: summaries.get(c.id) },
          );
        }
        deps.callees.sort((a, b) => a.id.localeCompare(b.id));
        if (input !== undefined && readsInput(u)) deps.input = sha(input);
        const depsHash = sha(stable(deps));
        const k = key(u, depsHash);
        if (!inflight.has(k) && !(await store.getInference(k))) fresh = true;
        const r = await once(k, () => infer(u, deps, depsHash, units, members, project, input));
        if (r.error) return fail(r.error);
        summaries.set(u.id, r.summary);
        if (u === target) result = r;
      }
    }
    return {
      room: roomId,
      revision,
      source: 'llm',
      status: 'ready',
      summary: result.summary,
      wake: result.wake ?? null,
      input: result.input ?? null,
      statements: target.statements.map(({ id, line, endLine }) =>
        result.states[id] ? { id, line, endLine, state: result.states[id] } : { id, line, endLine },
      ),
      cached: !fresh,
    };
  }

  return { stateFor, stats: () => ({ calls }), store };
}

module.exports = { createRoomStateEngine, scan, PROMPT_VERSION };

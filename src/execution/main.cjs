// Orchestrator process (design 2). The host (A: extension host, B: Electron main) starts it
// with `node src/execution/main.cjs` and talks JSON Lines over stdin/stdout: one envelope per
// line each way. Diagnostics go to stderr, never stdout.
const readline = require('node:readline');
const { createOrchestrator } = require('./orchestrator.cjs');
const { createRoomStateEngine } = require('../room-state.cjs');
const { createFileStore, createMemoryStore } = require('./cache.cjs');
const { createKiroCliProvider } = require('./providers/kiro-cli.cjs');

/** Engine for project.open settings: { provider?: 'kiro-cli', model?: string, cacheDir?: string }. */
async function defaultEngine(settings) {
  const provider = settings.provider ?? 'kiro-cli';
  if (provider !== 'kiro-cli') return { error: `Unknown LLM provider: ${provider}` };
  const model = typeof settings.model === 'string' ? settings.model : undefined;
  const cli = createKiroCliProvider({ model });
  const caps = await cli.capabilities();
  if (!caps.available) return { error: caps.reason };
  const store = typeof settings.cacheDir === 'string' ? createFileStore(settings.cacheDir) : createMemoryStore();
  return createRoomStateEngine({ model: cli, providerId: 'kiro-cli', modelId: model || 'default', store });
}

/**
 * @param {{ input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream, makeEngine?: typeof defaultEngine, concurrency?: number }} [options]
 */
function startServer({ input = process.stdin, output = process.stdout, makeEngine = defaultEngine, concurrency } = {}) {
  const send = (msg) => output.write(JSON.stringify(msg) + '\n');
  const orchestrator = createOrchestrator({ send, makeEngine, concurrency });
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  let chain = Promise.resolve();
  const bad = (text) => send({ v: 1, type: 'run.notice', id: 'orc-bad', revision: '', payload: { kind: 'error', rooms: [], text } });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return bad('A message was not valid JSON.');
    }
    // One message at a time, so project.open finishes before the next message is read.
    chain = chain.then(() => orchestrator.handle(msg)).catch((e) => bad(String(e?.message || e)));
  });
  return { orchestrator, closed: new Promise((resolve) => rl.once('close', resolve)), settled: () => chain };
}

if (require.main === module) {
  const server = startServer();
  server.closed.then(() => server.settled()).then(() => server.orchestrator.idle()).then(() => process.exit(0));
}

module.exports = { startServer, defaultEngine };

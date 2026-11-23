// Kiro CLI provider (design 17). Calls `kiro-cli chat --no-interactive` without a shell,
// in a fresh temp folder that holds an agent config. Without such a config the file read
// tool runs without approval (E0), so the model could read any file in its folder.
//
// - No `workspace` in the request: empty folder, agent with no tools.
// - `workspace.files` given (first analysis of a function): only those files are written
//   to the folder, and the agent may read inside that folder and nowhere else.
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** @typedef {import('../../../contracts/execution-state').LlmProvider} LlmProvider */
/** @typedef {import('../../../contracts/execution-state').LlmRequest} LlmRequest */

const AGENT = 'boobug-infer';
const AGENT_CONFIG = {
  name: AGENT,
  description: 'BooBug state inference. No tools.',
  prompt: 'Answer with JSON only. Do not use tools.',
  tools: [],
  permissions: { rules: [{ capability: 'fs_read', match: ['**'], effect: 'deny' }] },
};
const EXPLORE_AGENT = 'boobug-explore';
const EXPLORE_CONFIG = {
  name: EXPLORE_AGENT,
  description: 'BooBug first analysis. May read the project copy in this folder only.',
  prompt: 'You may read files in the current folder for context. Answer with JSON only.',
  tools: ['read'],
  permissions: {
    rules: [
      { capability: 'fs_read', match: ['./**'], effect: 'allow' },
      { capability: 'fs_read', match: ['**/.env', '**/.env.*', '**/*.pem', '**/*.key', '**/id_*'], effect: 'deny' },
      { capability: 'fs_read', match: ['**'], exclude: ['./**'], effect: 'deny' },
    ],
  },
};
const MAX_STDOUT = 1 << 20;
const MAX_STDERR = 1 << 16;

/** GUI apps often lack the shell PATH, so also look in the default install folder. */
function findKiroCli(env = process.env) {
  const dirs = String(env.PATH || '').split(path.delimiter).filter(Boolean);
  const candidates = [
    env.BOOBUG_KIRO_CLI,
    ...dirs.map((d) => path.join(d, 'kiro-cli')),
    path.join(os.homedir(), '.local', 'bin', 'kiro-cli'),
  ].filter(Boolean);
  for (const c of candidates) {
    try {
      fsSync.accessSync(c, fsSync.constants.X_OK);
      return c;
    } catch {}
  }
  return null;
}

/** stderr lines worth showing: drop the CLI's [INFO] progress lines. */
function stderrTail(text) {
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim() && !/^\[INFO\]/.test(l))
    .slice(-5)
    .join('\n');
}

/**
 * @param {{ binary?: string | null, timeoutMs?: number, model?: string, tmpRoot?: string, env?: NodeJS.ProcessEnv }} [options]
 * @returns {LlmProvider}
 */
function createKiroCliProvider(options = {}) {
  const env = options.env || process.env;
  const binary = options.binary === undefined ? findKiroCli(env) : options.binary;
  const timeoutMs = options.timeoutMs ?? 60000;
  const tmpRoot = options.tmpRoot || os.tmpdir();
  let status;

  function capabilities() {
    status ??= new Promise((resolve) => {
      const base = { promptCache: 'none', jsonSchema: false };
      if (!binary) return resolve({ ...base, available: false, reason: 'kiro-cli was not found. Install it and run kiro-cli login.' });
      execFile(binary, ['whoami'], { timeout: 10000, env }, (err) =>
        resolve(err ? { ...base, available: false, reason: 'kiro-cli is not logged in. Run kiro-cli login.' } : { ...base, available: true }),
      );
    });
    return status;
  }

  /** @param {LlmRequest} req */
  async function complete(req) {
    if (!binary) throw Error('kiro-cli was not found. Install it and run kiro-cli login.');
    const prompt = req.blocks.map((b) => b.text).join('\n\n');
    const files = req.workspace?.files;
    for (const f of files || [])
      if (typeof f.path !== 'string' || path.isAbsolute(f.path) || f.path.split(/[\\/]/).includes('..'))
        throw Error(`Workspace file path must stay inside the project: ${f.path}`);
    const dir = await fs.mkdtemp(path.join(tmpRoot, 'boobug-kiro-'));
    const started = Date.now();
    try {
      const agent = files ? EXPLORE_AGENT : AGENT;
      await fs.mkdir(path.join(dir, '.kiro', 'agents'), { recursive: true });
      await fs.writeFile(path.join(dir, '.kiro', 'agents', agent + '.json'), JSON.stringify(files ? EXPLORE_CONFIG : AGENT_CONFIG));
      for (const f of files || []) {
        await fs.mkdir(path.dirname(path.join(dir, f.path)), { recursive: true });
        await fs.writeFile(path.join(dir, f.path), f.text);
      }
      const args = ['chat', '--v3', '--no-interactive', '--agent', agent];
      const model = req.model || options.model;
      if (model) args.push('--model', model);
      const text = await new Promise((resolve, reject) => {
        const child = spawn(binary, args, { cwd: dir, env, stdio: ['pipe', 'pipe', 'pipe'] });
        let out = '',
          err = '',
          settled = false;
        const finish = (fn, value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          req.signal?.removeEventListener('abort', onAbort);
          fn(value);
        };
        const stop = () => {
          child.kill('SIGTERM');
          setTimeout(() => child.kill('SIGKILL'), 2000).unref();
        };
        const limit = req.timeoutMs ?? timeoutMs;
        const timer = setTimeout(() => {
          stop();
          finish(reject, Error(`kiro-cli did not answer within ${Math.round(limit / 1000)} s.`));
        }, limit);
        const onAbort = () => {
          stop();
          const e = Error('The model call was cancelled.');
          e.name = 'AbortError';
          finish(reject, e);
        };
        if (req.signal?.aborted) return onAbort();
        req.signal?.addEventListener('abort', onAbort, { once: true });
        child.stdout.on('data', (d) => {
          if (out.length < MAX_STDOUT) out += d;
        });
        child.stderr.on('data', (d) => {
          if (err.length < MAX_STDERR) err += d;
        });
        child.once('error', (e) => finish(reject, Error(`kiro-cli could not start: ${e.message}`)));
        child.once('close', (code) => {
          if (code === 0) finish(resolve, out);
          else finish(reject, Error(`kiro-cli exited with ${code}${stderrTail(err) ? ': ' + stderrTail(err) : ''}`));
        });
        child.stdin.on('error', () => {});
        child.stdin.end(prompt);
      });
      return { text, ms: Date.now() - started };
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }

  return { id: 'kiro-cli', kind: 'cli', capabilities, complete };
}

module.exports = { createKiroCliProvider, findKiroCli, AGENT, AGENT_CONFIG, EXPLORE_AGENT, EXPLORE_CONFIG };

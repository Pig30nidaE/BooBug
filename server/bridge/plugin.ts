// Vite plugin: serves the bridge on the dev server, so `pnpm start` (or `pnpm dev`) runs it with the app.
//   GET  /bridge/health  -> NativeHealth
//   POST /bridge/run     -> NativeRunResult (body: NativeRunRequest)
//   POST /bridge/check   -> NativeCheckResult (body: NativeRunRequest; clang -fsyntax-only)
//   GET  /bridge/headers?q=… -> { headers: string[] } (clang's <...> include path, headers.ts)
//   GET  /bridge/terminal/stream?channel=program|shell -> ndjson TerminalEvent stream
//   POST /bridge/terminal/{input,eof,open,resize}      -> { ok } (terminal.ts)
// Terminal routes also need a local Host header; the shell needs BOOBUG_SHELL=1.
// The bridge runs C code on this computer, so it only answers requests from the app itself:
// the Origin must be this dev server (or absent) and the X-BooBug header must be set, which a
// cross-site form or simple fetch cannot send without a CORS preflight that is never granted.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import type { LiveCommandRequest, LiveStartRequest, NativeRunRequest } from '../../src/state/native/protocol.ts';
import { parseWriteMemory } from '../../src/state/mem-edit.ts';
import { parseSetValue } from '../../src/state/value-edit.ts';
import { searchHeaders } from './headers.ts';
import { LiveLldbManager } from './live-session.ts';
import {
  isFolderProbe, isLocalHost, locateFolder, ShellManager, shellEnabled, type TerminalHub,
} from './terminal.ts';
import { checkNative, runNative, tools } from './trace.ts';

const MAX_BODY = 8 * 2 ** 20;

export function isTrustedRequest(req: IncomingMessage): boolean {
  if (req.headers['x-boobug'] !== '1') return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  try {
    const url = new URL(origin);
    return (
      (url.hostname === '127.0.0.1' || url.hostname === 'localhost') &&
      url.host === req.headers.host
    );
  } catch {
    return false;
  }
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('Request too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function isRunRequest(value: unknown): value is NativeRunRequest {
  const r = value as NativeRunRequest;
  const file = (f: unknown) =>
    typeof f === 'object' && f !== null && typeof (f as { path: unknown }).path === 'string' &&
    typeof (f as { text: unknown }).text === 'string';
  return (
    typeof r === 'object' && r !== null && file(r.main) && Array.isArray(r.files) &&
    r.files.every(file) && typeof r.stdin === 'string'
  );
}

// One run at a time: lldb-dap sessions are heavy and a second click should wait, not pile up.
let running: Promise<unknown> = Promise.resolve();
let checking: Promise<unknown> = Promise.resolve();
const live = new LiveLldbManager();
const MAX_INPUT = 64 * 1024;

// Streams a terminal's events as one JSON object per line until the browser disconnects.
function streamTerminal(req: IncomingMessage, res: ServerResponse, hub: TerminalHub): void {
  res.writeHead(200, {
    'Content-Type': 'application/x-ndjson',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  const stop = hub.subscribe((event) => res.write(`${JSON.stringify(event)}\n`));
  // An empty line now and then keeps idle connections open.
  const ping = setInterval(() => res.write('\n'), 25_000);
  req.on('close', () => {
    clearInterval(ping);
    stop();
  });
}

function size(value: unknown): { cols: number; rows: number } | null {
  const v = value as { cols?: unknown; rows?: unknown };
  if (typeof v !== 'object' || v === null) return null;
  const cols = Number(v.cols);
  const rows = Number(v.rows);
  return Number.isInteger(cols) && Number.isInteger(rows) && cols > 1 && cols <= 1000 && rows > 0 && rows <= 500
    ? { cols, rows } : null;
}

export function bridgePlugin(): Plugin {
  return {
    name: 'boobug-bridge',
    configureServer(server) {
      const shell = shellEnabled() ? new ShellManager(server.config.root) : null;
      server.httpServer?.once('close', () => {
        void live.stop();
        shell?.stop();
      });
      server.middlewares.use('/bridge', (req, res) => {
        void (async () => {
          if (!isTrustedRequest(req)) return send(res, 403, { error: 'Forbidden' });
          if (req.method === 'GET' && req.url === '/health') {
            return send(res, 200, { ...(await tools()), shell: shell !== null });
          }
          if (req.method === 'GET' && req.url?.startsWith('/headers?')) {
            const query = new URL(req.url, 'http://bridge').searchParams.get('q') ?? '';
            return send(res, 200, { headers: await searchHeaders(query) });
          }
          if (req.url?.startsWith('/terminal/')) {
            if (!isLocalHost(req.headers.host)) return send(res, 403, { error: 'Forbidden' });
            const url = new URL(req.url, 'http://bridge');
            const channel = url.searchParams.get('channel');
            if (req.method === 'GET' && url.pathname === '/terminal/stream') {
              if (channel === 'program') return streamTerminal(req, res, live.program);
              if (channel === 'shell' && shell !== null) return streamTerminal(req, res, shell.hub);
              return send(res, 403, { error: 'Start the dev server with BOOBUG_SHELL=1 to open a shell.' });
            }
            if (req.method !== 'POST') return send(res, 404, { error: 'Not found' });
            let body: unknown;
            try {
              body = JSON.parse(await readBody(req));
            } catch {
              return send(res, 400, { error: 'Bad JSON' });
            }
            const b = body as { channel?: unknown; data?: unknown };
            if (url.pathname === '/terminal/input') {
              if (typeof b.data !== 'string' || b.data.length > MAX_INPUT) return send(res, 400, { error: 'Bad input' });
              if (b.channel === 'program') return send(res, 200, await live.input(b.data));
              if (b.channel === 'shell' && shell !== null) {
                shell.write(b.data);
                return send(res, 200, { ok: true });
              }
              return send(res, 403, { error: 'Forbidden' });
            }
            if (url.pathname === '/terminal/eof' && b.channel === 'program') {
              return send(res, 200, await live.endInput());
            }
            if (shell === null) return send(res, 403, { error: 'Forbidden' });
            const dims = size(body);
            if (dims === null) return send(res, 400, { error: 'Bad size' });
            if (url.pathname === '/terminal/open') {
              // The shell works in the project folder open in the app when it is found on disk.
              const probe = (body as { folder?: unknown }).folder;
              const workDir = isFolderProbe(probe) ? await locateFolder(probe) : null;
              await shell.open(dims.cols, dims.rows, workDir);
              return send(res, 200, { ok: true, cwd: shell.folder, found: workDir !== null });
            }
            if (url.pathname === '/terminal/resize') {
              shell.resize(dims.cols, dims.rows);
              return send(res, 200, { ok: true });
            }
            return send(res, 404, { error: 'Not found' });
          }
          if (req.method === 'POST' && req.url === '/run') {
            let body: unknown;
            try {
              body = JSON.parse(await readBody(req));
            } catch {
              return send(res, 400, { error: 'Bad JSON' });
            }
            if (!isRunRequest(body)) return send(res, 400, { error: 'Bad request' });
            const job = running.then(() => runNative(body));
            running = job.catch(() => {});
            return send(res, 200, await job);
          }
          if (req.method === 'POST' && req.url === '/check') {
            let body: unknown;
            try {
              body = JSON.parse(await readBody(req));
            } catch {
              return send(res, 400, { error: 'Bad JSON' });
            }
            if (!isRunRequest(body)) return send(res, 400, { error: 'Bad request' });
            // Checks are quick and run on their own queue, so typing never waits behind a run.
            const job = checking.then(() => checkNative(body));
            checking = job.catch(() => {});
            return send(res, 200, await job);
          }
          if (req.method === 'POST' && req.url === '/live/start') {
            let body: unknown;
            try {
              body = JSON.parse(await readBody(req));
            } catch {
              return send(res, 400, { error: 'Bad JSON' });
            }
            const parsed = body as Partial<LiveStartRequest>;
            if (typeof parsed !== 'object' || parsed === null || !isRunRequest(parsed.request)) {
              return send(res, 400, { error: 'Bad request' });
            }
            const job = running.then(() => live.start(parsed as LiveStartRequest));
            running = job.catch(() => {});
            return send(res, 200, await job);
          }
          if (req.method === 'POST' && req.url === '/live/command') {
            let body: unknown;
            try {
              body = JSON.parse(await readBody(req));
            } catch {
              return send(res, 400, { error: 'Bad JSON' });
            }
            const parsed = body as Partial<LiveCommandRequest>;
            if (
              typeof parsed !== 'object' ||
              parsed === null ||
              typeof parsed.sessionId !== 'string' ||
              typeof parsed.command !== 'object' ||
              parsed.command === null
            ) {
              return send(res, 400, { error: 'Bad request' });
            }
            let command = parsed.command;
            if (command.kind === 'setValue') {
              // Re-check the untrusted body; only the sanitized fields go on to LLDB (12.4).
              const setValue = parseSetValue(command);
              if (setValue === null) return send(res, 400, { error: 'Bad request' });
              command = setValue;
            } else if (command.kind === 'writeMemory') {
              // Same re-check for memory writes: only a valid address and byte list reach LLDB (12.4, 12.7).
              const writeMemory = parseWriteMemory(command);
              if (writeMemory === null) return send(res, 400, { error: 'Bad request' });
              command = writeMemory;
            }
            const sessionId = parsed.sessionId;
            const job = running.then(() => live.command(sessionId, command));
            running = job.catch(() => {});
            return send(res, 200, await job);
          }
          if (req.method === 'POST' && req.url === '/live/stop') {
            let sessionId: string | undefined;
            try {
              const parsed = JSON.parse(await readBody(req)) as { sessionId?: string };
              sessionId = parsed?.sessionId;
            } catch {
              sessionId = undefined;
            }
            await live.stop(sessionId);
            return send(res, 200, { ok: true });
          }
          return send(res, 404, { error: 'Not found' });
        })().catch((error: unknown) => send(res, 500, { error: String(error) }));
      });
    },
  };
}

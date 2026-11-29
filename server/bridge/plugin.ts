// Vite plugin: serves the bridge on the dev server, so `pnpm dev` runs it with the app.
//   GET  /bridge/health  -> NativeHealth
//   POST /bridge/run     -> NativeRunResult (body: NativeRunRequest)
//   POST /bridge/check   -> NativeCheckResult (body: NativeRunRequest; clang -fsyntax-only)
// The bridge runs C code on this computer, so it only answers requests from the app itself:
// the Origin must be this dev server (or absent) and the X-BooBug header must be set, which a
// cross-site form or simple fetch cannot send without a CORS preflight that is never granted.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import type { LiveCommandRequest, LiveStartRequest, NativeRunRequest } from '../../src/state/native/protocol.ts';
import { LiveLldbManager } from './live-session.ts';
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

export function bridgePlugin(): Plugin {
  return {
    name: 'boobug-bridge',
    configureServer(server) {
      server.httpServer?.once('close', () => {
        void live.stop();
      });
      server.middlewares.use('/bridge', (req, res) => {
        void (async () => {
          if (!isTrustedRequest(req)) return send(res, 403, { error: 'Forbidden' });
          if (req.method === 'GET' && req.url === '/health') return send(res, 200, await tools());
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
            const job = running.then(() => live.command(parsed.sessionId!, parsed.command!));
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

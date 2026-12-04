// Browser client of the local bridge (server/bridge/plugin.ts on the dev server).
import { actions } from '../state/app-store.ts';
import type {
  LiveCommand,
  LiveReenterTarget,
  LiveSessionResult,
  NativeCheckResult,
  NativeHealth,
  NativeRunRequest,
  NativeRunResult,
} from '../state/native/protocol.ts';
import type { NativeRunner } from '../state/native/native-run.ts';

const HEADERS = { 'Content-Type': 'application/json', 'X-BooBug': '1' };

export async function checkBridge(): Promise<NativeHealth | null> {
  try {
    const res = await fetch('/bridge/health', { headers: HEADERS });
    if (!res.ok) return null;
    return (await res.json()) as NativeHealth;
  } catch {
    return null;
  }
}

export const bridgeRunner: NativeRunner = {
  async run(request: NativeRunRequest): Promise<NativeRunResult> {
    const res = await fetch('/bridge/run', { method: 'POST', headers: HEADERS, body: JSON.stringify(request) });
    if (!res.ok) return { ok: false, stage: 'bridge', message: `Bridge answered ${res.status}` };
    return (await res.json()) as NativeRunResult;
  },
};

// clang -fsyntax-only of one file on the bridge, for the editor's problems.
export async function checkSyntax(request: NativeRunRequest): Promise<NativeCheckResult> {
  try {
    const res = await fetch('/bridge/check', { method: 'POST', headers: HEADERS, body: JSON.stringify(request) });
    if (!res.ok) return { ok: false, message: `Bridge answered ${res.status}` };
    return (await res.json()) as NativeCheckResult;
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

// Marks the bridge available when clang and lldb-dap both answered.
export async function connectBridge(): Promise<void> {
  const health = await checkBridge();
  actions.setNativeAvailable(health !== null && health.clang !== null && health.lldbDap !== null);
}

// Live interactive LLDB endpoints (jump, until, thread return, expr, breakpoints, hitCondition re-entry).
export async function startLiveLldb(
  request: NativeRunRequest,
  options: {
    targetStep?: number;
    target?: LiveReenterTarget;
    breakpoints?: Readonly<Record<string, readonly number[]>>;
  } = {},
): Promise<LiveSessionResult> {
  const res = await fetch('/bridge/live/start', {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify({ request, ...options }),
  });
  if (!res.ok) return { ok: false, stage: 'bridge', message: `Bridge answered ${res.status}` };
  return (await res.json()) as LiveSessionResult;
}

export async function sendLiveLldbCommand(
  sessionId: string,
  command: LiveCommand,
): Promise<LiveSessionResult> {
  const res = await fetch('/bridge/live/command', {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify({ sessionId, command }),
  });
  if (!res.ok) return { ok: false, stage: 'bridge', message: `Bridge answered ${res.status}` };
  return (await res.json()) as LiveSessionResult;
}

export async function stopLiveLldb(sessionId?: string): Promise<void> {
  await fetch('/bridge/live/stop', {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify(sessionId === undefined ? {} : { sessionId }),
  }).catch(() => {});
}

// Headers clang can find with `#include <…>` that match `query`, best first. Null without the
// bridge (static build), so the caller falls back to its built-in list.
export async function searchSystemHeaders(query: string): Promise<string[] | null> {
  try {
    const res = await fetch(`/bridge/headers?q=${encodeURIComponent(query)}`, { headers: HEADERS });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    const list = (body as { headers?: unknown }).headers;
    return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : null;
  } catch {
    return null;
  }
}

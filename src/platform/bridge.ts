// Browser client of the local bridge (server/bridge/plugin.ts on the dev server).
import { actions } from '../state/app-store.ts';
import type { NativeHealth, NativeRunRequest, NativeRunResult } from '../state/native/protocol.ts';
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

// Marks the bridge available when clang and lldb-dap both answered.
export async function connectBridge(): Promise<void> {
  const health = await checkBridge();
  actions.setNativeAvailable(health !== null && health.clang !== null && health.lldbDap !== null);
}

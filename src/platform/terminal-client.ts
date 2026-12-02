// Browser side of the bridge terminals (server/bridge/terminal.ts): an ndjson event stream and
// small POSTs for input, end of input and the shell's size.
import type { TerminalChannel, TerminalEvent, WorkingFolder } from '../state/native/protocol.ts';

const HEADERS = { 'Content-Type': 'application/json', 'X-BooBug': '1' };

function isEvent(value: unknown): value is TerminalEvent {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.data === 'string' || v.reset === true || 'exit' in v;
}

// Reads a terminal's events until `signal` aborts. Reconnects after a dropped connection.
// `onError` gets the server's reason when it refuses (for example the shell is off).
export function connectTerminal(
  channel: TerminalChannel,
  onEvent: (event: TerminalEvent) => void,
  onError: (message: string) => void,
  signal: AbortSignal,
): void {
  void (async () => {
    while (!signal.aborted) {
      try {
        const res = await fetch(`/bridge/terminal/stream?channel=${channel}`, { headers: HEADERS, signal });
        if (!res.ok || res.body === null) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          onError(body?.error ?? `Bridge answered ${res.status}`);
          return;
        }
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let rest = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          rest += value;
          const lines = rest.split('\n');
          rest = lines.pop() ?? '';
          for (const line of lines) {
            if (line.trim() === '') continue;
            const event: unknown = JSON.parse(line);
            if (isEvent(event)) onEvent(event);
          }
        }
      } catch {
        if (signal.aborted) return;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  })();
}

export interface ShellOpened {
  readonly ok: boolean;
  readonly message?: string;
  // The folder the shell works in, and whether it is the open project folder found on disk.
  readonly cwd?: string;
  readonly found?: boolean;
}

async function post(path: string, body: unknown): Promise<ShellOpened> {
  try {
    const res = await fetch(`/bridge/terminal/${path}`, {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify(body),
    });
    const parsed = (await res.json().catch(() => null)) as
      | (ShellOpened & { error?: string })
      | null;
    return {
      ok: res.ok && parsed?.ok === true,
      message: parsed?.message ?? parsed?.error,
      ...(typeof parsed?.cwd === 'string' ? { cwd: parsed.cwd } : {}),
      ...(typeof parsed?.found === 'boolean' ? { found: parsed.found } : {}),
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

export const terminalBridge = {
  input: (channel: TerminalChannel, data: string) => post('input', { channel, data }),
  endInput: () => post('eof', { channel: 'program' }),
  openShell: (cols: number, rows: number, folder: WorkingFolder | null) =>
    post('open', folder === null ? { cols, rows } : { cols, rows, folder }),
  resizeShell: (cols: number, rows: number) => post('resize', { cols, rows }),
};

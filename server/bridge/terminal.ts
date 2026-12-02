// Terminals of the dev server: the debugged program's output and input (live LLDB), and an
// optional login shell (BOOBUG_SHELL=1). Output goes to browsers as an ndjson stream.
import { chmod, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { IPty } from 'node-pty';
import type { TerminalEvent } from '../../src/state/native/protocol.ts';

export type { TerminalEvent };

// Keeps recent output so a browser that connects later sees it, and fans events out.
export class TerminalHub {
  private buffer = '';
  private readonly listeners = new Set<(event: TerminalEvent) => void>();
  private readonly limit: number;

  constructor(limit = 64 * 1024) {
    this.limit = limit;
  }

  get text(): string {
    return this.buffer;
  }

  write(data: string): void {
    if (data.length === 0) return;
    this.buffer = (this.buffer + data).slice(-this.limit);
    this.emit({ data });
  }

  reset(): void {
    this.buffer = '';
    this.emit({ reset: true });
  }

  exit(code: number | null): void {
    this.emit({ exit: code });
  }

  // Sends the kept output first, then live events. Returns the unsubscribe function.
  subscribe(listener: (event: TerminalEvent) => void): () => void {
    if (this.buffer.length > 0) listener({ data: this.buffer });
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: TerminalEvent): void {
    for (const listener of [...this.listeners]) listener(event);
  }
}

// node-pty 1.1.0 ships its macOS spawn-helper without the execute bit; spawning then fails
// with "posix_spawnp failed".
async function ensureSpawnHelper(): Promise<void> {
  const require = createRequire(import.meta.url);
  const root = path.dirname(require.resolve('node-pty/package.json'));
  const helper = path.join(root, 'prebuilds', `${process.platform}-${process.arch}`, 'spawn-helper');
  const info = await stat(helper).catch(() => null);
  if (info !== null && (info.mode & 0o111) === 0) await chmod(helper, info.mode | 0o755);
}

export function shellEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.BOOBUG_SHELL === '1';
}

// One login shell in the repository folder, kept while the dev server runs.
export class ShellManager {
  readonly hub = new TerminalHub();
  private pty: IPty | null = null;
  private starting: Promise<void> | null = null;
  private readonly cwd: string;

  constructor(cwd: string) {
    this.cwd = cwd;
  }

  get running(): boolean {
    return this.pty !== null;
  }

  async open(cols: number, rows: number): Promise<void> {
    if (this.pty !== null) {
      this.resize(cols, rows);
      return;
    }
    this.starting ??= this.spawn(cols, rows).finally(() => {
      this.starting = null;
    });
    await this.starting;
  }

  private async spawn(cols: number, rows: number): Promise<void> {
    await ensureSpawnHelper();
    const pty = await import('node-pty');
    const shell = process.env.SHELL ?? '/bin/zsh';
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (value !== undefined && key !== 'BOOBUG_SHELL') env[key] = value;
    }
    env.TERM = 'xterm-256color';
    env.COLORTERM = 'truecolor';
    const term = pty.spawn(shell, ['-l'], { name: 'xterm-256color', cols, rows, cwd: this.cwd, env });
    this.pty = term;
    this.hub.reset();
    term.onData((data) => this.hub.write(data));
    term.onExit(({ exitCode }) => {
      if (this.pty === term) this.pty = null;
      this.hub.write(`\r\n[shell exited with ${exitCode}]\r\n`);
      this.hub.exit(exitCode);
    });
  }

  write(data: string): void {
    this.pty?.write(data);
  }

  resize(cols: number, rows: number): void {
    if (this.pty === null || cols < 2 || rows < 1) return;
    this.pty.resize(Math.floor(cols), Math.floor(rows));
  }

  stop(): void {
    const term = this.pty;
    this.pty = null;
    term?.kill();
  }
}

// The Host header names this computer, so another site cannot reach the bridge through a
// DNS name that points to 127.0.0.1 (DNS rebinding).
export function isLocalHost(host: string | undefined): boolean {
  if (host === undefined) return false;
  const name = host.replace(/:\d+$/, '');
  return name === '127.0.0.1' || name === 'localhost' || name === '[::1]';
}

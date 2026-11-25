// Minimal Debug Adapter Protocol client for lldb-dap: Content-Length framed JSON over stdio.
// Ported from feat/lldb-reach src/dap.cjs.
import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';

interface Pending {
  resolve(body: Record<string, unknown>): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

export class DapClient extends EventEmitter {
  private seq = 0;
  private readonly pending = new Map<number, Pending>();
  private buffer = Buffer.alloc(0);
  private readonly child: ChildProcessWithoutNullStreams;
  closed = false;

  constructor(executable: string) {
    super();
    this.child = spawn(executable, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stdout.on('data', (chunk: Buffer) => this.read(chunk));
    this.child.stderr.on('data', (chunk: Buffer) => this.emit('diagnostic', String(chunk)));
    this.child.stdin.on('error', (err) => this.fail(err));
    this.child.once('error', (err) => this.fail(err));
    this.child.once('close', (code) => this.fail(new Error(`lldb-dap closed (${code})`)));
  }

  private fail(error: Error): void {
    if (this.closed) return;
    this.closed = true;
    for (const call of this.pending.values()) {
      clearTimeout(call.timer);
      call.reject(error);
    }
    this.pending.clear();
    this.emit('closed', error);
  }

  private read(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length > 0) {
      const header = this.buffer.indexOf('\r\n\r\n');
      if (header < 0) return;
      const match = /Content-Length:\s*(\d+)/i.exec(this.buffer.toString('ascii', 0, header));
      if (match === null) {
        this.fail(new Error('Invalid lldb-dap frame'));
        this.child.kill();
        return;
      }
      const end = header + 4 + Number(match[1]);
      if (this.buffer.length < end) return;
      const msg = JSON.parse(this.buffer.toString('utf8', header + 4, end));
      this.buffer = this.buffer.subarray(end);
      if (msg.type === 'event') this.emit('event', msg.event, msg.body ?? {});
      if (msg.type === 'response') {
        const call = this.pending.get(msg.request_seq);
        if (call === undefined) continue;
        clearTimeout(call.timer);
        this.pending.delete(msg.request_seq);
        if (msg.success) call.resolve(msg.body ?? {});
        else call.reject(new Error(msg.message || `${msg.command} failed`));
      }
    }
  }

  request<T = Record<string, unknown>>(command: string, args: object = {}, timeoutMs = 20_000): Promise<T> {
    if (this.closed) return Promise.reject(new Error('Debug session ended'));
    const seq = ++this.seq;
    const data = Buffer.from(JSON.stringify({ seq, type: 'request', command, arguments: args }));
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(seq);
        reject(new Error(`${command} timed out`));
      }, timeoutMs);
      this.pending.set(seq, { resolve: resolve as Pending['resolve'], reject, timer });
      this.child.stdin.write(Buffer.concat([Buffer.from(`Content-Length: ${data.length}\r\n\r\n`), data]));
    });
  }

  // Resolves with the body of the next event of one of these names.
  waitFor(names: readonly string[], timeoutMs = 20_000): Promise<{ event: string; body: Record<string, unknown> }> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.off('event', onEvent);
        reject(new Error(`timed out waiting for ${names.join('/')}`));
      }, timeoutMs);
      const onEvent = (event: string, body: Record<string, unknown>) => {
        if (!names.includes(event)) return;
        clearTimeout(timer);
        this.off('event', onEvent);
        resolve({ event, body });
      };
      this.on('event', onEvent);
    });
  }

  kill(): void {
    this.child.kill();
  }
}

const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');

// LLDB-DAP speaks Content-Length framed JSON on its standard streams.
class Adapter extends EventEmitter {
  constructor(executable) {
    super();
    this.seq = 0;
    this.pending = new Map();
    this.buffer = Buffer.alloc(0);
    this.child = spawn(executable, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stdout.on('data', (chunk) => this.read(chunk));
    this.child.stderr.on('data', (chunk) =>
      this.emit('diagnostic', String(chunk)),
    );
    this.child.stdin.on('error', (err) => this.fail(err));
    this.child.once('error', (err) => this.fail(err));
    this.child.once('close', (code) =>
      this.fail(Error('LLDB-DAP closed (' + code + ')')),
    );
  }
  fail(error) {
    if (this.closed) return;
    this.closed = true;
    for (const call of this.pending.values()) {
      clearTimeout(call.timer);
      call.reject(error);
    }
    this.pending.clear();
    this.emit('closed', error);
  }
  read(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length) {
      const header = this.buffer.indexOf('\r\n\r\n');
      if (header < 0) return;
      const match = /Content-Length:\s*(\d+)/i.exec(
        this.buffer.toString('ascii', 0, header),
      );
      if (!match) {
        this.fail(Error('Invalid LLDB-DAP frame'));
        this.child.kill();
        return;
      }
      const end = header + 4 + Number(match[1]);
      if (this.buffer.length < end) return;
      const msg = JSON.parse(this.buffer.toString('utf8', header + 4, end));
      this.buffer = this.buffer.subarray(end);
      if (msg.type === 'event') this.emit('event', msg.event, msg.body || {});
      if (msg.type === 'response') {
        const call = this.pending.get(msg.request_seq);
        if (!call) continue;
        clearTimeout(call.timer);
        this.pending.delete(msg.request_seq);
        if (msg.success) call.resolve(msg.body || {});
        else call.reject(Error(msg.message || msg.command + ' failed'));
      }
    }
  }
  request(command, args = {}) {
    if (this.closed) return Promise.reject(Error('Debug session ended'));
    const seq = ++this.seq;
    const data = Buffer.from(
      JSON.stringify({ seq, type: 'request', command, arguments: args }),
    );
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(seq);
        reject(Error(command + ' timed out'));
      }, 20000);
      this.pending.set(seq, { resolve, reject, timer });
      this.child.stdin.write(
        Buffer.concat([
          Buffer.from('Content-Length: ' + data.length + '\r\n\r\n'),
          data,
        ]),
      );
    });
  }
}
module.exports = { Adapter };

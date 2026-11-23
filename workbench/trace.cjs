const fs = require('node:fs');
const { symbolKey } = require('../src/project.cjs');
const { observation } = require('../src/store-observations.cjs');
class Trace {
  constructor(build, emit) {
    this.build = build;
    this.emit = emit;
    this.offset = 0;
    this.tail = '';
    this.fd = fs.openSync(build.log, 'r');
    this.timer = setInterval(() => this.read(), 45);
  }
  read() {
    if (this.fd === undefined) return;
    const bytes = fs.fstatSync(this.fd).size - this.offset;
    if (!bytes) return;
    const buf = Buffer.alloc(bytes);
    const n = fs.readSync(this.fd, buf, 0, bytes, this.offset);
    this.offset += n;
    const rows = (this.tail + buf.toString('ascii', 0, n)).split('\n');
    this.tail = rows.pop();
    const events = [];
    for (const row of rows) {
      const [kind, tid, pc, ptr, size, stamp, value, from] = row.split(' ');
      if (kind === 'limit') {
        this.emit({ type: 'limit' });
        continue;
      }
      const loc = this.build.location(parseInt(pc, 16));
      if (!loc.file) continue;
      events.push({
        ...observation(kind,size,value,from,this.build.sites),
        returnTo: kind === 'exit' ? returnSite(this.build, ptr) : undefined,
        thread: parseInt(tid, 16),
        fn: symbolKey(loc.file, loc.fn),
        file: loc.file,
        line: loc.line,
        ptr: '0x' + ptr,
        bytes: Number(size),
        timeUs: stamp ? Number(stamp) : undefined,
      });
    }
    if (events.length) this.emit({ type: 'trace', events });
  }
  close() {
    clearInterval(this.timer);
    this.read();
    if (this.fd !== undefined) fs.closeSync(this.fd);
    this.fd = undefined;
  }
}
function returnSite(build, offset) {
  if (!parseInt(offset, 16)) return;
  const loc = build.location(parseInt(offset, 16));
  if (loc.file) return { ...loc, fn: symbolKey(loc.file, loc.fn) };
}
module.exports = { Trace };

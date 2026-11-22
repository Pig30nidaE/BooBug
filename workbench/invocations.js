// Store one parent link per entry and one head change per push/pop.
// A replay seek costs a binary search plus the visible thread's call depth.
export class Invocations {
  constructor() {
    this.threads = new Map();
    this.cursor = 0;
  }
  append(events) {
    for (const event of events) {
      const at = ++this.cursor;
      if (!['enter', 'exit', 'thread-start', 'thread-exit'].includes(event.kind)) continue;
      const id = event.thread;
      if (!this.threads.has(id)) this.threads.set(id, []);
      const changes = this.threads.get(id);
      const head = changes.at(-1)?.head;
      let next;
      if (event.kind === 'enter')
        next = {id: at, fn: event.fn, parent: head, depth: (head?.depth || 0) + 1};
      else if (event.kind === 'exit' && head?.fn === event.fn) next = head.parent;
      changes.push({at, head: next});
    }
  }
  stack(thread, cursor) {
    const changes = this.threads.get(thread) || [];
    let lo = 0, hi = changes.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (changes[mid].at <= cursor) lo = mid + 1;
      else hi = mid;
    }
    const rows = [];
    for (let call = changes[lo - 1]?.head; call; call = call.parent) rows.push(call);
    return rows;
  }
}

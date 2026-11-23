// Store one parent link per entry and one head change per push/pop.
// A replay seek costs a binary search plus the visible thread's call depth.
export class Invocations {
  constructor() {
    this.threads = new Map();
    this.moves = new Map();
    this.activeCounts = new Map();
    this.cursor = 0;
  }
  append(events) {
    for (const event of events) {
      const at = ++this.cursor;
      if (!['enter', 'exit', 'thread-start', 'thread-exit'].includes(event.kind)) continue;
      const id = event.thread;
      if (!this.threads.has(id)) {
        this.threads.set(id, []);
        this.moves.set(id, []);
        this.activeCounts.set(id, new Map());
      }
      const changes = this.threads.get(id);
      const head = changes.at(-1)?.head;
      const counts = this.activeCounts.get(id);
      let next;
      let move;
      if (event.kind === 'enter') {
        const invocation = (counts.get(event.fn) || 0) + 1;
        counts.set(event.fn, invocation);
        next = {id: at, fn: event.fn, parent: head, depth: (head?.depth || 0) + 1, invocation};
        move = {from: head?.fn, to: event.fn, kind: head ? 'call' : 'entry', line: event.line, invocation};
      } else if (event.kind === 'exit' && head?.fn === event.fn) {
        next = head.parent;
        if (head.invocation > 1) counts.set(head.fn, head.invocation - 1);
        else counts.delete(head.fn);
        if (next) move = {from: head.fn, to: next.fn, kind: 'return', invocation: head.invocation,
          line: event.returnTo?.fn === next.fn ? event.returnTo.line : undefined};
      } else counts.clear();
      if (move) this.moves.get(id).push({...move, at, thread: id, depth: next.depth});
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

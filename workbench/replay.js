// Cursors count consumed events. Stack entries identify invocations, including recursion.
export class Recording {
  constructor(events) {
    this.events = events;
    this.threads = new Map();
    this.edges = new Map();
    this.points = [];
    const stacks = new Map();
    for (const [i, e] of events.entries()) {
      const id = e.thread;
      if (!stacks.has(id)) {
        stacks.set(id, []);
        this.threads.set(id, []);
      }
      const stack = stacks.get(id);
      if (e.kind === 'thread-start') stack.length = 0;
      if (e.kind === 'enter') {
        const caller = stack.at(-1);
        if (caller && caller.fn !== e.fn) {
          const outgoing = this.edges.get(caller.fn) || new Map();
          outgoing.set(e.fn, (outgoing.get(e.fn) || 0) + 1);
          this.edges.set(caller.fn, outgoing);
        }
        stack.push({ fn: e.fn, call: i, parent: caller?.call });
      }
      const returning =
        e.kind === 'exit' &&
        stack.at(-1)?.fn === e.fn &&
        e.returnTo?.file &&
        e.returnTo.fn === stack.at(-2)?.fn;
      const site = returning ? e.returnTo : e,
        frame = stack.at(returning ? -2 : -1);
      const matches = frame?.fn === site.fn;
      const source =
        matches &&
        site.file &&
        site.line > 0 &&
        (returning || !['exit', 'thread-exit', 'leak', 'uaf'].includes(e.kind));
      const point = {
        index: i,
        frame: matches ? frame.call : null,
        parent: matches ? frame.parent : null,
        depth: matches ? stack.length - Number(!!returning) : null,
        site,
        returning: !!returning,
        source: !!source,
      };
      this.points.push(point);
      this.threads.get(id).push(i);
      if (e.kind === 'exit') {
        if (stack.at(-1)?.fn === e.fn) stack.pop();
        else stack.length = 0;
      }
      if (e.kind === 'thread-exit') stack.length = 0;
    }
  }
  last(cursor, thread) {
    const list = this.threads.get(thread);
    if (!list?.length) return -1;
    // Locate the last consumed event for this thread.
    let lo = 0,
      hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (list[mid] < cursor) lo = mid + 1;
      else hi = mid;
    }
    return lo ? list[lo - 1] : -1;
  }
  targets(cursor, thread, breaks) {
    const result = { into: null, over: null, outStep: null, continueBp: null };
    const base = this.last(cursor, thread);
    const first = this.points[base],
      start = first?.site;
    // The exit hook identifies the callee's definition, not its caller's next line.
    for (let i = cursor; i < this.events.length; i++) {
      const e = this.events[i],
        p = this.points[i];
      if (e.thread !== thread || !p.source) continue;
      if (!result.continueBp && breaks.get(p.site.file)?.has(p.site.line))
        result.continueBp = i + 1;
      if (!first || first.frame == null) continue;
      const different =
        p.returning ||
        p.frame !== first.frame ||
        p.site.line !== start.line ||
        p.site.file !== start.file;
      if (different && !result.into) result.into = i + 1;
      if (p.frame === first.parent && !result.outStep) result.outStep = i + 1;
      if (
        different &&
        !result.over &&
        (p.frame === first.frame || p.frame === first.parent)
      )
        result.over = i + 1;
      if (result.into && result.over && result.outStep && result.continueBp)
        break;
    }
    return result;
  }
  delay(i) {
    const a = this.events[i - 1]?.timeUs,
      b = this.events[i]?.timeUs;
    return Number.isFinite(a) && Number.isFinite(b)
      ? Math.max(32, Math.min(500, (b - a) / 1000))
      : 60;
  }
}

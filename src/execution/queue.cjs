// Priority job queue (design 13). Lower number runs first; equal priority runs in the order
// added. A key has at most one waiting job: adding the same key again keeps one job with the
// higher priority. A key that is running can be queued again (it reruns after it finishes).

/**
 * @param {{ concurrency?: number, onBusy?: () => void, onIdle?: () => void, onError?: (e: unknown, meta: any) => void }} [options]
 */
function createQueue({ concurrency = 2, onBusy, onIdle, onError } = {}) {
  const waiting = [];
  let running = 0,
    order = 0,
    busy = false;
  const idleWaiters = [];

  function setBusy(value) {
    if (busy === value) return;
    busy = value;
    if (value) onBusy?.();
    else {
      onIdle?.();
      for (const resolve of idleWaiters.splice(0)) resolve();
    }
  }

  function pump() {
    while (running < concurrency && waiting.length) {
      waiting.sort((a, b) => a.priority - b.priority || a.order - b.order);
      const job = waiting.shift();
      running++;
      Promise.resolve()
        .then(() => job.run())
        .catch((e) => onError?.(e, job.meta))
        .finally(() => {
          running--;
          job.done();
          pump();
        });
    }
    if (!running && !waiting.length) setBusy(false);
  }

  return {
    /** @returns {Promise<void>} resolves when the job has run or was cancelled */
    add(key, priority, run, meta = {}) {
      const queued = waiting.find((j) => j.key === key);
      if (queued) {
        queued.priority = Math.min(queued.priority, priority);
        queued.run = run;
        queued.meta = meta;
        return queued.promise;
      }
      let done;
      const promise = new Promise((resolve) => (done = resolve));
      waiting.push({ key, priority, run, meta, order: order++, done, promise });
      setBusy(true);
      pump();
      return promise;
    },
    /** Set the priority of a waiting job. */
    prioritize(key, priority) {
      const queued = waiting.find((j) => j.key === key);
      if (queued) queued.priority = priority;
    },
    /** Drop waiting jobs whose meta matches. Running jobs finish (their results are cached). */
    cancel(match) {
      for (let i = waiting.length - 1; i >= 0; i--)
        if (match(waiting[i].meta, waiting[i].key)) waiting.splice(i, 1)[0].done();
      if (!running && !waiting.length) setBusy(false);
    },
    size: () => waiting.length + running,
    /** Resolves when nothing is waiting or running. */
    idle: () => (busy ? new Promise((resolve) => idleWaiters.push(resolve)) : Promise.resolve()),
  };
}

module.exports = { createQueue };

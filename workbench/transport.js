import { Recording } from './replay.js';
import { planDistricts } from '../desktop/map-plan.js';
import { arrange } from '../desktop/room-layout.js';
const $ = (id) => document.getElementById(id);
const commands = ['into', 'over', 'outStep', 'continueBp'];
export class Transport {
  constructor(map, publish) {
    this.map = map;
    this.publish = publish;
    this.captures = [];
    this.speed = 1;
    this.cache = new Map();
    this.cursor = 0;
    this.active = false;
    this.playing = false;
    $('replay').onclick = () => (this.playing ? this.pause() : this.play());
    $('prev').onclick = () => this.seek(this.cursor - 1, true);
    $('next').onclick = () => this.seek(this.cursor + 1, true);
    $('time').oninput = () => this.seek(Number($('time').value));
    $('thread').onchange = () => this.selectThread(Number($('thread').value));
    $('speed').onchange = () => {
      this.speed = parseFloat($('speed').value);
      map.playbackSpeed = this.speed;
    };
    for (const cmd of commands)
      $(cmd).onclick = () => {
        const target = this.targets()[cmd];
        if (target != null) this.seek(target, true);
      };
    $('optimize').onclick = () => this.optimize();
    this.reset();
  }
  reset() {
    this.pause(false);
    this.record = null;
    this.active = false;
    this.cursor = 0;
    this.captures = [];
    this.thread = null;
    this.cache.clear();
    $('thread').replaceChildren();
    this.controls();
  }
  load(events, captures) {
    this.reset();
    this.captures = captures || [];
    if (!events.length) return;
    // A debugger can stop twice between two coverage hooks. Keep both observations.
    const merged = [],
      rawIndex = [];
    this.captures = [];
    const byCursor = new Map();
    for (const s of captures || []) {
      const group = byCursor.get(s.cursor) || [];
      group.push(s);
      byCursor.set(s.cursor, group);
    }
    for (let n = 0; n <= events.length; n++) {
      for (const s of byCursor.get(n) || []) {
        const observation = {
          ...s,
          kind: 'debug-stop',
          replayCursor: merged.length + 1,
        };
        this.captures.push(observation);
        merged.push(observation);
        rawIndex.push(n - 1);
      }
      if (n < events.length) {
        merged.push(events[n]);
        rawIndex.push(n);
      }
    }
    this.rawCount = events.length;
    this.rawIndex = rawIndex;
    this.record = new Recording(merged);
    for (const [id] of this.record.threads)
      $('thread').add(new Option(this.map.threadName(id), String(id)));
    this.thread = Number($('thread').value);
    this.controls();
  }
  targets() {
    if (!this.record) return {};
    const targets = this.record.targets(
      this.cursor,
      this.thread,
      this.map.fileBreakpoints,
    );
    const hit = this.captures.find(
      (s) =>
        s.breakpoint &&
        s.thread === this.thread &&
        s.replayCursor > this.cursor,
    );
    if (hit)
      targets.continueBp = Math.min(
        targets.continueBp ?? Infinity,
        hit.replayCursor,
      );
    return targets;
  }
  controls() {
    const count = this.record?.events.length || 0,
      enabled = !!count;
    $('time').max = count;
    $('time').value = this.cursor;
    $('time').disabled = !enabled;
    $('replay').disabled = !enabled;
    $('replay').setAttribute('aria-pressed', String(this.playing));
    $('replayLabel').textContent = this.playing
      ? 'Pause replay'
      : this.active
        ? 'Play'
        : 'Replay';
    $('thread').disabled = !enabled;
    $('prev').disabled = !enabled || !this.cursor;
    $('next').disabled = !enabled || this.cursor >= count;
    const targets = enabled && !this.playing ? this.targets() : {};
    for (const k of commands) $(k).disabled = targets[k] == null;
    $('optimize').disabled = !enabled || this.layoutLocked;
    $('optimize').title = this.layoutLocked
      ? 'Optimize at the start or end of the recording'
      : 'Optimize room positions using recorded calls';
    const e = this.record?.events[this.cursor - 1],
      first = this.record?.events[0];
    $('time').setAttribute(
      'aria-valuetext',
      this.active && e
        ? this.cursor +
            ' of ' +
            count +
            ' · ' +
            e.kind +
            ' · ' +
            e.file.split('/').at(-1) +
            ':' +
            e.line
        : 'Start of recording',
    );
    $('cursor').title = $('time').getAttribute('aria-valuetext');
    const elapsed =
      e?.timeUs != null && first?.timeUs != null
        ? ' · ' + ((e.timeUs - first.timeUs) / 1e6).toFixed(2) + 's'
        : '';
    $('cursor').textContent = this.active
      ? this.cursor + ' / ' + count + elapsed
      : enabled ? 'Replay from start' : '0 / 0';
    if (enabled)
      $('count').textContent =
        this.rawCount +
        ' events' +
        (this.captures.length ? ' · ' + this.captures.length + ' stops' : '');
  }
  update() {
    const index = this.record.last(this.cursor, this.thread);
    const at = this.record.events[index];
    const snapshot = at?.kind === 'debug-stop' ? at : null;
    const p = this.record.points[index];
    const point =
      snapshot || (p ? { ...this.record.events[index], ...p.site } : null);
    this.publish(point, this.rawIndex[index] ?? -1, snapshot);
    this.controls();
  }
  pause(update = true) {
    cancelAnimationFrame(this.frame);
    this.playing = false;
    if (this.active) this.map.freezeMotion = true;
    if (update && this.active) this.update();
    else if (update) this.controls();
  }
  apply(i, seek) {
    this.map.observe(this.record.events[i], { seek });
    const capture = this.captures.find(
      (s) => s.replayCursor === i + 1 && s.thread === this.thread,
    );
    if (capture && !seek)
      for (const key of capture.changed || [])
        this.map.effects.set(
          'value:' + capture.fn + ':' + key,
          performance.now(),
        );
    if ((i + 1) % 512 === 0 && !this.cache.has(i + 1)) {
      if (this.cache.size >= 12)
        this.cache.delete(this.cache.keys().next().value);
      this.cache.set(i + 1, this.map.checkpoint());
    }
  }
  seek(n, animate = false) {
    if (!this.record) return;
    const previous = animate && this.active ? this.map.actors : null;
    this.pause(false);
    this.active = true;
    this.cursor = Math.max(0, Math.min(n, this.record.events.length));
    let at = 0;
    for (const key of this.cache.keys())
      if (key <= this.cursor && key > at) at = key;
    if (animate && at === this.cursor && at > 0) {
      at = 0;
      for (const key of this.cache.keys())
        if (key < this.cursor && key > at) at = key;
    }
    this.map.restore(this.cache.get(at));
    this.map.tracked = this.thread;
    for (let i = at; i < this.cursor; i++)
      this.apply(i, !animate || i !== this.cursor - 1);
    if (previous) this.map.resumeFrom(previous);
    if (animate) this.map.freezeMotion = false;
    this.update();
  }
  play() {
    if (!this.record) return;
    if (!this.active || this.cursor === this.record.events.length) this.seek(0);
    this.playing = true;
    this.map.freezeMotion = false;
    this.controls();
    let last = performance.now(),
      budget = 0;
    const tick = (now) => {
      if (!this.playing) return;
      budget += Math.min(now - last, 250) * this.speed;
      last = now;
      const before = this.cursor;
      while (
        this.cursor < this.record.events.length &&
        budget >= this.record.delay(this.cursor)
      ) {
        budget -= this.record.delay(this.cursor);
        this.apply(this.cursor++, false);
      }
      if (this.cursor !== before) this.update();
      if (this.cursor >= this.record.events.length) {
        this.pause();
        this.map.freezeMotion = false; // Let the last observed arrival finish.
        return;
      }
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }
  selectThread(id) {
    if (!this.record?.threads.has(id)) return;
    this.thread = id;
    $('thread').value = String(id);
    this.map.tracked = id;
    if (this.active) this.update();
    else this.controls();
  }
  seekRaw(cursor, thread) {
    if (!this.record || !Number.isInteger(cursor) || cursor < 1) return;
    // A later debugger stop can share the hook's index. Select the hook itself.
    const index = this.rawIndex.indexOf(cursor - 1);
    if (index < 0) return;
    if (thread != null) this.selectThread(thread);
    this.seek(index + 1, true);
  }
  get layoutLocked() {
    return this.playing || (this.active && this.cursor > 0 && this.cursor < this.record?.events.length);
  }
  optimize() {
    if (!this.record || this.layoutLocked) return;
    const defs = [...this.map.rooms.values()],
      previous = defs.map((r) => r.name);
    const districts =
      this.map.plan &&
      planDistricts(defs, 1, this.map.rooms, this.record.edges, this.map.plan);
    const plan = districts || arrange(defs, this.record.edges, previous);
    const changed = plan.after < plan.before;
    if (changed) {
      this.map.model(defs, plan.order, districts);
      this.cache.clear();
      if (this.active) this.seek(this.cursor);
      else {
        this.map.reset();
        for (const e of this.record.events) this.map.observe(e, { seek: true });
      }
    }
    $('notice').dataset.kind = 'layout';
    $('notice').hidden = false;
    $('notice').textContent = changed
      ? 'Weighted room distance ' +
        plan.before.toFixed(1) +
        ' → ' +
        plan.after.toFixed(1)
      : 'Current room positions already fit this recording.';
  }
}

import './memory-view.css';

const node = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
function upper(rows, at) {
  let lo = 0, hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (rows[mid].at <= at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
const startState = {count:0, bytes:0};
const duration = us => us < 1000 ? us + ' µs' : us < 1e6 ? (us/1000).toFixed(1) + ' ms' : (us/1e6).toFixed(2) + ' s';
function button(label, action, disabled = false) {
  const b = node('button', label);
  b.disabled = disabled;
  b.onclick = action;
  return b;
}

export class MemoryView {
  constructor(panel, actions) {
    this.panel = panel;
    this.actions = actions;
    this.reset([]);
  }
  reset(events) {
    this.rows = []; this.active = new Map(); this.changes = []; this.clocks = [];
    this.cursor = 0; this.page = 0; this.selected = null; this.key = null;
    this.append(events);
  }
  append(events) {
    for (const event of events) {
      const at = ++this.cursor;
      if (Number.isFinite(event.timeUs)) this.clocks.push({at, us:event.timeUs});
      const prior = this.active.get(event.ptr);
      const last = this.changes.at(-1) || startState;
      if (event.kind === 'alloc') {
        const row = {...event, number:this.rows.length + 1, at, start:at};
        this.rows.push(row); this.active.set(row.ptr, row);
        this.changes.push({at, count:last.count + 1, bytes:last.bytes + row.bytes});
      } else if (event.kind === 'free' && prior) {
        prior.release = {at, ...event};
        this.active.delete(event.ptr);
        this.changes.push({at, count:last.count - 1, bytes:last.bytes - prior.bytes});
      } else if (event.kind === 'leak' && prior) prior.leak = at;
    }
  }
  summary(cursor) { return this.changes[upper(this.changes, cursor)-1] || startState; }
  select(number) {
    this.selected = number;
    this.key = null;
    if (this.position && !this.panel.hidden) this.render(...this.position);
  }
  render(cursor, ended, truncated) {
    this.position = [cursor, ended, truncated];
    const count = upper(this.rows, cursor);
    const open = this.summary(cursor);
    let row = this.selected ? this.rows[this.selected-1] : null;
    if (row && row.at > cursor) row = null;
    if (row) this.page = Math.floor((count - row.number)/4);
    this.page = Math.max(0, Math.min(this.page, Math.ceil(count/4)-1));
    const rows = this.rows.slice(Math.max(0,count-this.page*4-4), count-this.page*4).reverse();
    if (!row) {
      // At exit surface an unresolved block first, even when newer blocks were freed.
      if (ended && !this.selected && this.page === 0) {
        row = [...this.active.values()].at(-1);
        if (row && !rows.includes(row)) {
          this.selected = row.number;
          return this.render(cursor, ended, truncated);
        }
      }
      row ||= rows[0];
    }
    const key = [cursor, ended, truncated, this.page, row?.number, this.actions.canSeek()].join('/');
    if (this.key === key) return;
    this.key = key;
    const state = item => item.release?.at <= cursor ? 'Freed' : item.leak <= cursor ? 'Confirmed leak'
      : ended && !truncated ? 'Unreleased at exit' : truncated ? 'No free recorded' : 'Allocated';
    const head = node('div', null, 'mem-toolbar');
    head.append(node('strong','Heap ledger'), node('span',open.count+' open · '+open.bytes+' B'));
    if (count > 4) {
      const page = step => this.select(count - (this.page + step) * 4);
      head.append(button('‹', () => page(-1), !this.page), node('small',(this.page+1)+'/'+Math.ceil(count/4)), button('›', () => page(1), (this.page+1)*4>=count));
    }
    if (!rows.length) {
      this.panel.replaceChildren(head,node('small','No heap allocation recorded at this position.'));
      return;
    }
    const body = node('div',null,'mem-body'), list = node('div',null,'mem-list');
    for (const item of rows) {
      const b = button('#'+item.number+' · '+item.bytes+' B', () => this.select(item.number));
      b.append(node('small',state(item)));
      b.dataset.state = state(item);
      b.setAttribute('aria-pressed', String(item === row));
      list.append(b);
    }
    const detail = node('div',null,'mem-detail');
    const released = row.release?.at <= cursor;
    const now = released ? row.release.timeUs : this.clocks[upper(this.clocks,cursor)-1]?.us;
    detail.append(node('strong',state(row)+' · '+row.bytes+' bytes'),node('code',row.ptr));
    const site = point => {
      const source = button(point.file.split('/').at(-1)+':'+point.line, () => this.actions.source(point.file,point.line));
      source.title = point.file;
      return source;
    };
    const when = node('div',null,'mem-when');
    const event = (text, at) => button(text+' #'+at, () => this.actions.seek(at), !this.actions.canSeek());
    const since = row.timeUs - this.clocks[0]?.us;
    when.append(event('Allocated',row.at), site(row));
    if (Number.isFinite(since)) when.append(node('small','+'+duration(Math.max(0,since))));
    if (released) when.append(event('Freed',row.release.at), site(row.release));
    if (row.leak <= cursor) when.append(event('Leak report', row.leak));
    if (Number.isFinite(now) && Number.isFinite(row.timeUs))
      when.append(node('small',duration(Math.max(0,now-row.timeUs))+' observed'));
    if (!released) when.append(button('Show plot', () => this.actions.focus(row)));
    detail.append(when);
    body.append(list,detail);
    this.panel.replaceChildren(head,body);
  }
}

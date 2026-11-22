// Debug adapter references expire on continue. Only plain observations enter replay.
const pageSize = 8;
const identifier = /^[a-zA-Z_]\w*$/;
const addressOf = (value) => /^0x[\da-f]+/i.exec(value || '')?.[0];

class FrameMemory {
  constructor(session, valid, rooms) {
    this.session = session;
    this.valid = valid;
    this.rooms = rooms;
    this.references = new Map();
    this.sequence = 0;
  }
  async request(method, params) {
    if (!this.valid()) throw Error('Stop expired');
    const response = await this.session.customRequest(method, params);
    if (!this.valid()) throw Error('Stop expired');
    return response;
  }
  async variables(params) {
    try {
      return (await this.request('variables', params)).variables;
    } catch (error) {
      if (!this.valid()) throw error;
      return [];
    }
  }
  async variable(raw, expression, frame, source, depth, scope, budget) {
    budget.left--;
    const type = raw.type || '';
    const array = /\[(\d+)\](?:\[\d+\])*\s*$/.exec(type);
    const pointer = /\*\s*(?:const\s*)?$|\(\s*\*\s*\)/.test(type) ||
      (source?.pointer && raw.name === source.name) ||
      (!array && raw.variablesReference && /^0x[\da-f]+$/i.test(raw.value));
    const kind = pointer ? 'pointer' : array ? 'array' :
      raw.variablesReference ? 'struct' : 'scalar';
    const item = {
      name: raw.name, type, kind, value: raw.value?.slice(0, 256),
      line: source?.line, file: frame.source?.path, scope,
      count: array ? Number(array[1]) : undefined,
      target: pointer ? addressOf(raw.value) : undefined,
    };
    if (expression) {
      // C lvalues here contain only verified names, literal indices and field access.
      // A pointer's value is its target, not the address of the pointer variable.
      try {
        const result = await this.request('evaluate', {
          frameId: frame.id, expression: '&(' + expression + ')', context: 'watch',
        });
        item.address = addressOf(result.result);
      } catch {}
    }
    if (raw.variablesReference && !pointer) {
      item.key = ++this.sequence;
      this.references.set(item.key, {raw, expression, frame, source, scope, item});
      if (depth > 0 && budget.left >= pageSize) await this.page(item.key, 0, depth - 1, budget);
    }
    return item;
  }
  async page(key, start, depth = 0, budget = {left: 64}) {
    const ref = this.references.get(key);
    if (!ref || !Number.isSafeInteger(start) || start < 0) return;
    const {raw, expression, frame, source, scope, item} = ref;
    if (start && (!item.count || start >= item.count)) return;
    const rows = await this.variables({
      variablesReference: raw.variablesReference, start, count: pageSize,
    });
    const children = [];
    for (const child of rows.slice(0, pageSize)) {
      const index = /^\[(\d+)\]$/.exec(child.name);
      if (index && Number(index[1]) < start) continue;
      const part = index ? child.name : identifier.test(child.name) ? '.' + child.name : null;
      children.push(await this.variable(child, expression && part && expression + part,
        frame, source, depth, scope, budget));
    }
    (item.pages ||= {})[start] = children;
    if (item.kind === 'struct' && (raw.namedVariables > children.length || children.length === pageSize))
      item.partial = true;
    return item;
  }
  async read(frame, room) {
    const { scopes } = await this.request('scopes', { frameId: frame.id });
    const shared = this.rooms.find(r => r.scope && r.file === room.file)?.variables || [];
    const items = [];
    const budget = {left: 48};
    for (const scope of scopes) {
      if (/register/i.test(scope.name)) continue;
      const global = /global|static/i.test(scope.name);
      if (scope.expensive && !(global && shared.length)) continue;
      const decls = global ? shared.concat(room.variables.filter(v => v.kind === 'static')) : room.variables;
      const rows = await this.variables({variablesReference: scope.variablesReference, count: 48});
      for (const raw of rows.slice(0, 48)) {
        if (items.length >= 24) break;
        const matches = decls.filter(v => v.name === raw.name);
        if (global && !matches.length) continue;
        const decl = matches.length === 1 ? matches[0] : undefined;
        const storage = global ? 'shared' : decl?.kind || 'local';
        const shadowed = global && room.variables.some(v => v.name === raw.name && v.kind !== 'static');
        const expr = !shadowed && matches.length <= 1 && identifier.test(raw.name) ? raw.name : null;
        items.push(await this.variable(raw, expr,
          frame, decl, 2, storage, budget));
      }
    }
    return items;
  }
}
module.exports = {FrameMemory};

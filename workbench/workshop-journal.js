// Addresses identify slots only within a live activation. A new allocation
// receives a new event ID even if the allocator recycles the same address.
export class WorkshopJournal {
  constructor() { this.reset(); }
  reset() {
    this.cursor = 0;
    this.stacks = new Map();
    this.slots = new Map();
    this.blocks = [];
    this.live = new Map();
    this.statics = new Map();
    this.last = new Map();
  }
  block(address) {
    if (!address) return;
    if (this.live.has(address)) return this.live.get(address);
    if (this.statics.has(address)) return this.statics.get(address);
    const n = BigInt(address);
    for (const b of this.live.values()) if (n >= b.base && n < b.end) return b;
    for (const b of this.statics.values()) if (n >= b.base && n < b.end) return b;
  }
  move(events, cursor) {
    if (cursor < this.cursor) this.reset();
    while (this.cursor < cursor) this.apply(events[this.cursor++]);
  }
  apply(e) {
    const at = this.cursor;
    let stack = this.stacks.get(e.thread);
    if (!stack) this.stacks.set(e.thread, stack = []);
    if (e.kind === 'enter') stack.push({fn:e.fn, at, vars:new Map(), writes:new Map()});
    const frame = stack.at(-1);
    this.last.set(e.thread, {e, at});
    if(e.kind==='return-pointer' && frame?.fn===e.fn)
      frame.result={value:e.ptr, target:this.block(e.ptr), at};
    if (e.kind === 'exit' && frame?.fn === e.fn) {
      for (const slot of frame.vars.values())
        if (this.slots.get(slot.addr) === slot) this.slots.delete(slot.addr);
      stack.pop();
      const caller=stack.at(-1);
      if(caller) caller.returned=frame.result && e.returnTo?.fn===caller.fn
        ? {...frame.result,fn:frame.fn,exit:at} : null;
    }
    if (e.kind === 'alloc') {
      const base = BigInt(e.ptr);
      const b = {id:this.blocks.length + 1, at, e, base, end:base + BigInt(e.bytes),
        cells:new Map(), history:[]};
      this.blocks.push(b);
      this.live.set(e.ptr,b);
    }
    if (e.kind==='static-data' && !this.statics.has(e.ptr)) {
      const base=BigInt(e.ptr), cells=new Map();
      for(let i=0;i<e.storageHex.length;i+=2) cells.set(i/2,parseInt(e.storageHex.slice(i,i+2),16));
      this.statics.set(e.ptr,{id:-1-this.statics.size,at,e:{...e,bytes:e.storageBytes},
        base,end:base+BigInt(e.storageBytes),cells,history:[],constant:true});
    }
    if (e.kind === 'leak') {
      const b=this.live.get(e.ptr);
      if(b)b.leak=at;
    }
    if (e.kind === 'free') {
      const b = this.live.get(e.ptr);
      if (b) { b.free = {at,e}; this.live.delete(e.ptr); }
    }
    if (frame && ['branch-edge','alloc-failed','free-attempt','alloc','free'].includes(e.kind))
      frame[e.kind] = {at,e};
    if (!e.bits || !['pointer-store','slot-store','byte-store'].includes(e.kind)) return;
    if (e.name && frame?.fn === e.fn) {
      let slot = this.slots.get(e.ptr);
      if (!slot || slot.frame !== frame || slot.name !== e.name) {
        slot = {addr:e.ptr, name:e.name, frame, history:[]};
        frame.vars.set(e.name, slot);
        this.slots.set(e.ptr, slot);
      }
    }
    const slot = this.slots.get(e.ptr);
    if (slot) {
      Object.assign(slot, {bits:e.bits, width:e.width, pointer:e.kind === 'pointer-store',
        target:e.kind === 'pointer-store' ? this.block(e.bits) : null, at});
      slot.history.push({at,value:e.bits,line:e.line});
    }
    if (e.kind === 'byte-store') {
      const value = Number(BigInt(e.bits) & 255n);
      const dst = this.block(e.ptr), src = this.block(e.from);
      const write = {at, value, e, dst:dst?.id, src:src?.id};
      if (src) {
        write.read = Number(BigInt(e.from) - src.base);
        if (!src.cells.has(write.read)) src.cells.set(write.read, value);
      }
      if (dst) {
        write.index = Number(BigInt(e.ptr) - dst.base);
        dst.cells.set(write.index, value);
        dst.history.push(write);
      }
      if (frame && dst) frame.writes.set(dst.id, write);
      if (frame && dst && src) frame.copy = write;
    }
  }
}

export function byteLabel(b) {
  if (b === undefined) return '?';
  if (b === 0) return 'NUL';
  if (b === 10) return 'LF';
  if (b === 32) return 'SP';
  return b > 32 && b < 127 ? String.fromCharCode(b) : '·';
}

export function parseReport(text) {
  const hit = /AddressSanitizer: attempting double-free on (0x[\da-f]+)/i.exec(text);
  if (!hit) return null;
  const frames = part => [...part.matchAll(/^\s*#\d+\s+0x\w+ in (\w+) (.+?):(\d+)(?::\d+)?\s*$/gm)]
    .map(m => ({name:m[1], file:m[2], line:Number(m[3])}));
  const [attempt, tail=''] = text.slice(hit.index).split(/freed by thread [^\n]+ here:/);
  const [first, origin=''] = tail.split(/previously allocated by thread [^\n]+ here:/);
  return {ptr:hit[1], bytes:Number(/(\d+)-byte region/.exec(attempt)?.[1]) || null,
    attempt:frames(attempt), first:frames(first), origin:frames(origin)};
}

// Relate source operands along the call stack actually printed by ASan.
// Reject complex arguments instead of evaluating expressions in the debuggee.
export function reportBindings(frames, resolve) {
  const bindings = [];
  for (let i=0; i+1<frames.length; i++) {
    const callee=resolve(frames[i]), caller=resolve(frames[i+1]);
    if (!callee || !caller) continue;
    const line=caller.sourceLines?.[frames[i+1].line-caller.start] || '';
    const call=line.indexOf(callee.label+'(');
    if (call<0) continue;
    const args=line.slice(call+callee.label.length+1).replace(/\(\s*(?:const\s+)?[\w ]+\s*\*+\s*\)/g,'')
      .split(')')[0].split(',');
    callee.variables.filter(v=>v.kind==='parameter').forEach((p,n)=>{
      const m=/^\s*([&*]?)(\w+)\s*$/.exec(args[n] || '');
      if (p.pointer && m && caller.variables.some(v=>v.name===m[2]))
        bindings.push({caller:caller.label, from:m[2], operator:m[1], callee:callee.label, to:p.name});
    });
  }
  return bindings;
}

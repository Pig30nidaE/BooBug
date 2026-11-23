import {WorkshopJournal, byteLabel, parseReport, reportBindings} from './workshop-journal.js';
import './workshop.css';
import {inlay} from '../desktop/room-design.js';

const $ = id => document.getElementById(id);
function el(tag, value, cls) {
  const n = document.createElement(tag);
  if (value !== undefined) n.textContent = value;
  if (cls) n.className = cls;
  return n;
}
function button(label, fn, cls) {
  const b = el('button', label, cls);
  b.onclick = fn;
  return b;
}
const short = fn => fn?.split('::').at(-1) || '—';
const addr = v => '0x' + BigInt(v).toString(16);
const hex = v => '0x' + v.toString(16).toUpperCase().padStart(2, '0');
const storage = id => id<0?'S'+(-id):'H'+id;
const stopLabel = capture => capture.stopId?.split('/')[1] || 'at event '+capture.cursor;

export class Workshop {
  constructor(map, icon, actions) {
    this.map = map;
    this.icon = icon;
    this.actions = actions;
    this.root = $('workshop');
    this.stage = this.root.firstElementChild;
    this.journal = new WorkshopJournal();
    this.watches = new Set();
    for (const b of $('shopSteps').children)
      b.onclick = () => actions.send('action',{id:b.dataset.command});
    $('shopBack').onclick = () => this.close();
    $('shopCurrent').onclick = () => actions.current();
    $('shopReport').onclick = () => actions.send('workshopReport');
    $('foldCode').onclick = () => {
      const folded = document.body.dataset.codeFolded !== 'true';
      document.body.dataset.codeFolded = String(folded);
      $('foldCode').setAttribute('aria-pressed', String(folded));
      $('foldCode').textContent = folded ? 'Show code' : 'Hide code';
    };
    this.size = new ResizeObserver(() => this.draw());
    this.size.observe(this.stage);
  }
  reset() {
    this.close();
    this.journal.reset();
    this.watches.clear();
    this.lastAnimated=this.copy=null;
    this.report = null;
  }
  open(fn, frameId) {
    if(document.body.dataset.layout !== 'dungeon') return;
    const room = this.map.rooms.get(fn);
    if (!room) return;
    if (!this.saved) {
      this.saved = {camera:{...this.map.camera}, selected:this.map.selected, district:this.map.district,
        following:this.map.following, userCamera:this.map.userCamera, tracked:this.map.tracked};
      this.root.hidden = false;
      const z = this.map.screen({x:(room.center.u-room.center.v)*16,y:(room.center.u+room.center.v)*8});
      if (!this.map.motionPreference.matches && document.body.dataset.reducedMotion !== 'true')
        this.root.animate([{transformOrigin:z.x+'px '+z.y+'px',transform:'scale(.65)',opacity:.2},
          {transform:'scale(1)',opacity:1}], {duration:195,easing:'ease-out'});
    }
    const changed = this.fn !== fn || this.frameId !== frameId;
    if (changed) { this.detail = null; this.page = 0; }
    this.fn = fn;
    this.frameId = frameId;
    this.map.selected = fn;
    if (changed) {
      this.actions.select(fn);
      this.actions.object(fn,'room',{});
      this.map.focusRoom(fn);
    }
    this.render();
  }
  close() {
    if (!this.saved) return false;
    const saved = this.saved, diagnostic = this.report;
    this.saved = null;
    this.report = null;
    delete document.body.dataset.diagnostic;
    this.root.scrollTop=0;
    this.fn = null;
    this.detail = null;
    this.root.hidden = true;
    Object.assign(this.map,saved,{viewGoal:null,roomTarget:null,followZoom:null});
    this.actions.restoreFollow(saved.following);
    this.actions.select(saved.selected);
    if(saved.selected) this.actions.object(saved.selected,'room',{});
    if(diagnostic) this.actions.leaveReport();
    return true;
  }
  inspectReport(text, probe) {
    const report = parseReport(text);
    if (!report) return;
    const find = frame => {
      if (!frame) return;
      const matches=[...this.map.rooms.values()].filter(r=>r.label===frame.name &&
        (r.file===frame.file || r.file.endsWith('/'+frame.file)));
      if(matches.length===1) return matches[0];
    };
    report.resolve = find;
    report.probe = probe;
    report.phase = 'attempt';
    report.bindings = reportBindings(report.first,find);
    report.originBindings = reportBindings(report.origin,find);
    const site = report.attempt.find(f=>find(f));
    const room = find(site);
    if (!room) return this.actions.notice('No matching error frame in the open project.');
    this.report = report;
    document.body.dataset.diagnostic='true';
    this.actions.reportLocation(room, site.line);
    this.open(room.name);
  }
  station(cls, title, sprite) {
    const section = this.root.querySelector('.shop-' + cls);
    const h = el('h3');
    h.append(this.icon(sprite),title);
    const base = el('div', undefined, 'shop-plinth');
    section.replaceChildren(h,base);
    return base;
  }
  reportScene() {
    this.stage.dataset.moving='false';
    $('shopSteps').hidden=true;
    const r = this.report;
    $('shopTitle').textContent = short(this.fn) + '()';
    const frame=r[r.phase].find(f=>r.resolve(f)), room=r.resolve(frame);
    $('shopPosition').textContent = '◆ ASan recording · '+(frame?frame.file+':'+frame.line:'unknown source');
    const entry = this.station('entry','Call path','harvestGate');
    entry.textContent = r[r.phase].filter(f=>r.resolve(f)).map(f => f.name).reverse().join(' → ');
    const shelf = this.station('shelf','Pointer path · source at ASan frames','crystal');
    const site=(f)=>r.resolve(f)?.sourceLines?.[f.line-r.resolve(f).start]?.trim() || '';
    const first=r.first.find(f=>r.resolve(f)), freer=r.resolve(first);
    let slotName=first && /^free\s*\(\s*\*?(\w+)\s*\)/.exec(site(first))?.[1];
    let scope=freer?.label;
    const chain=[];
    for(const b of r.bindings) {
      if(b.callee!==scope || b.to!==slotName) continue;
      chain.push(b);
      slotName=b.from;
      scope=b.caller;
    }
    for(const b of chain.reverse())
      shelf.append(el('p',(b.operator==='&'?'&':'')+b.caller+'.'+b.from+' → '+b.callee+'.'+b.to+
        (b.operator==='&'?' (slot address)':b.operator==='*'?' (through slot)':'')));
    const phase={origin:'Allocation',first:'First release',attempt:'Double free attempt'}[r.phase];
    const bench = this.station('bench',phase,'stopRune1');
    const source=room?.sourceLines?.[frame.line-room.start];
    if(source) bench.append(el('code',source.trim()));
    bench.append(el('p',r.phase==='origin'?'Storage created here.':r.phase==='first'?
      'First release of this allocation.':'The same allocation was already released.','shop-alarm'));
    if (r.probe && r.phase!=='origin') bench.append(el('p',r.probe.failedFunction + ' · allocation failed · ' + r.probe.failedBytes + ' B'));
    const stmt=freer?.sourceLines?.[first.line-freer.start+1]?.trim();
    const cleared=stmt && /^\*(\w+)\s*=\s*(?:0|NULL)\s*;/.exec(stmt);
    const address=chain.find(b=>b.operator==='&' && b.callee===freer?.label && b.to===cleared?.[1]);
    if(address && r.phase!=='origin') shelf.append(el('p',(r.phase==='first'?'Next source write · ':'')+address.caller+'.'+address.from+' ← NULL · '+stmt));
    const second=r.attempt.find(f=>r.resolve(f));
    const operand=second && /\bfree\s*\(\s*(\w+)\s*\)/.exec(site(second))?.[1];
    if(operand && r.phase==='attempt') {
      const dangling=el('p',second.name+'.'+operand+' → '+r.ptr+' † · second attempt','shop-alarm');
      dangling.dataset.ref='diagnostic';
      shelf.append(dangling);
    }
    if(r.phase==='origin') {
      shelf.replaceChildren();
      for(const f of r.origin.filter(f=>r.resolve(f)).slice(1,3))
        shelf.append(el('p',f.name+':'+f.line+' · '+site(f)));
    }
    for(const f of r.origin.filter(f=>r.resolve(f))) {
      const write=/^\*(\w+)\s*=\s*(\w+)\(/.exec(site(f));
      const source=write && r.originBindings.find(b=>b.callee===f.name && b.to===write[1] && b.operator==='&');
      if(source) shelf.append(el('p',source.caller+'.'+source.from+' ← '+write[2]+'() · via *'+f.name+'.'+write[1]));
    }
    shelf.append(el('small','Source bindings · no saved slot snapshots'));
    const exit = this.station('exit',r.phase==='attempt'?'Process stopped':'Allocation history','skullReliquary');
    exit.textContent = r.phase==='attempt'?'AddressSanitizer · second release did not complete':
      r.phase==='first'?'Storage released · recorded by ASan':'Storage acquired · recorded by ASan';
    const yard = this.station('yard',r.phase==='origin'?'Allocated storage':'Closed allocation','grave');
    yard.dataset.block='diagnostic';
    yard.append(el('p',r.ptr + ' · ' + (r.bytes ?? '?') + ' B · '+(r.phase==='origin'?'allocated':'freed')));
    for (const [label,key] of [['Allocated','origin'],['First free','first'],['Second attempt','attempt']]) {
      const frames=r[key];
      const f = frames.find(row => r.resolve(row));
      if (!f) continue;
      const step=button(label + ' ↗ ' + f.name + ':' + f.line, () => {
        r.phase=key;
        this.open(r.resolve(f).name);
        this.actions.reportLocation(r.resolve(f),f.line);
      });
      step.setAttribute('aria-pressed',String(key===r.phase));
      yard.append(step);
    }
  }
  render() {
    if (!this.fn) return;
    if (this.report) { this.reportScene(); this.draw(); return; }
    const s = this.actions.position(), room = this.map.rooms.get(this.fn);
    $('shopSteps').hidden=s.replay || s.state !== 'paused';
    if (!room) return this.close();
    const j = this.journal;
    j.move(s.events,s.cursor);
    this.stage.dataset.moving=String(s.playing || s.state==='running' && !s.replay);
    const chain = j.stacks.get(s.thread) || [];
    const frame = this.frameId ? chain.find(v => v.at === this.frameId) : chain.findLast(v => v.fn === this.fn);
    const parent = frame && chain[chain.indexOf(frame)-1];
    const cap = s.capture?.thread === s.thread ? s.capture : null;
    const depth = frame ? chain.slice(chain.indexOf(frame)+1).filter(v => v.fn === this.fn).length : 0;
    const sampled = cap?.inspection?.stack?.filter(v => v.fn === this.fn)[depth];
    const point = s.point?.fn === this.fn && (!frame || chain.at(-1)===frame) ? s.point : null;
    const line = point?.line ?? sampled?.line;
    const observed = j.last.get(s.thread);
    $('shopTitle').textContent = room.label + '()';
    $('shopPosition').textContent = (s.replay ? 'Replay' : s.state === 'paused' ? 'Paused' : s.state) +
      (line ? ' · '+room.file.split('/').pop()+':'+line : '') +
      (cap ? ' · stop '+stopLabel(cap) : ' · event '+s.cursor);
    const entry = this.station('entry','Entrance','harvestGate');
    if (parent) entry.append(button('↳ '+short(parent.fn)+'() → #'+frame.at, () => this.open(parent.fn,parent.at)));
    else entry.append(el('p',frame ? 'Call #'+frame.at : sampled ? 'LLDB frame '+sampled.id : 'Function definition'));
    const local = this.station('shelf','Local shelf','shelf');
    const related = new Set();
    const slots = frame?.vars || new Map();
    const aggregateRefs = new Map();
    for(const item of sampled?.items || []) {
      if(!['array','struct'].includes(item.kind)) continue;
      const block='stack:'+sampled.id+':'+item.name;
      if(item.address) aggregateRefs.set(addr(item.address),{block,label:item.name});
      for(const field of Object.values(item.pages || {}).flat()) {
        if(field.address) aggregateRefs.set(addr(field.address),{block,
          label:item.name+(item.kind==='struct'?'.':'')+field.name});
      }
    }
    const read = name => {
      const slot = slots.get(name);
      if (name === '0') return 0;
      if (slot && !slot.pointer) return Number(BigInt(slot.bits));
    };
    for (const v of room.variables) {
      const ambiguous=room.variables.some(other=>other!==v && other.name===v.name);
      const sample = sampled?.items?.find(row => row.name === v.name && (!ambiguous || row.line===v.line));
      const slot = ambiguous ? (sample?.address && j.slots.get(addr(sample.address))) : slots.get(v.name);
      let value = 'unobserved';
      const target = slot?.target || (!slot && v.kind==='parameter' && sample?.target && j.block(sample.target));
      const stackRef=slot?.pointer && aggregateRefs.get(addr(slot.bits));
      if (target) {
        related.add(target);
        const offset=BigInt(slot?.bits || sample.target)-target.base;
        value='→ '+storage(target.id)+(offset?' +'+offset:'')+(target.free?' †':'');
      }
      else if(stackRef) value='→ '+stackRef.label;
      else if (slot?.pointer) {
        const ref = j.slots.get(addr(slot.bits));
        value = BigInt(slot.bits) === 0n ? 'NULL' : ref ? '→ #'+ref.frame.at+'.'+ref.name : addr(slot.bits);
        if (ref?.target) related.add(ref.target);
      } else if (slot) {
        value = sample && sample.kind !== 'pointer' ? sample.value :
          String(/unsigned|size_t/.test(v.type) ? BigInt(slot.bits) : BigInt.asIntN(slot.width,BigInt(slot.bits)));
      } else if (sample?.pages) value = sample.count !== undefined ? sample.count+' cells' : 'fields';
      else if (sample) value = v.kind==='parameter' ? (sample.target || sample.value || 'unavailable') : 'init ?';
      const dest = v.kind === 'parameter' ? entry : local;
      const b = button('', () => {
        this.actions.object(room.name,'variable',{name:v.name,line:v.line});
        this.toggle('v:'+v.name);
      }, 'slot');
      b.append(this.icon(v.pointer?'crystal':'book'),v.name+' '+value);
      const watchKey='slot:'+frame?.at+':'+v.name;
      if(this.watches.has(watchKey)) b.prepend('◉ ');
      if(slot && slot.at===j.cursor || cap?.changed?.includes(v.name)) b.classList.add('shop-changed');
      if (target) b.dataset.ref = target.id;
      else if(stackRef) b.dataset.ref=stackRef.block;
      b.setAttribute('aria-pressed', String(this.detail === 'v:'+v.name));
      dest.append(b);
      if (this.detail === 'v:'+v.name) {
        const d = el('div',undefined,'shop-detail');
        d.append(el('p',v.type+' '+v.name+' · declared at line '+v.line));
        if(frame) d.append(this.watch(watchKey));
        if(slot?.pointer && !target) {
          const next=j.slots.get(addr(slot.bits));
          if(next) d.append(el('p',next.name+' · '+(next.target?'→ '+storage(next.target.id)+(next.target.free?' †':''):next.bits)));
        }
        if (sample) d.append(el('p','LLDB stop '+stopLabel(cap)+' · '+(sample.kind === 'pointer' ? (sample.target || 'unavailable') : sample.value)));
        const fields=el('div',undefined,'shop-cells');
        for (const child of Object.values(sample?.pages || {}).flat()) {
          const field=el('span',undefined,'shop-field');
          field.append(el('small',child.name),el('b',child.value || 'unavailable'));
          fields.append(field);
        }
        if(fields.children.length) d.append(el('small','LLDB sample · initialization unverified'),fields);
        for (const w of (slot?.history || []).slice(-4))
          d.append(this.eventLink('#'+w.at+' · '+w.value,w.at));
        dest.append(d);
      }
    }
    if (!local.children.length) local.textContent = 'No local declarations';
    const source = line ? room.sourceLines?.[line-room.start]?.trim() : '';
    const op = !source ? 'Workbench' : /^return\b/.test(source) ? 'Return' :
      /\b(?:malloc|calloc)\s*\(/.test(source) ? 'Reserve memory' :
      /\bfree\s*\(/.test(source) ? 'Release memory' :
      room.copies?.some(c => c.line === line) ? 'Copy a cell' :
      /=\s*'\\0'/.test(source) ? 'Write NUL' : /^(?:if|else if|while|for)\b/.test(source) ? 'Test condition' :
      /\w+\s*\(/.test(source) ? 'Call' : 'Update';
    const bench = this.station('bench',op,'thread-idle0');
    bench.append(el('code',source || 'No current instruction in this room.'));
    const copy=frame?.copy;
    if(copy && !this.report)
      bench.append(el('p','Last copy · '+storage(copy.src)+'['+copy.read+'] → '+storage(copy.dst)+'['+copy.index+'] · '+byteLabel(copy.value)+' · #'+copy.at));
    this.copy=copy?.at===j.cursor ? copy : null;
    const guard = room.branches.findLast(b => b.line <= line && b.end >= line);
    if (guard) bench.append(el('p',guard.kind+' · line '+guard.line));
    const edge = frame?.['branch-edge'];
    if (edge && guard?.line === edge.e.line) bench.append(el('p','Last branch edge '+(BigInt(edge.e.bits)?'true':'false')+' · #'+edge.at));
    if (line) {
      const bp = this.map.fileBreakpoints.get(room.file)?.has(line);
      const verified = this.actions.verified(room.file,line);
      bench.append(button((bp ? verified ? '● Bound' : '○ Requested' : '⊕ Break')+' · '+line,
        () => this.actions.send('breakpoint',{fn:room.name,line})));
    }
    const pick=el('select');
    pick.setAttribute('aria-label','Choose breakpoint operation');
    pick.add(new Option('Set breakpoint at…',''));
    (room.sourceLines || []).forEach((body,i)=>{
      const n=room.start+i;
      if (n>=room.entry && /[=(]|\breturn\b/.test(body)) pick.add(new Option(n+' · '+body.trim(),String(n)));
    });
    pick.onchange=()=>{if(pick.value)this.actions.send('breakpoint',{fn:room.name,line:Number(pick.value)});};
    bench.append(pick);
    if (frame?.['alloc-failed']) bench.append(el('p','Allocation failed · '+frame['alloc-failed'].e.bytes+' B','shop-alarm'));
    const ret = this.station('exit','Return gate','door');
    const debuggerReturn = cap?.fn === this.fn && point && cap.returned;
    const result = debuggerReturn || frame?.returned;
    const exit = observed?.e.kind === 'exit' ? observed.e : null;
    if (result) {
      ret.append(el('p','↩ '+short(result.fn)+' → '+room.label));
      const ptr = /^0x[\da-f]+/i.exec(result.value)?.[0];
      const b = debuggerReturn ? ptr && j.block(ptr) : result.target;
      if (b) related.add(b);
      ret.append(el('strong',b?'Returned → '+storage(b.id):result.value));
      ret.append(el('p','Callee slots ended'+(result.exit?' · recorded #'+result.exit:' at this stop')+'. Receiver updates on its own store.'));
    } else ret.append(el('p',exit?.returnTo?.fn === this.fn ? '↩ '+short(exit.fn)+' → '+room.label :
      parent ? '→ '+short(parent.fn)+'()' : 'Return value not observed'));
    const yard = this.station('yard','Referenced storage','grave');
    const range = room.copies?.find(c => slots.get(c.src)?.target && Number.isSafeInteger(read(c.offset)) &&
      Number.isSafeInteger(read(c.bound)));
    if (range) {
      const lo = read(range.offset), count = read(range.bound);
      yard.append(el('p',range.src + (count ? '['+lo+'…'+(lo+count-1)+']' : ' · empty range')+
        ' · '+range.bound+' = '+count+' · loop bound'));
    }
    const lastAlloc = frame?.alloc;
    if (lastAlloc && j.live.get(lastAlloc.e.ptr)?.at === lastAlloc.at) {
      related.add(j.live.get(lastAlloc.e.ptr));
      yard.append(el('p',lastAlloc.e.bytes+' B ← '+(room.sourceLines?.[lastAlloc.e.line-room.start]?.trim() || 'allocation at #'+lastAlloc.at)));
    }
    const lastFree = frame?.free;
    if (lastFree) {
      const b = j.blocks.findLast(b => b.free?.at === lastFree.at);
      if (b) related.add(b);
    }
    const objects = el('div',undefined,'shop-objects');
    const ordered=[...related].sort((a,b)=>a.id-b.id);
    for (const b of ordered) objects.append(this.object(b,range,slots,read,frame,j));
    for(const item of sampled?.items || []) {
      if(!['array','struct'].includes(item.kind) || item.scope==='shared') continue;
      objects.append(this.aggregate(item,sampled,cap,s));
    }
    if (!objects.children.length) objects.textContent = 'No observed storage';
    yard.append(objects);
    this.draw();
  }
  eventLink(text,at) {
    const b = button(text,() => this.actions.seek(at));
    b.disabled = !this.actions.canSeek();
    return b;
  }
  watch(key) {
    const active=this.watches.has(key);
    const b=button(active?'◉ Watching':'◎ Watch value',()=>{
      if(active) this.watches.delete(key); else this.watches.add(key);
      this.render();
    });
    b.setAttribute('aria-pressed',String(active));
    return b;
  }
  aggregate(item,frame,capture,position) {
    const obj=el('article',undefined,'shop-block stack-storage');
    obj.dataset.block='stack:'+frame.id+':'+item.name;
    const key='aggregate:'+frame.id+':'+item.name;
    const open=this.detail===key;
    obj.append(button('Stack · '+item.name+' · '+(item.count===undefined?item.type:item.count+' cells'),()=>this.toggle(key)));
    const fields=el('div',undefined,'shop-cells');
    const values=Object.values(item.pages || {}).flat();
    for(const field of open?values:values.slice(0,8)) {
      const cell=button('',()=>{this.detail=key;this.aggregateField=field.name;this.render();});
      cell.className='shop-field';
      cell.append(el('small',field.name),el('b',field.target || field.value || '?'));
      fields.append(cell);
    }
    obj.append(fields);
    if(open) {
      const field=values.find(v=>v.name===this.aggregateField);
      obj.append(el('p',(field?field.type+' '+field.name+' · ':'')+'LLDB stop '+stopLabel(capture)+' · initialization unverified'));
      if(!position.replay && position.paused && item.count>values.length && item.key)
        obj.append(button('Read next cells',()=>this.actions.send('memoryPage',{stopId:capture.stopId,key:item.key,start:values.length})));
    }
    return obj;
  }
  toggle(key) {
    this.detail = this.detail === key ? null : key;
    this.page = 0;
    this.render();
  }
  object(b,range,slots,read,frame,j) {
    const obj = el('article',undefined,'shop-block'+(b.free?' closed':''));
    obj.dataset.block = b.id;
    const title = button('',()=>{
      this.actions.object(this.fn,b.constant?'literal':'heap',{ptr:b.e.ptr,line:b.e.line});
      this.toggle('h:'+b.id);
    });
    title.append(this.icon(b.constant?'book':b.free?'grave':'ghost-idle0'),storage(b.id)+' · '+b.e.bytes+' B · '+(b.constant?'read-only':b.free?'† freed':'live'));
    obj.append(title);
    let nul = 0;
    while (b.cells.has(nul) && b.cells.get(nul) !== 0) nul++;
    if (b.cells.get(nul) === 0) obj.append(el('span',' · '+nul+' bytes before NUL'));
    const cells = el('div',undefined,'shop-cells');
    const opened = this.detail === 'h:'+b.id || this.detail?.startsWith('c:'+b.id+':');
    const start = opened ? this.page || 0 : 0;
    const last = [...(frame?.writes.values() || [])].sort((a,b)=>b.at-a.at)[0];
    for (let i=start;i<Math.min(b.e.bytes,start+24);i++) {
      const v = b.cells.get(i), key = 'c:'+b.id+':'+i;
      const box = button('',()=>{this.detail=key;this.render();});
      box.dataset.cell=i;
      box.append(el('small',String(i)),el('b',byteLabel(v)));
      box.title = v === undefined ? 'No observed initialization' : hex(v);
      box.setAttribute('aria-label',storage(b.id)+'['+i+'] '+byteLabel(v)+' '+box.title);
      if(this.watches.has(key)) box.classList.add('watched');
      if (range && slots.get(range.src)?.target === b) {
        const start=Number(BigInt(slots.get(range.src).bits)-b.base)+read(range.offset);
        if(i>=start && i<start+read(range.bound)) box.classList.add('in-range');
      }
      if (last?.src === b.id && last.read === i) box.classList.add('read-cell');
      if (last?.dst === b.id && last.index === i) box.classList.add('written');
      if (last?.src && last.at === j.cursor && last.dst === b.id && last.index === i) box.classList.add('copied');
      cells.append(box);
    }
    obj.append(cells);
    if (b.e.bytes>24) {
      for(const [label,delta] of [['‹',-24],['›',24]]) {
        const p=button(label,()=>{this.detail='h:'+b.id;this.page=start+delta;this.render();});
        p.disabled=start+delta<0 || start+delta>=b.e.bytes; obj.append(p);
      }
    }
    if (opened) {
      const d=el('div',undefined,'shop-detail');
      const index=this.detail.startsWith('c:')? Number(this.detail.split(':')[2]):null;
      d.append(el('p',b.e.ptr+' · '+(b.free?'Last observed cells':'Recorded cells')));
      if (index !== null) d.append(el('p','['+index+'] '+(b.cells.has(index)?byteLabel(b.cells.get(index))+' · '+hex(b.cells.get(index)):'Initialization unobserved')));
      if(index!==null) d.append(this.watch(this.detail));
      const names=[...j.slots.values()].filter(v=>v.target===b).map(v=>short(v.frame.fn)+'#'+v.frame.at+'.'+v.name);
      if (names.length) d.append(el('p',names.join(' / ')+' → '+storage(b.id)));
      d.append(this.eventLink((b.constant?'Literal observed #':'Allocated #')+b.at,b.at));
      for(const w of b.history.filter(w=>index===null || w.index===index).slice(-4))
        d.append(this.eventLink((w.src?storage(w.src)+'['+w.read+'] → ':'')+'['+w.index+'] '+hex(w.value)+' · #'+w.at,w.at));
      if(b.free) d.append(this.eventLink('Freed #'+b.free.at,b.free.at));
      obj.append(d);
    }
    return obj;
  }
  draw() {
    if (!this.fn || !this.map.atlas || !this.map.image.naturalWidth) return;
    const span = this.stage.getBoundingClientRect(), w=this.stage.clientWidth,h=this.stage.clientHeight;
    const floor=this.stage.querySelector('.shop-floor'), links=this.stage.querySelector('.shop-links');
    floor.width=links.width=w; floor.height=links.height=h;
    const c=floor.getContext('2d'), ctx=links.getContext('2d');
    c.imageSmoothingEnabled=false;
    const stamp=(key,x,y,size)=>{
      const f=this.map.atlas.frames[key]?.frame;
      if(f)c.drawImage(this.map.image,f.x,f.y,f.w,f.h,Math.round(x-size/2),Math.round(y-size),size,size);
    };
    const room=this.map.rooms.get(this.fn), design=room.design;
    const paving=design.key==='hall'?'oxbloodRunner':design.key==='water'?'cryptWater':'ritualSlate';
    const tile=56, rows=Math.ceil(h/(tile/4));
    for(let y=0;y<rows;y++) for(let x=0;x<=w/tile+1;x++){
      const cx=x*tile+(y%2)*tile/2, cy=y*tile/4;
      if (cy < 44 + Math.abs(cx-w*.5)*.10 || cy>h-Math.abs(cx-w*.5)*.11) continue;
      const accent=inlay(design.pattern,(x+Math.floor(y/2))%7,(Math.ceil(y/2)-x+70)%7);
      stamp(accent?paving:'isoFloor'+((x*7+y*3)%4),cx,cy+tile/2,tile);
      if(cy<58+Math.abs(cx-w*.5)*.10) stamp(cx<w*.5?'chapelWallleft':'chapelWallright',cx,cy+5,tile);
    }
    const stations={};
    for(const part of ['entry','shelf','bench','exit']){
      const rect=this.stage.querySelector('.shop-'+part).getBoundingClientRect();
      stations[part]={x:rect.left-span.left-14,y:rect.top-span.top+31};
    }
    c.strokeStyle='#cbac717d';c.lineWidth=3;c.setLineDash([5,7]);
    c.beginPath();
    for(const [i,part] of ['entry','bench','exit'].entries()){
      const {x,y}=stations[part];
      if(!i)c.moveTo(x,y);else c.lineTo(x,y);
    }
    c.stroke();c.setLineDash([]);
    for(const [part,key] of [['entry','harvestGate'],['shelf','cabinet'],['exit','door']]){
      const {x,y}=stations[part]; stamp(key,x,y,55);
    }
    const {x,y}=stations.bench;
    stamp(this.map.clip(room.design.landmark,0),x+9,y+7,60);
    stamp('thread-interact0',x-11,y+13,54);
    ctx.setLineDash([3,4]);ctx.lineWidth=1.5;ctx.strokeStyle='#9dddc4aa';
    for(const slot of this.stage.querySelectorAll('[data-ref]')){
      const end=this.stage.querySelector('[data-block="'+slot.dataset.ref+'"]');
      if(!end)continue;
      const a=slot.getBoundingClientRect(), b=end.getBoundingClientRect();
      const x=a.right-span.left,y=a.bottom-span.top,ex=b.left-span.left+4,ey=b.top-span.top+5;
      ctx.beginPath();ctx.moveTo(x,y);ctx.bezierCurveTo(x+20,y+20,ex-25,ey-20,ex,ey);ctx.stroke();
      ctx.fillStyle='#a6e7cb';ctx.fillRect(ex-2,ey-2,4,4);
    }
    if(this.copy && !this.report) {
      const last=this.copy;
      const cell=(id,i)=>this.stage.querySelector('[data-block="'+id+'"] [data-cell="'+i+'"]')?.getBoundingClientRect();
      const a=cell(last.src,last.read), b=cell(last.dst,last.index);
      if(a && b) {
        const x=a.left-span.left+a.width/2,y=a.top-span.top;
        const ex=b.left-span.left+b.width/2,ey=b.top-span.top;
        ctx.strokeStyle='#ffd087'; ctx.setLineDash([2,3]);ctx.beginPath();
        ctx.moveTo(x,y);ctx.bezierCurveTo(x,y-32,ex,ey-32,ex,ey);ctx.stroke();
        if(this.lastAnimated!==last && this.stage.dataset.moving==='true' &&
          !this.map.motionPreference.matches && document.body.dataset.reducedMotion!=='true') {
          const token=el('b',byteLabel(last.value),'shop-transfer');
          this.stage.querySelector('.shop-transfer')?.remove();
          this.stage.append(token);
          token.style.left=x+'px';token.style.top=y+'px';
          const animation=token.animate([{transform:'translate(0,-4px)'},{transform:'translate('+(ex-x)+'px,'+(ey-y)+'px)'}],
            {duration:210,easing:'ease-out'});
          animation.onfinish=()=>token.remove();
          this.lastAnimated=last;
        }
      }
    }
    if(this.stage.dataset.moving!=='true' || !this.copy) this.stage.querySelector('.shop-transfer')?.remove();
  }
}

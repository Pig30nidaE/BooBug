// Insert observations after ordinary C stores, before Clang's ASan pass.
// Use SSA operands already computed by Clang. Never load through either address.
function instrumentStores(ir, sites) {
  const metadata = new Map();
  for (const m of ir.matchAll(/^!(\d+) = !DILocalVariable\(name: "([\w]+)"(.*)$/gm))
    metadata.set(m[1], {name: m[2], parameter: /, arg: \d+/.test(m[3])});
  const atom = '([%@][-\\w.$]+|-?\\d+|null|true|false)';
  const literals = new Map();
  for (const m of ir.matchAll(/^(@[-\w.$]+) = [^\n]*?constant \[(\d+) x i8\] c"([^"\n]*)"/gm)) {
    const bytes=Buffer.from(m[3].replace(/\\([\da-f]{2})/gi,(_,v)=>String.fromCharCode(parseInt(v,16))),'latin1');
    if(bytes.length===Number(m[2]))
      literals.set(m[1],{kind:'static-data',storageBytes:bytes.length,storageHex:bytes.subarray(0,4096).toString('hex')});
  }
  const store = new RegExp('^  store (ptr|i1|i8|i16|i32|i64) ' + atom + ', ptr ' + atom + ',');
  let count = 0;
  const result = ir.replace(/^define [^\n]*\{\n[\s\S]*?^}/gm, fn => {
    const slots = new Map(), loads = new Map();
    for (const m of fn.matchAll(/#dbg_declare\(ptr (%[-\w.$]+), !(\d+), !DIExpression\(\), !(\d+)\)/g))
      if (metadata.has(m[2])) slots.set(m[1], {...metadata.get(m[2]), loc: m[3]});
    return fn.split('\n').map(line => {
      const returned=/^  ret ptr ([%@][-\w.$]+|null), !dbg !(\d+)/.exec(line);
      if(returned && !fn.includes('musttail call')) {
        const site=sites.push({kind:'return-pointer'})-1;
        return '  call void @__boobug_store(ptr '+returned[1]+', i64 0, ptr null, i32 '+site+'), !dbg !'+returned[2]+'\n'+line;
      }
      const call=/\bcall\b.+?!dbg !(\d+)/.exec(line);
      if(call && !line.includes('@llvm.')) {
        const observations=[];
        for(const symbol of new Set(line.match(/@[-\w.$]+/g))) {
          const data=literals.get(symbol);
          if(!data) continue;
          if(data.site===undefined) data.site=sites.push({...data})-1;
          observations.push('  call void @__boobug_store(ptr '+symbol+', i64 0, ptr null, i32 '+data.site+'), !dbg !'+call[1]);
        }
        if(observations.length) return observations.concat(line).join('\n');
      }
      const edge = /^  br i1 (%[-\w.$]+|true|false), label .*?!dbg !(\d+)/.exec(line);
      if (edge) {
        const site = sites.push({kind: 'branch-edge'}) - 1;
        const tmp = '%bb.obs.' + count++;
        const dbg = ', !dbg !' + edge[2];
        return '  ' + tmp + ' = zext i1 ' + edge[1] + ' to i64' + dbg +
          '\n  call void @__boobug_store(ptr null, i64 ' + tmp + ', ptr null, i32 ' + site + ')' + dbg + '\n' + line;
      }
      const load = /^  (%[-\w.$]+) = load i8, ptr ([%@][-\w.$]+),/.exec(line);
      if (load) loads.set(load[1], load[2]);
      const m = store.exec(line);
      if (!m) return line;
      const [, type, value, dst] = m;
      const slot = slots.get(dst);
      const loc = /!dbg !(\d+)/.exec(line)?.[1] || slot?.loc;
      if (!loc || (!slot && type !== 'i8' && type !== 'ptr')) return line;
      const site = sites.length;
      sites.push({kind: type === 'ptr' ? 'pointer-store' : type === 'i8' ? 'byte-store' : 'slot-store',
        width: type === 'ptr' ? 64 : Number(type.slice(1)), name: slot?.name,
        parameter: slot?.parameter, direct: !!slot});
      const tmp = '%bb.obs.' + count++;
      const cast = type === 'ptr' ? 'ptrtoint' : 'zext';
      const dbg = ', !dbg !' + loc;
      const extend = type === 'i64' ? '' : '\n  ' + tmp + ' = ' + cast + ' ' + type + ' ' + value + ' to i64' + dbg;
      return line + extend + '\n  call void @__boobug_store(ptr ' + dst + ', i64 ' +
        (type === 'i64' ? value : tmp) + ', ptr ' + (loads.get(value) || 'null') + ', i32 ' + site + ')' + dbg;
    }).join('\n');
  });
  return result + '\ndeclare void @__boobug_store(ptr, i64, ptr, i32)\n';
}
function observation(kind, site, value, from, sites) {
  if (kind === 'alloc' && (value === '1' || value === '2'))
    return {kind, allocator:value === '1' ? 'malloc' : 'calloc'};
  if (kind !== 'store') return {kind};
  const info=sites?.[Number(site)];
  return info ? {...info, bits:'0x'+value, from:from && from!=='0' ? '0x'+from : undefined} : {kind};
}
module.exports = {instrumentStores, observation};

const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function verifyWorkshop({f, page, evidence, root, workshop}) {
  const alternate = workshop === 'alternate';
  async function room(name) {
    await f.locator('#findRoom').click();
    await f.locator('#functionQuery').fill(name);
    await f.locator('#functionResults button').filter({has:f.getByText(name,{exact:true})}).first().click();
    await f.waitForFunction(name=>document.querySelector('#shopTitle').textContent===name+'()',name);
  }
  async function breakpoint(line, add=true) {
    await f.getByLabel('Choose breakpoint operation').selectOption(String(line));
    total+=add?1:-1;
    await f.waitForFunction(n=>Number(document.querySelector('#breakpointCount').textContent)===n,total);
  }
  let total=0, serial=0;
  await f.evaluate(() => {
    window.samples = [];
    window.observed = [];
    addEventListener('message', ({data:m})=>{
      if(m.type === 'capture' && !window.samples.some(s=>s.stopId===m.capture.stopId)) window.samples.push(m.capture);
      if(m.type === 'trace') window.observed.push(...m.events);
      if(m.type === 'output') window.programOutput=m.text;
      if(m.type === 'state' && m.programExited) window.naturalExit=true;
    });
  });
  if(workshop==='recursive') {
    await room('factorial');
    await breakpoint(24);
    await f.locator('#foldCode').click();
    await stop('#run','factorial',24);
    await stop('#liveContinue','factorial',24);
    assert.match(await f.locator('.shop-entry').innerText(),/n 3/);
    await f.waitForFunction(()=>document.querySelector('.shop-shelf').innerText.includes('values[2]'));
    await f.getByRole('button',{name:/↳ factorial\(\)/}).click();
    assert.match(await f.locator('.shop-entry').innerText(),/n 4/);
    await f.locator('#shopCurrent').click();
    assert.match(await f.locator('.shop-entry').innerText(),/n 3/);
    await evidence(page,'workshop-recursion');
    console.log('PASS · recursive calls, caller navigation, stack cell reference');
    return;
  }
  if(!alternate) {
    const pin=f.locator('.room-pin[aria-label$="()"]:visible').first();
    await pin.waitFor();
    const title=await pin.getAttribute('aria-label');
    const prior=await f.locator('#selected').innerText();
    await pin.evaluate(el=>el.addEventListener('pointerdown',()=>{
      window.mapAnchor=[parseFloat(el.style.left),parseFloat(el.style.top)];
    },{once:true}));
    await pin.click();
    await f.waitForFunction(t=>document.querySelector('#shopTitle').textContent===t,title);
    await f.locator('#shopBack').click();
    assert.equal(await f.locator('#selected').innerText(),prior);
    await f.waitForFunction(title=>{
      const el=[...document.querySelectorAll('.room-pin')].find(p=>p.getAttribute('aria-label')===title);
      return el && !el.hidden && Math.hypot(parseFloat(el.style.left)-window.mapAnchor[0],
        parseFloat(el.style.top)-window.mapAnchor[1])<2;
    },title);
    await room('get_line_feed');
    await breakpoint(105);
    await f.locator('#shopBack').click();
  }
  await room('ft_substr');
  await breakpoint(111);
  await breakpoint(120);
  await f.locator('#foldCode').click();
  async function stop(control,name,line) {
    await f.locator(control).click();
    await f.waitForFunction(({serial,name,line})=>window.samples.some(s=>
      Number(s.stopId.split('/')[1])>serial && s.fn.endsWith('::'+name) && (!line || s.line===line)), {serial,name,line});
    const s=await f.evaluate(()=>window.samples.at(-1));
    serial=Number(s.stopId.split('/')[1]);
    await f.waitForFunction(s=>document.querySelector('#shopPosition').textContent.includes('stop '+s),serial);
    await f.waitForFunction(n=>document.querySelector('#sourceCursor').textContent.startsWith('Ln '+n+','),s.line);
    console.log('LLDB',name,s.line,'stop',serial);
    return s;
  }
  if(!alternate) {
    await stop('#run','get_line_feed',105);
    await stop('[data-command="liveInto"]','ft_substr');
  }
  await stop(alternate?'#run':'#liveContinue','ft_substr',111);
  const size=alternate?4:12;
  const block=f.locator('.shop-block').filter({has:f.getByRole('button',{name:new RegExp('· '+size+' B · live')})});
  assert.equal(await block.count(),0);
  assert.match(await f.locator('#sourceCursor').textContent(),/Ln 111\b/);
  await stop('[data-command="liveOver"]','ft_substr',112);
  await block.waitFor();
  assert.equal(await block.locator('.shop-cells b').allTextContents().then(v=>v.join('')), '?'.repeat(size));
  if(!alternate) await evidence(page,'workshop-allocation');
  const complete=await stop('#liveContinue','ft_substr',120);
  const cells=await block.locator('.shop-cells b').allTextContents();
  assert.deepEqual(cells,alternate?['!','m','n','NUL']:[...'0123456789','LF','NUL']);
  assert.match(await f.locator('.shop-yard').innerText(),alternate?/s\[2…4\]/:/s\[0…10\]/);
  const storageTag=f.locator('.press-tag').filter({hasText:size+' B'}).first();
  await storageTag.waitFor();
  assert.match(await f.locator('.press-room').innerText(),/str → H\d+/);
  await f.locator('.press-room').evaluate(el=>new Promise(r=>setTimeout(r,550)));
  await evidence(page,alternate?'workshop-alternate':'workshop-live');
  if(!alternate && process.env.BOOBUG_CAPTURE_DIR){
    await f.locator('#foldCode').click();
    await evidence(page,'workshop-with-source');
    await f.locator('#foldCode').click();
    await f.locator('#shopBack').click();
    await evidence(page,'workshop-map');
    await room('ft_substr');
  }
  if(alternate) {
    await f.locator('#liveContinue').click();
    await f.waitForFunction(()=>document.querySelector('#mode').textContent==='Recorded session');
    console.log('PASS · alternate input, three observed copies, four-byte result');
    return;
  }
  await stop('[data-command="liveOut"]','get_line_feed',105);
  assert.match(await f.locator('.shop-exit').innerText(),/Returned → H/);
  assert.doesNotMatch(await f.locator('.shop-shelf').innerText(),/temp → H/);
  await evidence(page,'workshop-return');
  await stop('[data-command="liveOver"]','get_line_feed',106);
  assert.match(await f.locator('.shop-shelf').innerText(),/temp → H/);
  await evidence(page,'workshop-assigned');
  await breakpoint(105,false);
  await f.locator('#shopBack').click();
  await room('ft_substr');
  await breakpoint(111,false);
  await breakpoint(120,false);
  await f.locator('#liveContinue').click();
  await f.waitForFunction(()=>document.querySelector('#mode').textContent==='Recorded session');
  assert.ok(await f.evaluate(()=>window.naturalExit));
  assert.match(await f.evaluate(()=>window.programOutput),/str1: 0123456789\r?\nstr2: abc/);
  const index=await f.evaluate(id=>{
    const stop=window.samples.find(s=>s.stopId===id);
    return stop.cursor+window.samples.indexOf(stop)+1;
  },complete.stopId);
  await f.locator('#time').evaluate((el,index)=>{el.value=index;el.dispatchEvent(new Event('input'));},index);
  await f.waitForFunction(()=>document.querySelector('#shopPosition').textContent.includes('Replay') && document.querySelector('#shopTitle').textContent==='ft_substr()');
  assert.deepEqual(await block.locator('.shop-cells b').allTextContents(),cells);
  await evidence(page,'workshop-replay');
  await f.locator('#next').click();
  await f.locator('#prev').click();
  assert.deepEqual(await block.locator('.shop-cells b').allTextContents(),cells);
  await f.locator('#replay').click();
  await f.waitForFunction(()=>document.querySelector('#replay').getAttribute('aria-pressed')==='true');
  await f.locator('#replay').click();
  const paused=await f.locator('#cursor').textContent();
  await f.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await f.locator('#cursor').textContent(),paused);
  const allocation=await f.evaluate(()=>{
    const i=window.observed.findIndex(e=>e.kind==='alloc' && e.bytes===12 && e.fn.endsWith('::ft_substr'));
    if(i<0)throw Error('Missing ft_substr allocation');
    return i+1+window.samples.filter(s=>s.cursor<i+1).length;
  });
  await f.locator('#time').evaluate((el,n)=>{el.value=n;el.dispatchEvent(new Event('input'));},allocation);
  assert.equal(await block.locator('[data-byte="uninitialized"]').count(),12);
  assert.equal(await f.locator('.press-tag').filter({hasText:'str → H3'}).count(),0);
  const copy=await f.evaluate(()=>{
    const writes=window.observed.map((e,i)=>({e,i})).filter(({e})=>e.kind==='byte-store' && e.from && e.fn.endsWith('::ft_substr'));
    const at=writes[3].i+1;
    return at+window.samples.filter(s=>s.cursor<at).length;
  });
  await f.locator('#time').evaluate((el,index)=>{el.value=index;el.dispatchEvent(new Event('input'));},copy);
  assert.deepEqual(await block.locator('.shop-cells b').allTextContents(),[...'0123',...Array(8).fill('?')]);
  await block.getByRole('button',{name:/\[3\] 3 0x33$/}).click();
  await f.getByRole('button',{name:'◎ Watch value'}).click();
  assert.match(await block.innerText(),/\[3\] 3 · 0x33/);
  await evidence(page,'workshop-copy');
  if(process.env.BOOBUG_WORKSHOP_MOVIE)
    await require('./record-workshop.cjs')(f,page,process.env.BOOBUG_WORKSHOP_MOVIE);
  await f.locator('#shopBack').click();
  await f.locator('#shopReport').click();
  const input=page.locator('.quick-input-widget input:visible').first();
  await input.fill(path.join(root,'release/ft-substr-20261123/failure-asan.txt'));
  await input.press('Enter');
  await f.locator('.shop-bench .shop-alarm').waitFor();
  assert.match(await f.locator('.shop-yard').innerText(),/15 B · freed/);
  assert.match(await f.locator('.shop-bench').innerText(),/allocation failed · 12 B/);
  assert.match(await f.locator('.shop-shelf').innerText(),/slot address/);
  assert.match(await f.locator('.shop-shelf').innerText(),/\.s ← NULL/);
  assert.match(await f.locator('.shop-shelf').innerText(),/new → 0x[0-9a-f]+ †/);
  assert.equal(await f.locator('.transport').isVisible(),false);
  await f.getByRole('button',{name:/First free.*free_all:114/}).click();
  await f.getByRole('button',{name:/Second attempt.*get_next_line:30/}).click();
  await evidence(page,'workshop-failure');
  console.log('PASS · allocation, copy, return, assignment, replay and ASan recording');
};

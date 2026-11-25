// Record the actual packaged window. The frame timestamps preserve slow Steps
// and the user's replay speed even when a screenshot takes longer than 50 ms.
const fs=require('node:fs/promises');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const os=require('node:os');
module.exports=async function recordWorkshop(f,page,destination){
  const dir=await fs.mkdtemp(path.join(process.env.KIROCREW_SCRATCH||os.tmpdir(),'press-movie-'));
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const start=await f.evaluate(()=>{
    const i=window.observed.findIndex(e=>e.kind==='alloc' && e.bytes===12 && e.fn.endsWith('::ft_substr'));
    if(i<0)throw Error('Missing the observed 12-byte allocation');
    return i+window.samples.filter(s=>s.cursor<i).length;
  });
  const seek=n=>f.locator('#time').evaluate((el,n)=>{el.value=n;el.dispatchEvent(new Event('input'));},n);
  await seek(Math.max(0,start-1));
  await f.locator('#speed').selectOption({label:'0.5×'});
  await f.locator('#workshop').evaluate(el=>el.scrollTop=0);
  const stamps=[];let recording=true;
  const capture=(async()=>{
    while(recording){
      const file=String(stamps.length).padStart(5,'0')+'.jpg';
      const now=performance.now();
      await page.screenshot({path:path.join(dir,file),type:'jpeg',quality:88,timeout:5000});
      stamps.push({file,now});await pause(25);
    }
  })();
  try{
    await pause(550);await f.locator('#replay').click();await pause(5800);
    if(await f.locator('#replay').getAttribute('aria-pressed')==='true')await f.locator('#replay').click();
    await pause(300);
    await f.locator('.press-tag').filter({hasText:'12 B'}).first().click({timeout:4000});
    await pause(1000);
    const current=f.locator('.shop-block').filter({hasText:/12 B/}).first();
    await current.locator('[data-cell="3"]').click();
    await pause(850);
    const release=await f.evaluate(()=>{
      const created=window.observed.findIndex(e=>e.kind==='alloc' && e.bytes===12 && e.fn.endsWith('::ft_substr'));
      const i=window.observed.findIndex((e,n)=>n>created && e.kind==='free');
      if(i<0)throw Error('Missing recorded release');
      const allocations=window.observed.slice(0,i).filter(e=>e.kind==='alloc');
      const id=allocations.findLastIndex(e=>e.ptr===window.observed[i].ptr)+1;
      if(!id)throw Error('Release has no recorded allocation');
      return {at:i+1+window.samples.filter(s=>s.cursor<i+1).length,id,bytes:allocations[id-1].bytes};
    });
    await seek(release.at-3);
    await f.locator('#workshop').evaluate(el=>el.scrollTop=0);
    await f.locator('#speed').selectOption({label:'0.25×'});
    await pause(450);await f.locator('#replay').click();await pause(740);
    if(await f.locator('#replay').getAttribute('aria-pressed')==='true')await f.locator('#replay').click();
    await seek(release.at);
    await f.locator('.shop-block.closed[data-block="'+release.id+'"]').filter({hasText:release.bytes+' B'}).waitFor();
    console.log('Recorded release · H'+release.id+' · '+release.bytes+' B');
    await pause(950);
  }finally{recording=false;await capture;}
  const list=stamps.flatMap(({file,now},i)=>['file '+file,'duration '+(((stamps[i+1]?.now??now+80)-now)/1000).toFixed(4)]);
  list.push('file '+stamps.at(-1).file);
  await fs.writeFile(path.join(dir,'frames.txt'),list.join('\n'));
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','concat','-safe','1','-i','frames.txt','-vf',
    'pad=ceil(iw/2)*2:ceil(ih/2)*2,fps=24','-c:v','libx264','-crf','19','-pix_fmt','yuv420p','-movflags','+faststart',path.resolve(destination)],{cwd:dir});
  await fs.rm(dir,{recursive:true,force:true});
};

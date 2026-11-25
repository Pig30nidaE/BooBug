// Rebuild the two review boards with the same recipes used by the app.
import {execFileSync} from 'node:child_process';
import {mkdtemp,writeFile,copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {recipe} from './pixels.mjs';
import {cast} from './edition.mjs';
import {study} from './rooms.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const scratch=await mkdtemp(path.join(process.env.KIROCREW_SCRATCH||tmpdir(),'press-proofs-'));
const cli=path.join(root,'node_modules/pixelbolt/bin/pixelbolt.js');
const title=(x,y,text,color='p')=>({op:'text',x,y,text,color});
async function board(name,w,h,ops){
  const paper=recipe(name,w,h,[{name:'board',ops:[{op:'rect',x:0,y:0,w,h,color:'k'},...ops]}]);
  const src=path.join(scratch,name+'.json'),out=path.join(scratch,name);
  await writeFile(src,JSON.stringify(paper));
  execFileSync(process.execPath,[cli,'render',src,'--out',out,'--scale','2']);
  await copyFile(path.join(out,name+'.png'),path.join(root,'examples/nightshift',name+'.png'));
}
const studies=[];
for(const [index,heading] of ['Vesper press / moth compositor','Sounding bell / cable diver'].entries()){
 const y=index*140;studies.push(title(6,y+5,heading),title(6,y+15,'ft_substr()  /  return str  /  line 120','l'));
 for(const op of study(index===0))studies.push({...op,y:op.y+y+26});
}
await board('directions',384,279,studies);
const proof=[];
function strip(y,label,ids){
 proof.push(title(6,y+14,label,'l'));
 ids.forEach((id,i)=>{
   const grid=cast.frames.find(f=>f.name===id).ops[0];proof.push({...grid,x:94+i*43,y});
 });
}
const seq=(base)=>[0,1,2,3].map(i=>base+i);
strip(3,'Walk / east',seq('stride-east'));
strip(36,'Inspect',seq('thread-wait'));
strip(69,'Touch',seq('thread-interact'));
strip(102,'Enter',seq('thread-rise'));
strip(135,'Allocate',seq('spool-open'));
strip(168,'Release',seq('spool-close'));
strip(201,'Room fittings',['proofPress','inkVat','forme','dryingRack','typeWheel']);
strip(234,'Data',['book','crystal','typeCase','looseHook','leakingSpool']);
await board('cast-and-motion',314,268,proof);

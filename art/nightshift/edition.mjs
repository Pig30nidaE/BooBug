import {Plate, palette, recipe} from './pixels.mjs';
import {fitting} from './furniture.mjs';
import {keeper,prop} from './cast.mjs';
import {foundry,width,height} from './rooms.mjs';

export const interior=recipe('vesper-room',width,height,[foundry().frame('cutaway')]);
export const cast=recipe('vesper-cast',32,32,[]);
cast.sheet.columns=8;
cast.anchor=[16,29];
function add(name,p,ms,points={}){cast.frames.push(p.frame(name,ms,{points}));return name;}
function clip(name,frames,loop=true){cast.animations[name]={frames,loop};}
for(const [name,pose,dir,durations] of [
 ['thread-idle','idle','east',[420,180,110,460]],['thread-wait','study','east',[260,140,200,250]],
 ['thread-interact','touch','east',[120,80,150,130]],['thread-walk','walk','east',[130,92,130,92]],
 ...['north','east','south','west'].map(d=>['stride-'+d,'walk',d,[130,92,130,92]]),
 ['thread-rise','enter','east',[72,80,108,120]]]){
 const sequence=durations.map((ms,i)=>add(name+i,keeper(pose,i,dir),ms,{sole:[16,29],tool:[pose==='touch'?25+[0,2,4,2][i]:25,16]}));
 if(name==='thread-rise'){clip('thread-spawn',sequence,false);clip('thread-disappear',[...sequence].reverse(),false);}
 else clip(name,sequence);
}
for(const [id,type] of Object.entries({crystal:'pointer',book:'slug',chest:'string',grave:'vacant',harvestGate:'gate',door:'gate',stopRune1:'flag',typeCase:'string',spool:'spool'})){
 const ports={pointer:[11,20],slug:[13,16],string:[12,16],spool:[6,11],vacant:[6,23]};
 add(id,prop(type),100,{socket:ports[type]||[16,19]});
}
const leaking=prop('spool');
leaking.line(20,20,25,24,'R');leaking.line(25,24,23,27,'r');leaking.line(23,27,29,29,'R');
leaking.rect(13,15,5,6,'a');leaking.rect(15,16,1,2,'p');leaking.dot(15,20,'p');
add('leakingSpool',leaking,100,{socket:[6,11]});
const loose=prop('pointer');
loose.line(13,21,16,24,'R');loose.line(16,21,13,24,'R');
add('looseHook',loose,100,{socket:[11,20]});
for(const [name,type] of [['spool-open','open'],['spool-close','close'],['ghost-idle','wisp'],['ghost-walk','wisp'],['ghost-rise','wisp']]){
 const frames=[0,1,2,3].map(i=>{const p=prop(type,i);
   if(name==='ghost-rise')for(let y=0;y<21-i*6;y++)p.rect(0,y,32,1,'.');
   return add(name+i,p,type==='wisp'?240:105,{socket:[15,11]});});
 if(name==='ghost-rise'){clip('ghost-spawn',frames,false);clip('ghost-disappear',[...frames].reverse(),false);}
 else clip(name,frames,type==='wisp');
}
for(let i=0;i<6;i++){
 const p=new Plate(32,32);const left=[0,15],top=[15,7],right=[31,15],bottom=[16,24];
 p.poly([left,top,right,bottom],'w');p.line(...left,...bottom,'b');p.line(...bottom,...right,'b');
 p.line(5,13,20,21,i%3===1?'o':'y');p.line(11,10,26,18,'y');p.line(9,17,13,15,'b');p.dot(13+i,13,'y');
 add('isoFloor'+i,p,100);
}
for(const id of ['proofPress','inkVat','dryingRack','forme','typeWheel'])add(id,fitting(id),120);
export function applyEdition(atlas){
 for(const [key,color] of Object.entries(palette))atlas.palette[key]??=color;
 for(const frame of cast.frames){
  const item={...frame,anchor:cast.anchor,palette};
  const at=atlas.frames.findIndex(f=>f.name===frame.name);
  if(at===-1)atlas.frames.push(item);else atlas.frames[at]=item;
 }
 Object.assign(atlas.animations,cast.animations);
}

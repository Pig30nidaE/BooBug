// The caption buttons project real slots and allocation IDs onto the cutaway.
// Coordinates are in the 384 × 112 Pixelbolt plate; labels remain browser text.
const width=384, height=112;
const stations={number:68,reference:122,press:192,storage:268,entry:32,exit:350};
const frames={number:'book',reference:'crystal',storage:'spool'};
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.dataset.reducedMotion==='true';

export class PressRoom {
 constructor(map,root){
   this.map=map;this.root=root;this.canvas=root.querySelector('canvas');
   this.bg=new Image();this.bg.onload=()=>this.paint(performance.now());this.bg.src=root.dataset.art;
   this.labels=new Map();
   for(const part of ['number','reference','storage']){
     const b=document.createElement('button');b.type='button';b.className='press-tag';
     b.style.left=100*stations[part]/width+'%';b.hidden=true;
     b.onclick=()=>this.model?.[part]?.inspect();root.append(b);this.labels.set(part,b);
   }
 }
 clear(){cancelAnimationFrame(this.tick);this.model=null;this.cue=null;}
 update(model){
   const old=this.model, now=performance.now();
   this.model=model;
   for(const [key,b] of this.labels){
     const item=model[key];b.hidden=!item;if(!item)continue;
     b.textContent=item.label;b.title=item.title||item.label;
     b.setAttribute('aria-pressed',String(!!item.selected));
     b.dataset.fault=String(!!item.fault);
   }
   const target=stations[model.station]||stations.press;
   const jump=old && (model.cursor<old.cursor || model.replay && !model.playing && old.cursor!==model.cursor);
   if(!old || old.key!==model.key || jump || old.playing&&!model.playing || model.halted || reduced()){
     this.cue=null;this.x=target;
     if(model.active && !model.halted && !jump && !reduced() && (!model.replay || model.playing))
       this.cue={start:now,from:model.kind==='returned'?stations.exit:stations.entry,to:target,kind:model.kind==='returned'?'returned':'enter'};
   }else if(old.cursor!==model.cursor || old.active!==model.active || old.station!==model.station){
     const rapid=old.playing && now-(this.eventTime??0)<150;
     const from=rapid?target:(this.x??target);
     this.cue=model.active?{start:now,from,to:target,kind:model.kind}:null;
     this.eventTime=now;
   }
   this.paint(now);
 }
 paint(now){
   cancelAnimationFrame(this.tick);
   const m=this.model, atlas=this.map.atlas, img=this.map.image;
   if(!m||!atlas||!img.naturalWidth||!this.bg.naturalWidth)return;
   const c=this.canvas.getContext('2d');c.imageSmoothingEnabled=false;c.clearRect(0,0,width,height);c.drawImage(this.bg,0,0,width,height);
   const stamp=(id,x,foot,scale=1,flip=false,source=img)=>{
     const f=atlas.frames[id];if(!f)return;
     const {x:sx,y:sy,w,h}=f.frame;
     c.save();c.translate(Math.round(x),Math.round(foot));if(flip)c.scale(-1,1);
     c.drawImage(source,sx,sy,w,h,-Math.round((f.anchorPx?.x??16)*scale),-Math.round((f.anchorPx?.y??29)*scale),Math.round(w*scale),Math.round(h*scale));c.restore();
   };
   const shadow=(x,y,w)=>{c.fillStyle='#222728';c.fillRect(Math.round(x-w/2),y,w,2);};
   // Wall furniture cannot masquerade as a second copy of a live allocation.
   const furniture={spool:'typeWheel',forme:'dryingRack',harvestGate:'forme'};
   if(m.fitting && m.fitting!=='proofPress') stamp(this.map.clip(furniture[m.fitting]||m.fitting,0),314,48,.72);
   const cue=reduced()?null:this.cue, elapsed=cue?now-cue.start:Infinity;
   const travel=cue?Math.min(360,Math.abs(cue.from-cue.to)*4):0;
   const t=travel?Math.min(1,elapsed/travel):1;
   this.x=cue?cue.from+(cue.to-cue.from)*t:(stations[m.station]||stations.press);
   const socket=part=>{
     const frame=atlas.frames[m[part]?.sprite||frames[part]];
     return {x:stations[part]+(frame?.points?.socket?.x??16)-(frame?.anchorPx?.x??16),
       y:75+(frame?.points?.socket?.y??23)-(frame?.anchorPx?.y??29)};
   };
   if(m.reference?.related && m.storage){
     c.strokeStyle=m.reference.fault?'#e37559':'#8fb8aa';c.setLineDash([3,3]);
     const hook=socket('reference'), reel=socket('storage');
     c.beginPath();c.moveTo(hook.x,hook.y);c.lineTo(hook.x+10,82);c.lineTo(reel.x-9,82);
     c.lineTo(reel.x,reel.y);c.stroke();c.setLineDash([]);
   }
   for(const part of Object.keys(frames)){
     const item=m[part];if(!item)continue;
     const x=stations[part], selected=item.selected, active=m.active && part===m.station;
     if(selected||active){c.fillStyle=selected?'#bde1c3':'#e9c389';c.fillRect(x-11,77,22,1);c.fillRect(x-11,74,1,3);c.fillRect(x+10,74,1,3);}
     shadow(x,75,19);
     let sprite=item.sprite||frames[part];
     if(part==='storage' && elapsed<480 && ['alloc','free'].includes(cue?.kind) && m.lifecycle){
       sprite=this.map.clip(cue.kind==='alloc'?'spool-open':'spool-close',elapsed);
     }
     stamp(sprite,x,75);
     if(part==='storage' && item.spirit){
       const phase=m.playing&&!reduced()?now:0;
       stamp(this.map.clip('ghost-idle',phase),x+16+Math.round(Math.sin(phase/680)*2),63,0.62);
     }else if(part==='storage' && m.lifecycle && cue?.kind==='free' && elapsed<420){
       c.save();c.globalAlpha=1-elapsed/420;
       stamp(this.map.clip('ghost-disappear',elapsed),x+16,63-Math.round(elapsed/28),.62);c.restore();
     }
   }
   if(m.active){
     let x=this.x-20, y=77;
     let clip=cue?.kind==='enter' && elapsed<160?'thread-spawn':t<1?(cue.to<cue.from?'stride-west':'stride-east'):
       cue?.kind==='enter' && elapsed<380?'thread-spawn':
       m.touch?'thread-interact':'thread-wait';
     const pose=t<1?elapsed:elapsed-travel;
     const key=t<1||clip==='thread-spawn'?this.map.clip(clip,pose):
       m.touch && pose<480?this.map.clip(clip,pose):clip+(m.touch?'2':'1');
     if(m.touch && t===1 && m[m.station]){
       const port=socket(m.station),contact=atlas.frames['thread-interact2'];
       x=port.x-(contact.points.tool.x-contact.anchorPx.x)*1.12;
       y=port.y-(contact.points.tool.y-contact.anchorPx.y)*1.12;
     }
     shadow(x,y,17);
     const variants=this.map.robes;
     stamp(key,x,y,1.12,false,variants?.[(this.map.slots.get(m.thread)||0)%variants.length]||img);
     c.fillStyle='#fff0c0';c.fillRect(Math.round(x)-2,37,5,1);c.fillRect(Math.round(x)-1,38,3,1);c.fillRect(Math.round(x),39,1,1);
   }
   if(!reduced() && ((cue && elapsed<travel+520) || (m.playing && m.storage?.spirit))){
     this.tick=requestAnimationFrame(time=>this.paint(time));
   }
 }
}

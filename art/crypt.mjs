import { paintHallows } from './hallows.mjs';

// Editable Pixelbolt source. The MCP renderer exports the PNG used by the map.
export const crypt = {
  version: 1, name: 'lantern-crypt', width: 32, height: 32,
  sheet: {columns: 8, padding: 0, scale: 1},
  palette: {
    k:'#171423', n:'#262139', d:'#352c49', s:'#51415f', h:'#726080', l:'#a58ba9',
    v:'#4c336f', p:'#7853a0', P:'#b78ee0', W:'#f2dded', a:'#612f39', o:'#ad5038',
    O:'#ed8645', g:'#ffc677', G:'#fff2b4', m:'#1e5156', t:'#38938a', T:'#78d4b2',
    i:'#c2ffdc', b:'#41343d', w:'#785449', y:'#a97b57', D:'#383043', E:'#514054', H:'#aa724e'
  }, symbols: {}, frames: [], animations: {}
};
const frames = crypt.frames;
const rect = (x,y,w,h,color) => ({op:'rect',x,y,w,h,color});
const line = (x,y,x2,y2,color) => ({op:'line',x,y,x2,y2,color});
const dot = (x,y,color) => rect(x,y,1,1,color);
function grid(x,y,rows) {
  const width=Math.max(...rows.map(row=>row.length));
  return {op:'grid',x,y,rows:rows.map(row=>row.padEnd(width,'.'))};
}
function frame(name,ops,duration=130){frames.push({name,duration,ops});return name}
function anim(name,seq,loop=true){crypt.animations[name]={frames:seq,loop}}
// Irregular slate slabs share their edge colour across all four variants.
for(let variant=0;variant<4;variant++){
  const ops=[rect(0,0,32,32,'d')];
  const cuts=[0,10+(variant%2)*2,23-variant%2,32];
  for(let row=0;row<3;row++){
    const split=(row*7+variant*3)%12+9;
    for(const [left,right] of [[0,split],[split+1,32]]){
      const top=cuts[row],bottom=cuts[row+1]-1;
      ops.push(rect(left,top+1,right-left,bottom-top,'s'),
        line(left+1,top+1,right-2,top+1,'h'),
        dot(left,top+1,'d'),dot(right-1,bottom,'d'));
    }
  }
  const x=4+variant*4;
  ops.push(line(x,13,x+2,15,'d'),line(x+2,15,x+1,17,'d'),
    dot(x+3,15,'h'),dot(26,27,'h'));
  frame('floor'+variant,ops);
}
const wall=[rect(0,4,32,28,'k'),rect(0,5,32,5,'h'),rect(0,6,32,2,'l')];
for(let r=0;r<3;r++)for(let x=-(r%2)*6;x<32;x+=12){
  let a=Math.max(0,x+1),b=Math.min(31,x+11);
  wall.push(rect(a,11+r*6,b-a+1,5,r===0?'s':'d'),line(a,11+r*6,b,11+r*6,'h'));
}
frame('wall',wall);
frame('keep',[...wall,rect(2,4,28,26,'d'),rect(4,6,23,22,'s'),
  grid(1,0,['hhhhhh....hhhhhh....hhhhhh','hllllh....hllllh....hllllh','hsssshhhhh hssshhhhh hsssh','hssssssssssssssssssssssssh','dddddddddddddddddddddddddd']),
  grid(10,11,['....hhhh....','..hhllllhh..','.hlsddddslh.','hlsdnkkndslh','hsdnkggkndsh','hddnkggknddh','hddnkggknddh','hddnkggknddh','hddnkkkknddh','hhhhhhhhhhhh']),
  rect(1,28,30,2,'h'),rect(0,30,32,2,'d')]);
frame('door',[grid(3,5,['........hhhhhhhh','......hhllllllllhh','....hhllsshhsshhllhh','...hlhsddnnnnnnssdhlh','..hlsdnnkkkkkkkknndslh','.hlsdnkkwwwwwwwwkkndslh','hlsdnkwwyywwyywwwwkndslh','hlsdkwwywwwwywwwwwwkdslh','hlsdkwwywwwwywwwwwwkdslh','hlsdkddddhhhhhhddddkdslh','hlsdkwyywwwwywwwgwwkdslh','hlsdkwwywwwwywwwOwwkdslh','hlsdkwwywwwwywwwwwwkdslh','hlsdkddddhhhhhhddddkdslh','hlsdkwwywwwwywwwwwwkdslh','hlsdkwwywwwwywwwwwwkdslh','hhhhhhhhhhhhhhhhhhhhhhhh','llllllllllllllllllllllll','dddddddddddddddddddddddd'])]);
frame('tree',[grid(1,0,['..............kk','..............sd......h','........d.....sd.....sd','........ds...ssd....sd','...h....dss..sd...ssd','...sd....dsdsd...ssdd..s','....sd....dssd..sdd...sd','.....sss...ssd.ss...sss','..ss..dds..hsdsd..sss','....ssssdd.hssd.ssd','.......ddsshssssd','..........shssdd','..........shsd','.........shssd','.........shssd','..........hssd','..........hsdd','.........shssd','........shhssdd','......sshhssdsdd','....ddsssdssddssd','...ddddd.dddd..ddd'])]);
frame('grave',[grid(7,9,['....ssssssss','..sshlllllhhs','.shhhhhhhhhhhs','shhshhhdhhhhhs','shhhdddddshhhs','shhhhhhdhhhhhs','shhhhhhdhhshhs','shhhhhhhhhhhhs','shhssssssshhds','shhhhhhhhhhdds','shhhhhhhhhddds','shhhhhhhhddsss','shhsssssssssss','hhhhhhhhhhhhhh','dddddddddddddd'])]);
const props={
 chest:['..wwwwwwwwwww','wwyyggyyyyggyyw','wywwOwwwwwOwwyw','wyyyOyyyyyOyyyw','ddddgggggggdddd','wywwOwwgwgOwwwd','wyywOwwggwOwwwd','wyyyOwwwwwOwwdd','ddddddddddddddd'],
 crystal:['......i','.....iTT','....iTTTt','...iTTTttt','..iTTTTtttm','..TTTtttttm','...TTttttm','....Ttttm','.....ttm','......m'],
 book:['..pppppppppp','ppPPPPPPPPPPp','pPPvvggvvvPPp','pPPvgGGgvvPPp','pPPvvggvvvPPp','pPPvvvvvvvPPp','ppppppppppppp','pWlllWllllllp','ppppppppppppp'],
 zombie:['.....mmmmmm','...mmTTTTTtm','..mTTtmmTTTtm','..mTkOkTkkTtm','..mtkkTTOkTtm','...mTTmmTTtm','....mTkkTmm','..vvvmmmmvvm','mTtPpvppvpppmm','mTTmPppvvppTm','...vpppppppm','...dssdssdd','...dd...ddd'],
};
for(const [name,rows] of Object.entries(props))frame(name,[grid(8,9,rows)]);
const torch=[];
for(let f=0;f<4;f++)torch.push(frame('torch'+f,[
 rect(14,19,4,10,'w'),rect(13,19,6,3,'y'),rect(15,23,1,5,'y'),
 grid(12+(f%2),9,['....O','...OO','..Ogo','.OggO','OgGggO','OgGGgO','.OOgO','..oo']),
 dot(16+(f%3),6+f%2,'g'),dot(13,8-f%3,'O')],120));
anim('burn',torch);
const hat=['..........kk','.........kppk','........kpPvk','.......kpPvkk','......kpPvvk','.....kpPpvvvk','....kpPpvvvppk','...kpppOggOvvvk','.kkpppOOGGOppvvkk','kppPPPPPPppppvvvvk','.kkkkkkkkkkkkkkkk'];
const pumpkin=['..aoOOOgoOOoa','.aoOgOgggOgoOa','aoOgOgOgOgOgOoa','aOOkkOggOkkgOoa','aOokgOooOgkgOoa','.ooOggkkggOOoa','..aoOkkggkkOa','...aaoOOOooa'];
const robe=['....pPpppk','...pPPpppvk','..pPPpggppvk','.pPpppgOpppvk','pPPppppppppvvk','kpvvppvvvvppvk','..kkvkkvkkvkk'];
const ghostHead=['.......tttttt','.....tTTiiTTTtt','....tTiiiiiTTTTt','...tTiiiiiiiiTTTt','..tTiiiiiiiiiiTTTt','..tTiimmiiimmiiTTt','..tTiimkiiimkiiTTt','..tTiiiTiiiiiTiTTt','..tTiiiiiimmiiiTTt','...TiiiiiiiiiiiTTt','...TiiiiiiiiiiTTTt'];
function actor(kind,pose,f){
 let walk=pose==='walk',b=walk?[0,1,0,1][f]:0;
 const ops=[];
 if(kind==='thread'){
   ops.push(grid(7,1+b,hat),grid(9,11+b,pumpkin),grid(9,19+b,robe),
   grid(10,25,walk&&f%4===1?['..dd.....dd','..bb.....ww','........www']:walk&&f%4===3?['..dd.....dd','.ww......bb','www']:['..dd.....dd','.www....www']),
   grid(22,17+(walk?f%2:0),['..yy','..yw','.yyw','..ww','..ww','..ww','..ww','..ww','..ww']),
   dot(25,15+f%3,'g'));
   if(!walk&&f===2)ops.push(line(12,15,15,15,'O'),line(19,15,21,15,'O'));
   ops.push(line(10,24,11+(f%2),23,'P'),dot(21,5+b,'p'));
 }else{
   ops.push(grid(5,3+b,ghostHead),grid(8,14+b,[
    'tTiiiiiiiiiTTTt','tTiiiiiiiiiTTTt','tTiiiiiiiiTTTtt','tTTiiiiiTTTTtm','tTTTiiiTTTTttm',
    ['tTTTiiTTttttm','.TTTiiiTttttm','tTTiiiTTttm','.tTTTiiTTttm'][f],
    ['tTtTTTTttmtt','..TTTtTTttmt','TTtTTTTttm','..tTttTTTtmt'][f],
    ['tt..Tttt..t','..Tt..ttt..t','t...Tttt.t','..t...Tttt.t'][f]]),
    grid(5,13+f%2,['.TT','TiT','tT']),grid(22,12+(walk?2-f%2:f%2),['TT','TiT','.tt']));
   if(!walk&&f===2)ops.push(line(11,9,14,9,'T'),line(17,9,20,9,'T'));
 }
 return ops;
}
for(const kind of ['thread','ghost']){
 for(const pose of ['idle','walk']){
   anim(kind+'-'+pose,[0,1,2,3].map(i=>frame(kind+'-'+pose+i,actor(kind,pose,i),pose==='idle'?[360,180,110,230][i]:120)));
 }
 // Reveal in staggered horizontal bands, with a moving rim of sparks.
 const entry=[];
 for(let i=0;i<4;i++){
   const ops=actor(kind,'idle',i),height=23-i*7;
   for(let x=0;x<32;x+=4)ops.push({op:'clear',x,y:0,w:4,h:height+(x%3)});
   for(let j=0;j<5;j++)ops.push(dot(5+(j*7+i*3)%22,height+(j%3),j%2?'G':'T'));
   entry.push(frame(kind+'-rise'+i,ops,100));
 }
 anim(kind+'-spawn',entry,false);anim(kind+'-disappear',[...entry].reverse(),false);
}
// The revenant lurches at the fault site after a confirmed ASan report.
for(const state of ['idle','walk']){
  const seq=[];
  for(let i=0;i<4;i++){
    const rows=[...props.zombie];
    rows[4]=i===2?'..mtkkTTOkkTm':rows[4];
    rows[8]=i%2?'..mPpvppvpppmmTT':'mTtPpvppvpppmm';
    rows[9]=i%2?'..mmPppvvppTmm..':'mTTmPppvvppTm';
    rows[11]=state==='walk'?(i%2?'..dd.....ddd':'....ddd..dd'):rows[11];
    seq.push(frame('zombie-'+state+i,[grid(8,8+(state==='walk'?i%2:0),rows)],state==='idle'?220:135));
  }
  anim('zombie-'+state,seq);
}
const revenantRise=[];
for(let i=0;i<4;i++){
  const ops=[grid(8,8,props.zombie),{op:'clear',x:0,y:0,w:32,h:20-i*5},
    dot(9+i,18-i*3,'T'),dot(24-i,16-i*3,'t')];
  revenantRise.push(frame('zombie-rise'+i,ops,100));
}
anim('zombie-spawn',revenantRise,false);
anim('zombie-disappear',[...revenantRise].reverse(),false);
frame('ledge',[rect(0,0,32,7,'s'),rect(0,1,32,2,'l'),rect(0,4,32,2,'h'),
 grid(0,7,['ssdhhhssddhhhsddsshhhdssddhhssdd','sdshhssdddshhdddsdshhddssdhhssdd','sdshhssdddsdhdddsdshsdssddhhssdd','sdshhssdddsdhdddsdshsdssddhhssdd','sdshssdnddsdsddnsdshsdssddhssddd','sdshsddnddsdsddnsdshsdssddhssddd','sdsssddnddsdsddnsdsssdssddsssddd','sdsssddnddsdnddnsssssddsdnsssddd','ndssdddnddsdnndnsssssddndnssdddn','ndssddd.ndsdnndnsssssddndnssdddn','ndssddd.ndsdnndnsssssddndnssdddn','.dssddn..dsdnndnssssdndn.nssddn.','.dssdnn..dsdn.dnssssdndn.nssddn.','..dddnn..dndn..nsssdn.nd..dsddn.','..dddnn..dnd...nsssdn..d..dsdd..','..ndnn....n....nssddn.....dsdd..','...nn..........nddddn.....dndn..','...n............nddn.......nn...','.................nn........n....'])]);
frame('pine',[grid(1,1,['..............n','.............ndn','............ndsn','...........ndssdn','..........nddsssdn','.........ndddsssdnn','...........ndssdn','.........ndddsssdn','.......nddddssssddn','......nddddsnssddndn','..........ndsssdn','........nddssshsdn','......ndddsssshssddn','....nnddssdsssshssddnn','..nndddssddnsssdssdddnn','.......ndddssssdnn','.....ndddssshssdddn','...nddddssshhsssdddnn','.nndddsssdssshsssddddnn','nnnddddssdnsssddsssddnnn','..........nssddn','...........nsddn','...........nsddn','..........nnsddnn'])]);
frame('path',[rect(0,10,32,13,'d'),rect(0,11,32,10,'s'),line(0,11,31,11,'l'),line(0,20,31,20,'h'),rect(5,13,1,6,'d'),rect(20,13,1,6,'d'),rect(3,17,5,1,'h'),rect(17,15,6,1,'h')]);
frame('rune',[grid(9,8,['.......P','......pPp','..p..p...p..p','...Pp..W..pP','....p.WPW.p','...Pp..W..pP','..p..p...p..p','......pPp','.......P'])]);
frame('fork',[grid(7,7,['..hh.........hh','...lh.......hl','....lh.....hl','.....lh...hl','......lhlhl','.......hPh','........h','........h','........h'])]);
frame('mote',[grid(13,12,['..g','..O','gOGO g','..O','..g'])]);
frame('banner',[grid(9,1,['yyyyyyyyyyyyyyy','kppppppppppppk','kpvvvvvvvvvppk','kpvvvPPvvvvppk','kpvvPggPvvvppk','kpvPgGGgPvvppk','kpvvPggPvvvppk','kpvvvPPvvvvppk','kpvvvvvvvvvppk','kpvvvvvvvvvppk','.kpvvvvvvvppk','..kpvvvvvppk','...kpvvvppk','....kppppk','.....kppk','......kk'])]);
frame('spire',[grid(0,0,['...............ggggg','...............gOOg','...............y','..............ppp','.............pPppp','............pPPpvvv','...........pPPpppvvv','..........pPPppvvvvvv','.........pPPpppppvvvvv','........PPPPppppvvvvvvv','.......pPPpppppppvvvvvvv','......pPPPPpppppvvvvvvvvv','.....pPPpppppppppvvvvvvvvv','.....hhhhhhhhhhhhhhhhhhhhh','......slllllhhhhhhhhhhhhs','......shhhssssssssssssdds','......shhsssnkkkkndsssdds','......shhssnkOgOgkndssdds','......shhssnkggggkndssdds','......shhssnkOggOkndssdds','......shhssnkkkkkkndssdds','......shhhssssssssssssdds','.....lllllllllllllllllllll','.....hhhhhhhhhhhhhhhhhhhhh','......shhhsssssssssddddds','......shhhhsssssssssdddds','......shhsssssssssssdddds','......shhhsssssssssddddds','.....hhhhhhhhhhhhhhhhhhhhh','.....sssssssssssssssssssss'])]);
frame('moon',[{op:'ellipse',x:3,y:3,w:25,h:25,color:'o'},
 {op:'ellipse',x:3,y:2,w:24,h:24,color:'g'},{op:'ellipse',x:5,y:3,w:18,h:20,color:'G'},
 {op:'ellipse',x:6,y:10,w:5,h:3,color:'g'},{op:'ellipse',x:14,y:4,w:3,h:2,color:'g'},
 rect(1,20,13,2,'s'),rect(4,19,6,1,'h'),rect(17,24,14,2,'s')]);

// Isometric floor plane, 32 by 16 pixels. All walls share its two back edges.
for(let f=0;f<6;f++){
 const ops=[];
 for(let y=0;y<16;y++){
   const half=y<8?(y+1)*2:(16-y)*2;
   ops.push(rect(16-half,8+y,half*2,1,f===5?'w':f===4?'m':f%2?'s':'d'));
 }
 ops.push(line(0,15,15,8,f===4?'t':f===5?'y':'h'),line(16,8,31,15,f===4?'t':f===5?'y':'s'),
  line(0,16,15,23,'n'),line(16,23,31,16,'n'));
 if(f<4){
   ops.push(line(7,12,22,19,'d'),line(8,12,22,18,'s'),line(16,16,23,12,'d'),dot(13+f,12+f%2,'h'));
   if(f===2)ops.push(line(9,16,14,18,'m'),dot(11,16,'t'));
 }else if(f===4)ops.push(line(7,16,15,20,'t'),line(15,20,24,16,'t'),dot(16,15,'T'));
 else ops.push(line(6,15,16,10,'g'),line(16,10,26,15,'O'),line(7,17,16,21,'o'),dot(16,15,'g'));
 frame('isoFloor'+f,ops);
}
for(const side of ['left','right']){
 const mirror=x=>side==='left'?x:31-x;
 const wallOps=[];
 for(let col=0;col<16;col++){
   const y=12-Math.floor(col/2),x=mirror(col);
   wallOps.push(rect(x,y,1,13,side==='left'?'s':'d'),dot(x,y,side==='left'?'l':'h'),dot(x,y+1,'h'),dot(x,y+6,'n'),dot(x,y+12,'n'));
   if(col%8===2)wallOps.push(rect(x,y+2,1,4,'d'));
   if(col%8===6)wallOps.push(rect(x,y+7,1,4,'n'));
 }
 frame('isoWall'+side,wallOps);
 const rail=[];
 for(let col=0;col<16;col++){
   const y=16+Math.floor(col/2),x=mirror(col);
   rail.push(rect(x,y-2,1,4,'d'),dot(x,y-2,'h'),dot(x,y+1,'k'));
 }
 frame('isoRim'+side,rail);
}
frame('arch',[grid(3,3,['.........hhhhh','.......hhllhhhhh','.....hhllhhddssshh','....hllhddnnnndssh','...hllhddn....ndssh','..hllhddn......ndssh','.hllhddn........ndssh','hllhddn..........ndssh','hlhddn...........ndssh','hlsdn............ndssh','hlsdn............ndssh','hlsdn............ndssh','hlsdn............ndssh','hlsdn............ndssh','hlsdn............ndssh','hhsdn............ndssh','hhlsn............ndshh','lldss............hshhh','ssddd............dsddd'])]);
frame('shelf',[grid(4,5,['...........yyyy','.......yyyyyywwyyy','...yyyyyywwwwwwwwwyy','yyyyywwwwwwwwwyyyywd','ywwwwwwwwwyyyywwwwwd','yppvOwwyyywTTppOgwdd','yPPvOwwwwwwTtppOgwdd','yppvOggwwwtTvpPOgwdd','ywwwwwwwwwwwwwwwwwdd','yyyyyyyyyyyyyywwwwdd','yvvOttPPwwggOppPwwdd','ypvOttPPwwOOOvvPwwdd','ywwwwwwwwwwwwwwwwwdd','yyyyyyyyyyyyyyywwwdd','wwwwwwwwwwwwwwwwdddd'])]);
frame('altar',[grid(5,7,['.........llll','......lllPPWlllh','...lllPPPvPPPPlllh','..hPPlPPWPPvPvvvph','..hpPvvPPpppvpppsh','..shppvvvvvvvvsssd','...sshhhhhhhhhsssd','.....sdddddddsdd','.....shssssssdhd','.....shssdsssdhd','...hhshssdssssshhh','..hllllhhhhhhhhhhs','..shhhsssssssssssd','...ddddddddddddd'])]);
for(const dir of ['north','east','west','south']){
 const seq=[];
 for(let i=0;i<4;i++){
   const b=i%2;
   const face=dir==='north'?['..oooOOOOoooo','..oOOOgOOOoooa','.oOOOgOgOOOoooa','.oOOOgOgOOOoooa','..oOOOgOOOoooaa','...oOOOoOooaaa','....ooooooaaa']:dir==='south'?pumpkin:
    ['...aoOOOgooa','..aoOOOgOOOoa','.aoOgOOgOOkOoa','aoOgOOgOOKgOoa','aoOgOOgOOkkOoa','.ooOggOgOgOoa','..aoOOOokgoa','...aaoOOOoa'].map(r=>(dir==='west'?r.split('').reverse().join(''):r).replaceAll('K','k'));
   const legs=i===1?['.ww......dd','www......dd','.........ww']:i===3?['..dd.....ww','..dd.....www','.www']:['..dd....dd','.www....www'];
   seq.push(frame('stride-'+dir+i,[grid(10,25,legs),grid(9,18+b,robe),grid(9,10+b,face),grid(7,0+b,hat),grid(dir==='west'?5:22,17+b,['.yy','.yw','.ww','.ww','.ww','.ww','.ww']),dot(dir==='west'?7:24,16+b,'g')],110));
 }
 anim('stride-'+dir,seq);
}
for(const pose of ['wait','interact']){
 const seq=[];
 for(let i=0;i<4;i++){
   const ops=actor('thread','idle',i);
   if(pose==='wait')ops.push(line(11,16,14,16,'o'),line(19,16,21,16,'o'),grid(7,20,['pppPP','..pPp']));
   else ops.push(grid(19+i%2,19-i%3,['pPPpg','..Pgg']),dot(24+i%3,16-i%3,'G'));
   seq.push(frame('thread-'+pose+i,ops,145));
 }
 anim('thread-'+pose,seq);
}
for(const effect of ['stopRune','stepRune']){
 const seq=[];
 for(let i=0;i<4;i++)seq.push(frame(effect+i,[line(3+i,16,15,10+i,'O'),line(15,10+i,28-i,16,'g'),line(3+i,17,15,22-i,'o'),line(15,22-i,28-i,17,'O'),
   grid(12,12,effect==='stopRune'?['.ooo.','oOOOo','oOgOo','oOOOo','.ooo.']:['..T','.TiT','TiWiT','.TiT','..T'])],120));
 anim(effect,seq);
}

// The stone plinth, soil and fixtures ground connected rooms in the same crypt.
for(let n=0;n<3;n++){
 const ops=[];
 for(let y=0;y<16;y++){
   const hw=y<8?(y+1)*2:(16-y)*2;
   ops.push(rect(16-hw,y+8,2*hw,1,n===0?'n':n===1?'d':'m'));
 }
 for(let i=0;i<8;i++){const x=10+(i*7+n*3)%12,y=12+(i*3+n)%7;
   ops.push(rect(x,y,1+i%3,1,n===2?'t':n===1?'s':'d'));}
 frame('earth'+n,ops);
}
frame('column',[grid(8,1,['.......hhh','....hhhlllhhh','..hhlllWWlllhh','..hlllhhhllshh','..shhhhsshssdd','...dhssddssdd','....shhsdsdd','....shhsdsdd','....shhsdsdd','....shhsdsdd','....shhsdsdd','....shhsdsdd','....shhsdsdd','....shhsdsdd','....shhsdsdd','....shhsdsdd','....shhsdsdd','...hshhsdssdh','..hlllhhhsssdh','.hlllhhhhsssddh','.shhhssssdddddd','..dddddddddddd'])]);
frame('pumpkins',[grid(3,10,['.......m....t','......tm...m','....oooOoo.m','..ooOggOgOooo','..oOgOgOOgOgooa','..oOkggOkkOOgOa','..oOOkgOOkgOgoa','...aOOkkkOggoa','....aoOoooOoa....m','.....aaaaaaa...oOOoo','.............ooOgOgooa','............oOkkOOkkOa','............oOOgkkgOoa','.............aoOOOgOa','..............aaaaaa'])]);
frame('grate',[grid(4,10,['..........hhhh','........hhdkkdhh','......hhdskkkksdhh','....hhdskkshskkkkdhh','..hhdskkshskkshskksdhh','hhdskkshskkshskkshskkdhh','..hhshskkshskkshskkdhh','....hhskshskkshskdhh','......hhskkshskdhh','........hhskkdhh','..........hhsh'])]);
frame('candleRing',[grid(5,7,['...G............g','...g...........Gg','...l.......G....l','...l.......g....l','...l.......l....l','..hh.......l...hhh','...........l','......g...hhh','.....Gg','......l','......l','.....hhh'])]);

// Room fixtures, storage objects and floor marks share the dungeon palette.
const sigils = {
  urn: ['....hhhhhhh','...hllssssh','....hssssd','...ppPPPPvv','..pPWWPPppvv','.pPWPvggvppvv','.pPPvvggvvppv','.ppPvvggvvppv','..ppPPPPppvv','...vvppppvv','....hllssh','...hhsssdhh'],
  keyScroll: ['..yyyyyyyyy','..yGGgggggyw','..ygGGGgggyw','..ygOOgggGyw','..yggggGGgyw','..yyggOOggywww','...yyyyyyyy..gGg','............gG.Gg','.......ggggggGGg','.......g.g....g'],
  inkwell: ['..........iii','.........iTTt','........iTTtm','.......iTTtm','......iTttm','.....Tttm','....thhht','...hllssh','..hPPppvph','.hPWWPPppvh','.hPWPppppvh','..hppppvvh','...hhhhhh'],
  cabinet: ['..hhhlllllhhh','.hyyyyyyyyyywh','hyyggggggggyywh','hwwyyyyyyyywwwh','hwyyggyyyyyywwh','hwwwwwwwwwwwwwh','hwyyyyyyggyywwh','hwwwwwwwwwwwwwh','hwyyggyyyyyywwh','hwwwwwwwwwwwwwh','..ww........ww'],
  obelisk: ['.......i','......iTt','.....iiTTt','.....iTTtm','.....iTmtm','.....iTTtm','.....iTmtm','.....tTTtm','.....tTTmm','...hhhllsshh','..hllsssshssh','.hsssssddddssh'],
  ouroboros: ['.....ttTTtt','...tTiTTTTttm','..tTitm..mtTtm','.tTtm.....mtTm','.tTtm......tTm','.mTTt.....iTTm','..mTTtt...TiTT','...mmTTttiTkkTt','.....mmmttTTTm','..........mTt'],
  gateIf: ['.....gg','....gOOg','...gO..Og','..gO....Og','.gO......Og','..gO....Og','...gO..Og','....gOOg','.....gg'],
  gateLoop: ['...TTTTTTt','..TTmmm..Tt','.TT......Tt','.Tt......TT','.Tt....iTTTT','.TT.....TTT','..TT.....T','...TTTTt'],
  gateSwitch: ['..P...P...P','..p...p...p','..p...p...p','..ppppPpppp','......P','......p','......p'],
};
for (const [name, rows] of Object.entries(sigils)) frame(name,[grid(8,10,rows)]);
for (const kind of ['sluice','cauldron']) {
  const sequence = [];
  for (let f=0; f<4; f++) {
    const body = kind === 'cauldron'
      ? ['....hhllllllhh','..hllTTiiTTTllh','.hhTTiiiTTtttshh','.hshhhhhhhhhhhsh','..hPpppvvvvvpsh','..hpPPpvggvvpsh','..hPPppvggvppsh','...hppppvvppsh','....hhssssshh','....sh....sh']
      : ['...hhhllllllhh','..hlllssssssssh','.hssddkkkddssssh','.hssdkTTTtkdsssh','.hssdkTTTtkdsssh','..hhhkTTTtkhhhh','.....tTTTtt','.....tTTTtt','....ttTTTTtt','..ttTTTiiTTttt'];
    const ops=[grid(7,14,body)];
    if(kind==='cauldron') {
      ops.push(grid(13+f%2,6,['.mT','..Tt','.tt','mt']),dot(19,11-f,'i'),dot(11,13-(f%2)*2,'T'));
    } else {
      ops.push(line(13,18+f,13,19+f,'i'),line(15,20+(f+2)%4,15,21+(f+2)%4,'i'));
    }
    sequence.push(frame(kind+f,ops,160));
  }
  anim(kind,sequence);
}

paintHallows({ frame, anim, grid, rect, line, dot });

for (const [name, rim] of [['stackStone','h'], ['stackLit','T']]) {
  const ops = [];
  for (const y of [13, 9, 5]) {
    ops.push(grid(3, y, ['............hhh','.........hhhssslll','......hhhssssssssslll',
      '...hhhssssssssssssssslll','hhhsssssssssssssssssssssll','dddhhhssssssssssssssslllhh',
      '...dddhhhssssssssslllhhh','......dddhhhssslllhhh','.........dddhllhhh','............ddd']));
  }
  ops.push(line(5,10,16,6,rim), line(16,6,26,10,rim), line(9,11,16,8,'s'), dot(16,10,rim));
  frame(name, ops);
}
const lock = [];
for (let i = 0; i < 4; i++) {
  const ops = [grid(6,8,['......hhlllhh','.....hh.....lh','.....hs.....sh','.....hs.....sh',
    '...yyygggggggyyy','..yywwwwwwwwwwyyd','..ywwwwwggwwwwwyd','..ywwwwgGGgwwwwyd',
    '..ywwwwwggwwwwwyd','..ywwwwwggwwwwwyd','..yywwwwwwwwwwyyd','...yyyyyyyyyyyydd','.....ddddddddddd'])];
  ops.push(rect(8 + i * 3, 14, 2, 1, 'T'), dot(9 + i * 3, 13, 'i'));
  lock.push(frame('interlock' + i, ops, 180));
}
anim('interlock', lock);
frame('graveSoil', [grid(0,8,[
  '..............mmmm','............mmddddmm','..........mmddddddddmm',
  '........mmddddddssddddmm','......mmddddddssddddddddmm','....mmddddddssddssddddddddmm',
  '..mmddddddssddddddssddddddddmm','mmddddddssddddddddddssddddddddmm',
  'nnmmddddddssddddddddddddddddmmnn','..nnmmddddddssddddddddddddmmnn',
  '....nnmmddssddddddddddddmmnn','......nnmmddddddddddddmmnn','........nnmmddddddddmmnn',
  '..........nnmmddddmmnn','............nnmmmmnn','..............nnnn'])]);

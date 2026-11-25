import {Plate} from './pixels.mjs';
// The moth's folded wings, fur collar and printer's apron move independently.
export function keeper(pose='idle',i=0,dir='east'){
 const p=new Plate(32,32), walk=pose==='walk', reach=pose==='touch'?[0,2,4,2][i]:0;
 const bob=walk?[0,1,0,1][i]:pose==='study'?[0,1,2,1][i]:reach?1:0;
 const back=dir==='north';
 const wingBeat=pose==='idle'&&i===1 || pose==='study'&&i===2 || pose==='walk'&&i===3 ? -1:0;
 const sole=(x,y)=>{p.rect(x,y-3,3,4,'k');p.rect(x+1,y-2,2,2,'o');p.rect(x,y,5,2,'k');p.dot(x+3,y,'l');};
 sole(11+(walk?[0,2,1,-2][i]:0),28-(walk&&i===1?2:0));
 sole(18+(walk?[1,-2,0,2][i]:0),29-(walk&&i===3?2:0));
 p.stamp(8,14+bob,['....kkdddkk','..kktrrrrrrk','.kttRrrarraak','kttTRRggrraakk','kkttRrgggrrrak',
 '.kttrrwwwwrrak','.kttRrppyrraak','.kttRrppyraakk','..kmmaaarrak','...kkkkaakk']);
 const wing=back?2:0;
 p.stamp(2+wing+wingBeat,10+bob+wingBeat,['.........kkk','......kkypyk','....kkgppoyk','..kkgppiywkk','.kgppggowwk',
 'kpppooawwak','kygyakikaak','koyraipyaak','.kywaogyawk','.kwryggywkk','..kyRgywk','..kygywk','...kywk','...kkk']);
 if(back)p.stamp(15,12+bob,['kygk','koyggk','kyaoyggk','.kyagpggk','.kyoipkgk','..kwgoak','...kyyk','....kk']);
 p.stamp(10+Math.floor(reach/2),4+bob,back?['.k...k...k','..gk..k.gk','...kggkgk','..kgpppppk','.kppppggggk','kgggppgggok','.kooggggoy','..kyyyyok','...kpggk']:['k......k...k','.gk....gk.g','..kgk...kg','...kpgppgk','..kpppiiipk','.kgppkkppkkk','kggpikIkkIk','kggpikkppkk','.kogggpiyy','..kyoppgk','...kiipik']);
 // Furry ruff and the near wing's silk eyespot read at native resolution.
 p.dot(8+wing,17+bob,'i');p.dot(8+wing,18+bob,'g');
 p.line(12,24+bob,12,26,'w');p.line(19,24+bob,19,26,'w');
 p.stamp(10,13+bob,['.kpiipipk','kipiipppiik','.pippgpgpk','..gpgkgk']);
 if(!back){const x=19+reach,y=17+bob-(reach>1?1:0);
 p.line(18,17+bob,x+2,y+2,'k');p.rect(x,y,4,4,'a');p.rect(x+2,y+1,3,3,'p');
 p.line(x+3,y+3,x+6,y,'y');p.rect(x+4,y-2,6,3,'k');p.rect(x+4,y-2,5,1,'g');p.dot(x+7,y-1,'o');}
 if(pose==='idle'&&i===2){p.rect(16,10+bob,2,1,'k');p.dot(20,10+bob,'p');}
 if(dir==='south'){p.dot(11,10+bob,'k');p.dot(12,10+bob,'I');p.rect(14,12+bob,3,1,'o');}
 if(dir==='west')p.rows.forEach(row=>row.reverse());
 if(pose==='enter'||pose==='leave'){
   const phase=pose==='enter'?i:3-i;
   // Side-on silhouette in the doorway unfolds both wings on landing.
   const spread=[0.32,.62,1.03,1][phase], lift=[4,3,1,0][phase], original=p.strings();
   p.rect(0,0,32,32,'.');
   for(let y=0;y<32;y++)for(let x=0;x<32;x++)if(original[y][x]!=='.')
     p.dot(16+(x-16)*spread,y-lift,original[y][x]);
   if(phase<3)p.line(16,29,19+phase,29,'d');
 }
 return p;
}
export function prop(type,i=0){
 const p=new Plate(32,32), g=(x,y,rows)=>p.stamp(x,y,rows);
 if(type==='spool'||type==='vacant'||type==='open'||type==='close'){
  const height=type==='spool'?13:type==='vacant'?2:type==='open'?[3,6,10,13][i]:[13,10,6,2][i];
  p.oval(16,27,12,3,'k');p.oval(15,25,11,3,'w');p.oval(15,24,11,3,'o');
  p.rect(7,24-height,16,height,'t');p.rect(8,24-height,3,height,'T');p.rect(19,24-height,4,height,'m');
  for(let y=24-height+2;y<24;y+=3){p.line(9,y+1,21,y-1,'m');p.dot(11,y,'I');}
  p.oval(15,24-height,11,3,'y');p.oval(15,23-height,11,3,'g');p.oval(15,23-height,5,2,'b');p.dot(10,22-height,'p');
  if(height>7){p.rect(12,16,7,6,'p');p.rect(13,17,4,1,'w');p.dot(14,19,'o');}
 }else if(type==='pointer'){
 g(3,6,['...........kkkk','.........kkgggykk','.......kkggpggyyykk','.....kkggpggyyowyyk','...kkggpggyyowyykk',
 '.kkggpggyyowyykk','kggpggyyowyykk','kgyyyyowyokk','.kwwwwwwkk','..kttttkk','..kTIttk','...kTTtk','....kTtk','.....kTk','......kk']);
 }else if(type==='slug'||type==='string'){
 for(let j=0;j<(type==='string'?3:1);j++)g(type==='string'?j*8:7,11,['.....kkk','..kkklllk','kklIIhlllk','klllssslkk','kddsssskk','kdsssdkk','ksssdkk','kdddkk','.kkk']);
 }else if(type==='wisp'){
 g(6+(i===1?1:0),6+([0,1,1,0][i]),['.......TT','......tITt','....ttIIItt','..ttIIIITTTt','.tIITkkTkkTt','tIITTIITTTtt','.ttIIITTttm','...ttTTtmm','....tTtm','...tTtm','..ttm','..m']);
 }else if(type==='gate'){
 g(3,3,['.......yyyyyy','.....yoggpggoyy','...yogwwwwwggoyy','..yoowkkkwkkwwoyy','.yoowkkwkwwkwwoyyk','yoowkkwwkkkkkwwoyyk',
 'yowk...........woyk','yowk...........woyk','yoak...........waok','yowk...........woyk','yowk...........woyk','gpwk...........wpgk','yowk...........woyk','yowk...........woyk','yook...........ooyk','yyyy...........yyyk']);
 }else if(type==='flag'){g(8,5,['.kkwwwwwwwwkk','.ypppppppppok','.yoRRRrrraaak','.yorrrrkraaak','.yorriikkraakk','.yorrrrkrrakk','.yorrrrrrrakk','.yorrr..rrakk','.yorr....raak','.yok......kk','.yok','.yok','.yok','.yok']);}
 return p;
}

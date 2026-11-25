import {Plate} from './pixels.mjs';

export function fitting(name){
 const p=new Plate(32,32);
 const draw=(rows,x=1,y=1)=>p.stamp(x,y,rows);
 if(name==='proofPress'){
 draw(['.............yg','.........yyyyg','.....yyoggg..s','...googg....hsh','...........shh','..ttTTTTTTTTTTTTTTt','..ktttttttttttttttk',
 '...mtk.....hsh..mtk','...mtk.....shh..mtk','...mtk....hhsh..mtk','...mtk...hsshsh.mtk','...mtk..hlllllh.mtk','...mtk..hsssdsh.mtk',
 '...mtk..........mtk','...mtk.oooogooo.mtk','...mttgpiiipppggmtk','..yyyooppippgooyyyw','..wwww..pppg..wwwww','..wywk..ggg...wkyww','..wwwk........wkwww',
 '.kkkkk.......kkkkkk'],5,4);
 }else if(name==='inkVat'){
 p.oval(16,27,13,3,'k');p.oval(16,22,11,5,'w');p.rect(5,15,22,8,'t');p.rect(7,15,4,10,'T');p.rect(23,15,4,9,'m');
 p.oval(16,15,12,5,'o');p.oval(16,14,10,3,'k');p.oval(16,14,6,2,'v');
 p.line(19,14,25,4,'p');p.line(25,4,26,5,'y');p.rect(13,19,6,4,'g');p.rect(14,20,4,1,'b');
 }else if(name==='dryingRack'){
 draw(['.og...................og','.wgwwwwwwwwwwwwwwwwwwwog','.wy..iy..yp..pp..yy...wy','.wy.pppi.ppp.ippp.ppp.wy','.wy.ppgi.pyp.ipyp.pyp.wy',
 '.wy.pppi.ppp.ippp.ppp.wy','.wy.pgg..ppp.ipgg.pgg.wy','.wy.pg...yp...pg..gg..wy','.wy...................wy','.wywwwyyyyyyyyyyyywwwwwy',
 '.ww..y....p.....y.....ww','.ww.pppp.pppp.pppp....ww','.ww.ppgp.pggp.ppgp....ww','.ww.pppp.pppp.pppp....ww','.ww.pgg..pgg..pgg.....ww','.ww...................ww','yyyy.................yyyy'],3,8);
 }else if(name==='forme'){
 for(let n=0;n<3;n++){const y=19-n*5;
 p.poly([[2,y+5],[14,y],[29,y+3],[17,y+9]],'o');p.poly([[2,y+5],[17,y+9],[17,y+12],[2,y+8]],'w');
 p.poly([[17,y+9],[29,y+3],[29,y+6],[17,y+12]],'b');p.line(7,y+5,15,y+2,'p');p.line(11,y+6,18,y+3,'s');}
 }else if(name==='typeWheel'){
 p.rect(10,23,13,4,'w');p.oval(16,13,11,11,'k');p.oval(16,13,10,10,'g');p.oval(16,13,7,7,'d');
 for(let j=0;j<8;j++){const a=j*Math.PI/4;p.line(16,13,16+Math.round(Math.cos(a)*9),13+Math.round(Math.sin(a)*9),'y');}
 p.oval(16,13,3,3,'p');p.line(16,13,20,21,'w');p.oval(21,21,2,2,'r');p.rect(8,27,18,2,'b');
 }
 return p;
}

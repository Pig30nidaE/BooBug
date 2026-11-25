import {Plate} from './pixels.mjs';
import {keeper,prop} from './cast.mjs';
// A cutaway type foundry. All coordinates are native pixels, top-left light.
export const width=384,height=112;
function wheel(p,x,y,r){
 p.oval(x+1,y+2,r+1,r,'k');p.oval(x,y,r,r,'y');p.oval(x,y,r-2,r-2,'k');
 for(let i=0;i<8;i++){const a=i*Math.PI/4;p.line(x,y,x+Math.round(Math.cos(a)*(r-2)),y+Math.round(Math.sin(a)*(r-2)),'o');}
 p.oval(x,y,3,3,'w');p.oval(x-1,y-1,2,2,'g');
}
function windowArch(p,x,y,r,h){
 p.oval(x,y,r+4,r+4,'k');p.rect(x-r-4,y,2*r+9,h+2,'k');
 p.oval(x,y,r+2,r+2,'h');p.rect(x-r-2,y,r*2+5,h,'h');
 p.oval(x,y,r,r,'t');p.rect(x-r,y,r*2+1,h-1,'t');
 p.line(x-r,y+h-6,x+r,y+h-6,'T');
 for(let j=-r+2;j<r-1;j+=5){const top=y-Math.floor(Math.sqrt(r*r-j*j));
   p.line(x+j,top+2,x+j,y+h-2,'m');p.dot(x+j+1,top+3,'I');}
 p.rect(x-r,y+1,r*2,2,'n');p.rect(x-1,y-r,3,h+r,'d');p.rect(x-r-4,y+h,2*r+9,3,'w');p.line(x-r-3,y+h,x+r+3,y+h,'o');
}
function doorway(p,x,y){
 p.poly([[x-15,y],[x-15,y-29],[x-11,y-40],[x,y-47],[x+10,y-43],[x+16,y-33],[x+16,y]],'k');
 for(let j=0;j<3;j++){const dx=j*2;p.line(x-14+dx,y-2,x-14+dx,y-29,'y');
 p.line(x-14+dx,y-30,x-9+dx,y-40+j,'o');p.line(x-9+dx,y-40+j,x,y-45+j,'g');
 p.line(x,y-45+j,x+10-dx,y-40+j,'y');p.line(x+10-dx,y-40+j,x+15-dx,y-29,'w');p.line(x+15-dx,y-29,x+15-dx,y-2,'w');}
 p.rect(x-6,y-28,12,27,'n');p.rect(x-6,y-25,2,22,'d');p.rect(x-14,y-2,29,3,'s');
 p.rect(x-17,y+1,34,2,'w');p.rect(x-20,y+3,40,2,'h');
}
function press(p,x,y){
 p.oval(x+3,y+1,29,4,'n');p.rect(x-19,y-4,40,5,'k');p.rect(x-20,y-6,40,3,'o');
 for(const dx of [-17,13]){p.rect(x+dx,y-44,5,38,'k');p.rect(x+dx+1,y-42,2,34,'t');p.rect(x+dx-2,y-9,8,3,'h');}
 p.rect(x-20,y-46,41,7,'k');p.rect(x-20,y-46,41,2,'T');p.rect(x-18,y-44,37,3,'t');
 p.rect(x-3,y-53,6,29,'s');for(let j=0;j<8;j++)p.line(x-3,y-51+j*3,x+3,y-53+j*3,'l');
 p.rect(x-5,y-30,10,5,'w');p.poly([[x-6,y-27],[x+6,y-27],[x+12,y-22],[x-12,y-22]],'h');
 p.rect(x-12,y-22,25,3,'d');p.rect(x-14,y-13,29,4,'g');p.rect(x-12,y-15,25,2,'p');
 p.rect(x-22,y-9,45,3,'w');p.line(x-24,y-53,x+14,y-58,'y');p.oval(x-24,y-53,3,3,'r');p.oval(x+14,y-58,2,2,'g');
 // A sheet bends over the inking bed. Its underside breaks the square outline.
 p.poly([[x-13,y-14],[x+8,y-14],[x+14,y-11],[x-9,y-11]],'i');
 p.poly([[x-9,y-11],[x+14,y-11],[x+12,y-6],[x+7,y-4],[x-10,y-5]],'p');
 p.line(x-6,y-8,x+4,y-8,'o');p.line(x-4,y-7,x+6,y-7,'o');
 p.rect(x-19,y-38,3,5,'g');p.rect(x+13,y-39,3,2,'l');
 wheel(p,x+20,y-16,9);
}
export function foundry(){
 const p=new Plate(width,height);
 p.rect(0,0,width,height,'k');p.rect(0,4,width,55,'n');
 // A long wall in blue-black brick, some washed by the arched lights.
 for(let r=0;r<6;r++)for(let x=-15+(r%2)*15;x<width;x+=30){p.rect(x,7+r*8,29,7,(Math.abs(x+19*r)%7===0?'s':'d'));p.rect(x+1,7+r*8,27,1,'s');}
 for(const x of [78,101,124,254,277])windowArch(p,x,28,8,13);
 // The moulded central arch contains an old copper sunburst, behind the screw.
 p.oval(192,32,29,26,'k');p.oval(192,32,27,24,'y');p.oval(192,32,25,22,'b');
 p.oval(192,32,22,20,'m');
 for(let j=0;j<11;j++){const a=(j-5)*.29;
 p.line(192,46,192+Math.round(Math.sin(a)*21),32-Math.round(Math.cos(a)*19),'t');}
 p.oval(192,45,12,10,'d');p.rect(164,45,57,8,'w');p.rect(164,46,57,2,'o');
 doorway(p,31,61);doorway(p,351,61);
 // Balcony joists, suspended paper and drying clips.
 p.rect(0,2,width,6,'b');p.rect(0,2,width,1,'o');p.rect(0,7,width,2,'y');
 for(const x of [4,51,144,227,300,373]){
 p.rect(x,6,5,48,'w');p.line(x,7,x,53,'o');p.poly([[x+2,9],[x+17,9],[x+3,20]],'w');p.line(x+3,19,x+15,9,'y');
 p.rect(x-1,48,8,6,'d');p.rect(x,47,6,1,'h');}
 p.rect(0,52,width,4,'w');p.rect(0,53,width,1,'y');
 p.poly([[0,56],[384,56],[384,107],[350,112],[18,112],[0,104]],'w');
 for(let j=0;j<7;j++){const y=[56,61,67,74,82,91,101][j], end=[60,66,73,81,90,100,111][j];
 p.rect(0,y,width,end-y,'w');p.line(0,y,width-1,y,'y');
 for(let x=(j*41)%62-50;x<width;x+=64){p.line(x+3,y+1,x-2,end-1,'b');
 p.line(x+13,y+2,x+21+j,y+2,'y');p.dot(x+4,y+2,'b');}
 }
 // Slanted window light is broken at the seams between the planks.
 for(const x of [76,99,122,251,274])for(let j=0;j<5;j++){
 const y=57+j*4; p.line(x-j*3,y,x+8-j*3,y,'y');p.line(x-j*3-1,y+1,x+7-j*3,y+1,'y');}
 // A recessed track frames the walkable galley.
 p.poly([[57,74],[307,74],[323,91],[46,91]],'b');p.poly([[58,75],[306,75],[319,88],[49,88]],'m');
 p.line(56,77,305,77,'t');p.line(52,85,313,85,'t');
 for(let x=65;x<307;x+=12)p.line(x,80,x+2,80,'t');
 // Type cases on the far wall: short drawers with brass pulls.
 for(const [x,y,w,h] of [[60,45,47,23],[246,45,38,19],[287,32,33,29]]){
 p.poly([[x+2,y+h],[x+w,y+h],[x+w+6,y+h+3],[x+7,y+h+4]],'b');
 p.poly([[x,y-2],[x+4,y-5],[x+w+4,y-5],[x+w,y-1]],'y');
 p.poly([[x+w,y-2],[x+w+4,y-5],[x+w+4,y+h-3],[x+w,y+h]],'b');
 p.rect(x+2,y+2,w,h+2,'k');p.rect(x,y,w,h,'w');p.rect(x-1,y-2,w+2,3,'o');
 for(let row=0;row<Math.floor((h-2)/6);row++)for(let col=0;col<3;col++){
 const dx=x+2+col*Math.floor((w-2)/3),dy=y+2+row*6;p.rect(dx,dy,Math.floor((w-4)/3)-1,4,'y');p.rect(dx+3,dy+1,3,1,'g');}
 }
 // A cut-paper moth seal hangs above the machine.
 p.poly([[190,7],[181,4],[184,11],[191,15],[194,15],[201,10],[204,4],[196,7],[193,11]],'g');
 p.line(186,8,190,11,'w');p.line(196,11,200,7,'w');
 for(const [x,y] of [[6,53],[322,55]]){p.rect(x,y,12,5,'b');p.rect(x+1,y-2,12,2,'l');p.rect(x+2,y-4,10,2,'P');}
 press(p,194,72);
 p.line(115,8,145,12,'l');p.line(145,12,169,8,'l');
 for(const [x,y] of [[128,10],[139,12],[151,11]]){p.poly([[x,y],[x+7,y+1],[x+5,y+12],[x-2,y+10]],'l');p.line(x,y+2,x+5,y+3,'P');p.rect(x+1,y-1,1,3,'y');}
 // Upper wall foundry sign: winged seal and a printer's registration star.
 for(const x of [330,365]){p.line(x,8,x,27,'y');p.rect(x-3,27,7,6,'r');p.poly([[x-3,32],[x+4,32],[x,37]],'r');p.dot(x,30,'p');}
 // Splayed returns on the two side walls keep the floor inside a room.
 for(const mirror of [false,true]){
 const at=x=>mirror?383-x:x;
 p.poly([[at(0),6],[at(12),14],[at(12),57],[at(0),71]],'n');
 p.poly([[at(0),6],[at(13),14],[at(13),16],[at(0),10]],'o');
 for(let r=0;r<4;r++)p.line(at(0),22+r*11,at(11),24+r*9,'d');
 p.line(at(11),16,at(11),57,'w');p.line(at(0),71,at(12),57,'y');
 }
 // Foreground sorter with laid type and an ink brayer, seen from above.
 p.poly([[3,92],[12,85],[44,85],[37,92]],'o');p.poly([[3,92],[37,92],[37,102],[3,102]],'w');
 p.poly([[37,92],[44,85],[44,96],[37,103]],'b');p.line(4,93,36,93,'y');
 for(let i=0;i<4;i++){p.line(12+6*i,87,8+6*i,90,'b');p.dot(11+6*i,88,'l');}
 p.line(342,96,351,92,'y');p.line(341,95,351,91,'o');p.oval(355,89,7,3,'k');p.line(351,87,359,88,'s');
 // Raised sill and cut-away end grain.
 p.rect(0,104,384,2,'o');p.rect(0,106,384,6,'b');p.line(0,108,383,108,'w');
 for(let x=12;x<384;x+=42){p.rect(x,106,5,6,'k');p.dot(x+1,107,'h');}
 return p;
}
export function bathysphere(){
 const p=new Plate(width,height);p.rect(0,0,width,height,'k');
 p.oval(192,58,175,58,'s');p.oval(192,56,168,54,'n');p.oval(192,55,160,49,'m');
 for(const x of [96,192,288]){p.oval(x,34,27,23,'n');p.oval(x,33,24,20,'h');p.oval(x,33,20,17,'t');
 p.oval(x-5,30,12,7,'T');for(let j=0;j<5;j++)p.line(x-16+j*8,43,x-10+j*7,23,'m');
 p.line(x-19,35,x+19,35,'s');p.line(x,17,x,50,'s');}
 p.poly([[53,63],[328,63],[358,80],[314,102],[73,102],[29,83]],'d');
 for(let x=54;x<342;x+=23)p.line(x,66,x-12,95,'s');
 for(const x of [58,133,242,314]){p.rect(x,59,5,24,'y');p.oval(x+2,59,4,2,'g');}
 for(const x of [124,256]){p.rect(x,55,26,5,'s');p.oval(x+13,54,13,4,'h');p.rect(x+4,46,18,8,'T');p.oval(x+13,46,9,4,'I');}
 // Diver wears a bell helmet and a separate breathing tube.
 p.oval(188,80,13,3,'n');p.rect(182,63,12,14,'y');p.rect(180,75,7,4,'k');p.rect(191,75,7,4,'k');
 p.oval(188,57,11,10,'o');p.oval(188,56,8,8,'p');p.oval(191,56,5,5,'d');p.rect(190,53,3,2,'I');
 p.line(178,61,162,72,'g');p.line(162,72,143,60,'g');p.line(196,65,204,62,'o');
 return p;
}
export function study(primary){
 const p=primary?foundry():bathysphere();
 if(primary){p.paste(134,50,keeper('touch',2));p.paste(87,54,prop('pointer'));p.paste(266,56,prop('spool'));p.paste(57,55,prop('slug'));}
 else{p.oval(69,72,9,6,'o');p.oval(69,70,7,5,'p');p.line(68,71,72,68,'k');p.rect(64,76,10,2,'y');
 p.line(119,70,149,78,'t');p.line(149,78,250,78,'t');p.line(250,78,264,70,'t');p.oval(117,76,11,4,'n');p.poly([[108,72],[115,63],[129,63],[120,71],[117,68]],'g');p.oval(266,71,11,8,'t');p.oval(265,69,8,6,'I');p.rect(261,74,11,3,'h');}
 const ops=p.frame(primary?'Vesper':'Sounding').ops;
 for(const [x,label] of [[53,'i = 11'],[110,'str > H3'],[246,'H3 / 12 B']]){
 ops.push({op:'rect',x:x-3,y:90,w:label.length*6+6,h:11,color:'k'},{op:'text',x,y:92,text:label,color:primary?'p':'I'});}
 return ops;
}

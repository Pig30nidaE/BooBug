// Whole-pixel shapes are rasterised to editable Pixelbolt grids.
export const palette = {
 k:'#141922', n:'#1d2732', d:'#2c3a46', s:'#41515a', h:'#62716d', l:'#899186',
 b:'#332b32', w:'#52403d', y:'#765647', o:'#a37655', g:'#cb9964', p:'#e9c389',
 i:'#fff0c0', a:'#613b43', r:'#9c4d48', R:'#e37559', m:'#28474b', t:'#427074',
 T:'#6da39c', I:'#bde1c3', v:'#404459', V:'#696882', P:'#aaa0a7'
};
export class Plate {
 constructor(w,h){this.w=w;this.h=h;this.rows=Array.from({length:h},()=>Array(w).fill('.'));}
 dot(x,y,c){x=Math.round(x);y=Math.round(y);if(x>=0&&x<this.w&&y>=0&&y<this.h)this.rows[y][x]=c;}
 rect(x,y,w,h,c){for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)this.dot(i,j,c);}
 line(x,y,X,Y,c){const n=Math.max(Math.abs(X-x),Math.abs(Y-y),1);for(let i=0;i<=n;i++)this.dot(x+(X-x)*i/n,y+(Y-y)*i/n,c);}
 poly(points,c){const ys=points.map(p=>p[1]);for(let y=Math.min(...ys);y<=Math.max(...ys);y++){
   let xs=[];for(let i=0;i<points.length;i++){const [x1,y1]=points[i],[x2,y2]=points[(i+1)%points.length];if((y1<=y&&y2>y)||(y2<=y&&y1>y))xs.push(x1+(y-y1)*(x2-x1)/(y2-y1));}
   xs.sort((a,b)=>a-b);for(let i=0;i+1<xs.length;i+=2)this.line(Math.ceil(xs[i]),y,Math.floor(xs[i+1]),y,c);
 }}
 oval(x,y,rx,ry,c){for(let j=-ry;j<=ry;j++){let dx=Math.floor(rx*Math.sqrt(Math.max(0,1-j*j/(ry*ry))));this.rect(x-dx,y+j,2*dx+1,1,c);}}
 stamp(x,y,rows,flip=false){for(let j=0;j<rows.length;j++)for(let i=0;i<rows[j].length;i++){const c=rows[j][i];if(c!=='.'&&c!==' ')this.dot(x+(flip?rows[j].length-1-i:i),y+j,c);}}
 paste(x,y,plate){this.stamp(x,y,plate.strings());}
 strings(){return this.rows.map(r=>r.join(''));}
 frame(name,duration=120,extra={}){return {name,duration,...extra,ops:[{op:'grid',x:0,y:0,rows:this.strings()}]};}
}
export function recipe(name,w,h,frames,animations={}){return {version:1,name,width:w,height:h,palette,sheet:{columns:Math.min(frames.length,8),padding:0},frames,animations};}

// Cells hold a group number and a separate palette index. Only complete snapshots leave the viewer.
const bucketColors=[
 ['莓红','#ed3159'],['湖蓝','#087bea'],['金黄','#ffbf0b'],['青绿','#00af80'],
 ['紫罗兰','#924fe0'],['橙色','#fb7027'],['青蓝','#00bcd4'],['草绿','#85be29'],
 ['桃粉','#fd7eb3'],['深蓝','#3445ba'],['琥珀','#ce8410'],['松绿','#137462'],
 ['洋红','#cf32c7'],['珊瑚','#fa7864'],['天蓝','#74c4ff'],['薄荷','#54dfad'],
 ['枣红','#a1213d'],['蓝紫','#6861f2'],['柠黄','#f0e936'],['橄榄','#687a22'],
 ['浅紫','#c3a0f9'],['棕色','#925239'],['银灰','#9aa7be'],['墨色','#323443']
];
// Each of the 32 × 32 cells can be a distinct region. Keep the manual palette
// small, extending it deterministically only for highly partitioned puzzles.
const stride=1024;
const shades=bucketColors.map(([,hex])=>hex);
function shade(id){
 if(shades[id])return shades[id];
 const code=(id*637)%1000;
 const rgb=[1,10,100].map(k=>18+24*(Math.floor(code/k)%10));
 return shades[id]='#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join('')
}
function validFill(v){
 if(!v||v.k!=='solution')return false;
 const {x,y,w,h,n,m,cells}=v;
 return (v.opacity===undefined||Number.isInteger(v.opacity)&&v.opacity>=0&&v.opacity<=100)&&
 [x,y,w,h].every(a=>Number.isFinite(a)&&a>=0&&a<=1)&&w>0&&h>0&&x+w<=1.001&&y+h<=1.001&&
 [n,m].every(a=>Number.isInteger(a)&&a>0&&a<=32)&&Array.isArray(cells)&&cells.length===n*m&&
 cells.every(a=>a===0||Number.isInteger(a)&&a>=stride&&a<stride*(stride+1))&&validEdges(v)&&validEdges(v,v.fixed)
}
function fillLayer(canvas){
 const ctx=canvas.getContext('2d'),W=canvas.width,H=canvas.height;
 const submitted=canvas.id!=='buckets'?borderLayer(canvas):null;
 return function render(g,cells,guide=false,hover=-1,editing=false){
  submitted?.show(g,unpackEdges(g?.edges),null,unpackEdges(g?.fixed),cells);
  ctx.clearRect(0,0,W,H);
  if(!g)return;
  const {n,m,x,y,w,h,mask}=g,dx=W*w/n,dy=H*h/m;
  const width=Math.max(2,dx*.046);
  // Quantize shared edges once so adjacent cells neither overlap nor leave seams.
  const xs=Array.from({length:n+1},(_,c)=>Math.round(W*x+c*dx));
  const ys=Array.from({length:m+1},(_,r)=>Math.round(H*y+r*dy));
  function line(ax,ay,bx,by,stroke,t){
   ctx.lineWidth=t;ctx.strokeStyle=stroke;ctx.beginPath();ctx.moveTo(ax,ay);ctx.lineTo(bx,by);ctx.stroke()
  }
  ctx.lineCap='round';
  for(let i=0;i<n*m;i++){
   const col=i%n,row=Math.floor(i/n),a=xs[col],b=ys[row];
   const cw=xs[col+1]-a,ch=ys[row+1]-b;
   if(mask&&!mask[i]){
    if(editing){
     ctx.fillStyle='#db184f59';ctx.fillRect(a,b,cw,ch);
     line(a+.35*dx,b+.35*dy,a+.65*dx,b+.65*dy,'#ac0b37',width);
     line(a+.65*dx,b+.35*dy,a+.35*dx,b+.65*dy,'#ac0b37',width)
    }
    continue
   }
   const id=cells[i];
   if(id){
    ctx.globalAlpha=(g.opacity??30)/100;ctx.fillStyle=shade(id%stride);
    ctx.fillRect(a,b,cw,ch);ctx.globalAlpha=1
   }else if(editing&&guide&&hover===i){
    ctx.fillStyle='#154b501c';ctx.fillRect(a,b,cw,ch)
   }
  }
 }
}
// Prefer the regular palette. A large region can touch all 24 colors.
function freeColor(start,excluded){
 const count=bucketColors.length;
 for(let i=0;i<count;i++){
  const id=(start+i)%count;
  if(!excluded.has(id))return id
 }
 let id=count;
 while(excluded.has(id))id++;
 return id
}
function groupCells(cells,n,removed=0,walls=null){
 // Deleting a bridge or crossing a hole can split a group. Renumber without matching by hue.
 const out=Array(cells.length).fill(0),fragments=new Map();let next=0;
 const affected=removed instanceof Set?removed:new Set([removed]);
 for(let i=0;i<cells.length;i++){
  if(!cells[i]||out[i])continue;
  const tag=++next*stride+cells[i]%stride,stack=[i];out[i]=tag;
  const piece=affected.has(cells[i])?[]:null;
  if(piece){
   if(!fragments.has(cells[i]))fragments.set(cells[i],[]);
   fragments.get(cells[i]).push(piece)
  }
  while(stack.length){
   const j=stack.pop();
   if(piece)piece.push(j);
   for(const a of [j-n,j+n,j%n?j-1:-1,(j+1)%n?j+1:-1]){
    if(cells[a]===cells[i]&&!out[a]&&!walls?.has(cellEdge(n,j,a))){out[a]=tag;stack.push(a)}
   }
  }
 }
 for(const [removedTag,pieces] of fragments){
  if(pieces.length<=1)continue;
  // Row-major order breaks ties, including when the bridge creates 3 or 4 parts.
  pieces.sort((a,b)=>b.length-a.length||a[0]-b[0]);
  const rgb=id=>shade(id).slice(1).match(/../g).map(x=>parseInt(x,16));
  const palette=bucketColors.map((_,i)=>rgb(i));
  const used=new Set([removedTag%stride]);
  for(const piece of pieces.slice(1)){
   const adjacent=new Set();
   for(const j of piece)for(const k of [j-n,j+n,j%n?j-1:-1,(j+1)%n?j+1:-1]){
    if(out[k]&&out[k]!==out[j])adjacent.add(out[k]%stride)
   }
   // Favor contrasting colors and avoid visually merging with a neighboring block.
   let best=-Infinity,pick;
   for(let c=0;c<palette.length;c++){
    if(used.has(c)||adjacent.has(c))continue;
    const distance=Math.min(...[...used].map(u=>(palette[u]||rgb(u)).reduce((sum,v,k)=>sum+(v-palette[c][k])**2,0)));
    if(distance>best){best=distance;pick=c}
   }
   pick??=freeColor(0,new Set([...used,...adjacent]));
   used.add(pick);
   for(const j of piece)out[j]=out[j]-out[j]%stride+pick
  }
 }
 return out
}
function fillPath(p,q,visit){
 // Walk each grid crossing, even if consecutive pointer samples skip several cells.
 let i=Math.floor(p.x),j=Math.floor(p.y),u=Math.floor(q.x),v=Math.floor(q.y);
 const dx=q.x-p.x,dy=q.y-p.y,sx=Math.sign(dx),sy=Math.sign(dy);
 let tx=dx?(i+(sx>0?1:0)-p.x)/dx:Infinity,ty=dy?(j+(sy>0?1:0)-p.y)/dy:Infinity;
 for(let k=0;k<150&&(i!==u||j!==v);k++){
  const stepX=i!==u&&(j===v||tx<=ty+1e-9),stepY=j!==v&&(i===u||ty<=tx+1e-9);
  if(stepX){i+=sx;tx+=1/Math.abs(dx)}
  if(stepY){j+=sy;ty+=1/Math.abs(dy)}
  visit(i,j)
 }
}

// Flood only empty cells. Filled regions keep their existing identities.
function fillEmpty(g,cells,walls,color){
 const n=g.n,out=cells.slice(),count=bucketColors.length;
 let next=0,changed=false;
 const used=new Set();
 for(let i=0;i<out.length;i++)if(out[i]){
  next=Math.max(next,Math.floor(out[i]/stride));used.add(out[i]%stride)
 }
 for(let i=0;i<out.length;i++){
  if(out[i]||!g.mask[i])continue;
  const zone=[i];
  out[i]=-1;
  for(let a=0;a<zone.length;a++){
   const j=zone[a];
   for(const k of [j-n,j+n,j%n?j-1:-1,(j+1)%n?j+1:-1]){
    if(!g.mask[k]||out[k]===-1)continue;
    if(!out[k]&&!walls.has(cellEdge(n,j,k))){out[k]=-1;zone.push(k)}
   }
  }
  const pick=freeColor(color,used);
  const tag=++next*stride+pick;
  for(const j of zone)out[j]=tag;
  used.add(pick);color=(pick+1)%count;changed=true
 }
 return changed?{cells:out,color}:null
}

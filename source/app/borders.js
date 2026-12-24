// Each vertex owns its right edge (even) and its down edge (odd).
function gridEdge(n,a,b){
 const x=a%(n+1),y=Math.floor(a/(n+1)),u=b%(n+1),v=Math.floor(b/(n+1));
 if(Math.abs(x-u)+Math.abs(y-v)!==1)return -1;
 return 2*Math.min(a,b)+(x===u?1:0)
}
function cellEdge(n,a,b){
 const i=Math.max(a,b),v=i+Math.floor(i/n);
 return 2*v+(Math.floor(a/n)===Math.floor(b/n)?1:0)
}
function playableEdges(g){
 const out=new Set(),stride=g.n+1;
 for(let i=0;i<g.mask.length;i++){
  if(!g.mask[i])continue;
  const v=i+Math.floor(i/g.n);
  out.add(2*v);out.add(2*v+1);out.add(2*(v+stride));out.add(2*(v+1)+1)
 }
 return out
}
// Normalized geometry keeps snapping aligned across window sizes and capture profiles.
function snapVertex(g,legal,p,r){
 const x=Math.round(p.x),y=Math.round(p.y),s=g.n+1;
 if(x<0||x>g.n||y<0||y>g.m||Math.hypot(x-p.x,y-p.y)>r)return -1;
 const v=y*s+x;
 return legal.has(2*v)||legal.has(2*v+1)||(x>0&&legal.has(2*v-2))||(y>0&&legal.has(2*(v-s)+1))?v:-1
}
// A fixed edge separates playable cells or follows a boundary of the mask.
function edgeSides(g,id){
 const v=id>>1,x=v%(g.n+1),y=Math.floor(v/(g.n+1)),i=y*g.n+x;
 return [x<g.n&&y<g.m?i:-1,id%2?(x?i-1:-1):(y?i-g.n:-1)]
}
function fixedEdges(g,legal){
 const fixed=new Set(g.rails);
 for(const id of legal){
  const [a,b]=edgeSides(g,id);
  if(!g.mask[a]||!g.mask[b])fixed.add(id)
 }
 return fixed
}
function violations(g,cells,fixed){
 const red=[];
 for(const id of fixed){
  const [a,b]=edgeSides(g,id);
  if(cells[a]&&cells[a]===cells[b])red.push(id)
 }
 return red
}
function traceVertices(g,legal,stroke,p,edges,onAdd,fixed){
 const start=stroke.last,dx=p.x-start.x,dy=p.y-start.y;
 const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/.08));
 let touched=false;
 for(let i=1;i<=steps;i++){
  const v=snapVertex(g,legal,{x:start.x+dx*i/steps,y:start.y+dy*i/steps},stroke.radius);
  if(v<0||v===stroke.anchor)continue;
  const edge=gridEdge(g.n,stroke.anchor,v);
  if(!legal.has(edge))continue;
  // Removing a divider changes the path, never the identities of the colored pieces.
  if(!fixed.has(edge)&&!edges.delete(edge)){edges.add(edge);onAdd(edge)}
  stroke.anchor=v;touched=true
 }
 stroke.last=p;return touched
}
function packEdges(g,edges){
 if(!edges.size)return '';
 const bits=Array(2*(g.n+1)*(g.m+1)).fill('0');
 for(const id of edges)bits[id]='1';
 return bits.join('')
}
function validEdges(g,bits=g.edges){
 if(bits===undefined||bits==='')return true;
 if(typeof bits!=='string'||bits.length!==2*(g.n+1)*(g.m+1)||/[^01]/.test(bits))return false;
 for(let i=0;i<bits.length;i++)if(bits[i]==='1'){
  const v=i>>1;
  if(i%2?Math.floor(v/(g.n+1))===g.m:v%(g.n+1)===g.n)return false
 }
 return true
}
function unpackEdges(bits){
 const edges=new Set();
 for(let i=0;i<(bits?.length||0);i++)if(bits[i]==='1')edges.add(i);
 return edges
}
// A separate surface uses the displayed pixel dimensions, independent of the 16:9 ink buffer.
function borderLayer(base){
 let surface,state,marker;
 function render(){
  if(!state||!state.grid||(!state.guide&&!state.edges.size&&!state.fixed.size)||base.hidden){
   if(surface&&surface.width){surface.style.display='none';surface.width=surface.height=0}
   return
  }
  const {grid:g,edges,guide,fixed,cells}=state;
  const box=base.getBoundingClientRect();
  if(!box.width||!box.height)return;
  if(!surface){
   surface=document.createElement('canvas');surface.id=base.id+'-edges';
   surface.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0';
   surface.setAttribute('aria-hidden','true');base.after(surface)
  }
  surface.style.display='block';
  const scale=Math.min(window.devicePixelRatio||1,4096/Math.max(box.width,box.height));
  const w=Math.round(box.width*scale),h=Math.round(box.height*scale);
  if(surface.width!==w)surface.width=w;
  if(surface.height!==h)surface.height=h;
  const ctx=surface.getContext('2d');
  ctx.clearRect(0,0,w,h);
  const unit=Math.min(w*g.w/g.n,h*g.h/g.m);
  const width=Math.max(1,Math.round(Math.min(2.5*scale,Math.max(1.7*scale,unit*.03))));
  const align=x=>Math.round(x-(width%2)/2)+(width%2)/2;
  const xs=Array.from({length:g.n+1},(_,i)=>align(w*(g.x+g.w*i/g.n)));
  const ys=Array.from({length:g.m+1},(_,j)=>align(h*(g.y+g.h*j/g.m)));
  function path(lines){
   ctx.beginPath();
   for(const id of lines){
    const v=id>>1,x=v%(g.n+1),y=Math.floor(v/(g.n+1));
    ctx.moveTo(xs[x],ys[y]);ctx.lineTo(xs[x+(id%2?0:1)],ys[y+id%2])
   }
  }
  ctx.lineCap='round';
  // Draw every shared edge only once, in one stroke so corners don't accumulate opacity.
  if(guide){path(guide);ctx.strokeStyle='rgba(255,255,255,.8)';ctx.lineWidth=width;ctx.stroke()}
  const rim=Math.max(1,Math.round(scale));
  function stroke(lines,factor,ink){
   path(lines);
   ctx.lineWidth=(width+4*rim)*factor;ctx.strokeStyle='rgba(255,255,255,.9)';ctx.stroke();
   ctx.lineWidth=(width+2*rim)*factor;ctx.strokeStyle=ink;ctx.stroke()
  }
  if(edges.size)stroke(edges,1,'#17222a');
  if(fixed.size){
   stroke(fixed,1.1,'#17222a');
   const invalid=violations(g,cells,fixed);
   if(invalid.length)stroke(invalid,1.1,'#ff102e')
  }
 }
 new ResizeObserver(render).observe(base);
 function dot(g,v,active){
  if(!g||v<0){if(marker)marker.style.display='none';return}
  if(!marker){
   marker=document.createElement('span');marker.id='borderPoint';marker.setAttribute('aria-hidden','true');
   marker.style.cssText='position:absolute;pointer-events:none;z-index:2;border-radius:50%;background:#000;box-shadow:0 0 0 .6px #ffffffbc;transform:translate(-50%,-50%)';
   base.parentElement.append(marker)
  }
  marker.style.display='block';marker.style.opacity=active?'1':'.52';
  marker.style.width=marker.style.height=active?'6.6px':'5.4px';
  marker.style.left=100*(g.x+g.w*(v%(g.n+1))/g.n)+'%';
  marker.style.top=100*(g.y+g.h*Math.floor(v/(g.n+1))/g.m)+'%'
 }
 return {dot,show(grid,edges,guide,fixed=new Set(),cells=[]){state={grid,edges,guide,fixed,cells};render()}}
}
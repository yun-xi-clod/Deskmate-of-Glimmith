function createBucket(canvas,getSource,transmit,notify,journal,onScan){
 const el=id=>document.getElementById(id),draw=fillLayer(canvas);
 const layer=borderLayer(canvas),borderButton=el('borderMode');
 let erasing=false,outlining=false,edges=new Set(),legal=new Set(),fixed=new Set();
 const walls=()=>new Set([...fixed,...edges]);
 function bindEdges(){legal=playableEdges(grid);fixed=fixedEdges(grid,legal)}
 function borderState(on){
  outlining=on;hot=-1;
  layer.dot(null);
  dock.classList.toggle('outlining',on);
  borderButton.setAttribute('aria-pressed',String(on));
  if(visible)icon(el('folded'),on?'border':erasing?'eraser':'bucket');
  canvas.style.cursor=erasing?'cell':''
 }
 function toggleBorder(){
  if(!visible||stroke)return;
  manual=edit=false;corner=null;
  setEraser(false);borderState(!outlining);menu();labels();schedule();
  notify(outlining?'划边':'填色')
 }
 borderButton.onclick=toggleBorder;
 el('fillAll').onclick=fillAll;
 function fillAll(){
  if(!visible||stroke||manual||edit)return;
  if(!grid)return notify('请先点「识别」');
  const result=fillEmpty(grid,cells,walls(),color);
  if(!result)return notify('没有可填的空格');
  remember(cells.slice());cells=result.cells;color=result.color;explicit=false;
  changed();notify('已填满')
 }
 function setEraser(on){
  if(erasing===on)return;
  erasing=on;
  dock.classList.toggle('erasing',on);
  canvas.style.cursor=on?'cell':'';
  el('eraseCell').setAttribute('aria-pressed',String(on));
  if(visible)icon(el('folded'),on?'eraser':'bucket')
 }
 let grid=null,cells=[],color=0,stroke=null,hot=-1,visible=false,explicit=false,sent=false;
 let edit=false,corner=null,manual=false,frame=0,scanned=false,detectedMask=null;
 const swatch=el('bucketPalette'),chip=el('bucketStatus');
 const opacity=el('opacity');
 opacity.oninput=()=>{
  el('opacityValue').value=opacity.value+'%';
  if(grid){grid.opacity=+opacity.value;schedule()}
 };
 // The drag frontier contains exactly the playable side-neighbors of this region.
 function checkColor(){
  if(!stroke?.auto||!stroke.check)return;
  stroke.check=false;
  const excluded=new Set([stroke.previous]);
  for(const i of stroke.allowed)if(cells[i])excluded.add(cells[i]%stride);
  const tag=stride*(stride+1)+freeColor(stroke.start,excluded);
  if(tag!==stroke.tag){
   for(let i=0;i<cells.length;i++)if(cells[i]===stroke.tag)cells[i]=tag;
   stroke.tag=tag
  }
 }
 const repaint=()=>{
  frame=0;checkColor();draw(grid,cells,visible,hot,edit);
  layer.show(grid,edges,visible&&outlining?legal:null,fixed,cells)
 };
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(repaint)};
 function labels(){
  chip.textContent=grid?grid.n+'×'+grid.m:'待识别';
  chip.setAttribute('aria-label',chip.textContent+'，点击调整棋盘');
  el('sendSolution').disabled=manual||edit||!grid;
  el('adjustMask').setAttribute('aria-pressed',edit);
  el('adjustMask').disabled=!grid;
  el('bucketCount').textContent=grid?grid.mask.filter(Boolean).length+' 格可填':'未识别';
  el('bucketName').textContent=bucketColors[color][0];
  for(const b of swatch.children)b.setAttribute('aria-checked',+b.dataset.index===color);
  if(visible){dock.style.setProperty('--ink',bucketColors[color][1]);place()}
 }
 function choose(i){explicit=true;color=i;labels()}
 for(const [i,[name,c]] of bucketColors.entries()){
  const b=document.createElement('button');b.dataset.index=i;b.title=name;
  b.setAttribute('aria-label',name);b.setAttribute('role','radio');
  const dot=document.createElement('span');dot.className='swatch';dot.style.setProperty('--ink',c);
  b.append(dot);b.onclick=()=>choose(i);swatch.append(b)
 }
 function abort(){
  if(stroke){
   cells=stroke.before;
   if(stroke.edges||stroke.prior)edges=stroke.edges||stroke.prior;
   stroke=null
  }
  layer.dot(null);
  hot=-1;schedule()
 }
 function hostReset(){
  sent=false
 }
 // Retract the published layer without sending the new draft or touching the pen.
 function withdraw(){
  if(sent&&transmit({k:'clearSolution'})!==false)hostReset()
 }
 function setGrid(g){
  withdraw();
  if(!g){
   manual=edit=false;corner=null;hot=-1;
   setEraser(false);borderState(false);
   el('manualHint').hidden=false;
   labels();schedule();menu('bucketOptions');
   notify('识别失败，请手动框选');
   return false
  }
  el('manualHint').hidden=true;
  g.opacity=+opacity.value;
  // Keep the automatic mask separate from any hole corrections in the editor.
  // Coordinates may drift with scaling and video compression.
  const mask=g.mask.join('');
  const same=grid&&grid.n===g.n&&grid.m===g.m&&grid.rails.join(',')===g.rails.join(',')&&(detectedMask===mask||grid.mask.join('')===mask);
  if(same){
   grid={...g,mask:grid.mask}
  }else{
   if(grid){journal.newBoard(sent);setEraser(false)}
   journal.forget('bucket');detectedMask=mask;grid=g;
   cells=Array(g.n*g.m).fill(0);sent=false;edges=new Set()
  }
  bindEdges();layer.dot(null);
  manual=edit=false;corner=null;hot=-1;
  el('gridCols').value=g.n;el('gridRows').value=g.m;
  labels();schedule();
  notify(same?'棋盘未变':'已识别')
  return true
 }
 let nextScan=-Infinity;
 function recognize(box){
  let g;
  try{g=readPuzzle(getSource(),box)}catch{g=null}
  return setGrid(g)
 }
 function scan(manualScan=true){
  const now=performance.now();
  if(stroke||now<nextScan)return;
  nextScan=now+100;scanned=true;
  if(recognize()){menu();if(manualScan)onScan?.()}
 }
 function setMode(on){
  visible=on;setEraser(false);borderState(false);el('puzzleRow').hidden=!on;edit=manual=false;corner=null;hot=-1;
  canvas.style.pointerEvents=on?'auto':'none';board.style.pointerEvents=on?'none':'';
  if(!on)place();
  if(on&&!grid&&!scanned)scan(false);
  labels();schedule()
 }
 function point(e){
  const r=canvas.getBoundingClientRect();
  return {x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}
 }
 function locate(p){
  const x=(p.x-grid.x)/grid.w*grid.n,y=(p.y-grid.y)/grid.h*grid.m;
  return {x:Math.max(-1,Math.min(grid.n+1,x)),y:Math.max(-1,Math.min(grid.m+1,y))}
 }
 function index(x,y){return x>=0&&x<grid.n&&y>=0&&y<grid.m?y*grid.n+x:-1}
 function remember(before,oldEdges=edges){
  const mask=grid.mask.slice(),old=color,chosen=explicit,savedEdges=new Set(oldEdges);
  journal.record('bucket',()=>{
   cells=before;grid.mask=mask;color=old;explicit=chosen;edges=savedEdges;
   bindEdges();layer.dot(null);changed()
  })
 }
 function cutRegion(edge){
  // Process each new edge in order, even if the pointer backtracks before release.
  const [i,j]=edgeSides(grid,edge);
  if(i<0||j<0||!cells[i]||cells[i]!==cells[j])return;
  cells=groupCells(cells,grid.n,cells[i],walls())
 }
 function adjacent(i){
  const x=i%grid.n,y=Math.floor(i/grid.n);
  return [index(x-1,y),index(x+1,y),index(x,y-1),index(x,y+1)].filter(j=>j>=0&&grid.mask[j])
 }
 function changed(){labels();schedule()}
 function include(i){
  const {tag,allowed}=stroke;
  cells[i]=tag;allowed.delete(i);stroke.check=true;
  for(const j of adjacent(i)){
   if(cells[j]!==tag)allowed.add(j)
  }
 }
 function visit(x,y){
  const i=index(x,y);
  if(stroke.removed){
   if(i<0||!grid.mask[i]||!cells[i])return;
   // Clear immediately. Resolve splits once at release, independent of drag direction.
   stroke.removed.add(cells[i]);cells[i]=0;
   return
  }
  if(!stroke.allowed.has(i))return;
  const old=cells[i];
  // Only a deliberate crossing erases a hand-drawn divider. Printed walls stay
  // intact, including when a path wraps around a tip and triggers a conflict.
  if(!old)include(i);
  else for(let j=0;j<cells.length;j++)if(cells[j]===old)include(j)
 }
 function traverse(x,y){
  const from=stroke.from,to=index(x,y);
  visit(x,y);
  if(stroke.tag&&from>=0&&to>=0&&cells[from]===stroke.tag&&cells[to]===stroke.tag&&adjacent(from).includes(to)){
   edges.delete(cellEdge(grid.n,from,to))
  }
  stroke.from=to
 }
 function snapRadius(px){
  const box=canvas.getBoundingClientRect();
  const unit=Math.min(box.width*grid.w/grid.n,box.height*grid.h/grid.m);
  return Math.min(.32,px/unit)
 }
 function vertex(p){return snapVertex(grid,legal,p,snapRadius(12))}
 function sample(e){
  if(!grid||manual)return;
  if(outlining){
   const p=locate(point(e));
   if(stroke){
    if(stroke.pointer!==e.pointerId)return;
    if(traceVertices(grid,legal,stroke,p,edges,cutRegion,fixed))schedule();
    layer.dot(grid,stroke.anchor,true)
   }else layer.dot(grid,vertex(p),false);
   return
  }
  if(!stroke&&!edit)return;
  const p=locate(point(e)),next=index(Math.floor(p.x),Math.floor(p.y));
  if(stroke&&stroke.pointer===e.pointerId&&Math.floor(stroke.last.x)===Math.floor(p.x)&&Math.floor(stroke.last.y)===Math.floor(p.y)){
   stroke.last=p;return
  }
  if(!stroke&&hot===next)return;
  hot=next;
  if(stroke&&stroke.pointer===e.pointerId){fillPath(stroke.last,p,traverse);stroke.last=p}
  schedule()
 }
 canvas.oncontextmenu=e=>e.preventDefault();
 canvas.onpointerdown=e=>{
  if(!visible||stroke||!e.isPrimary||![0,2].includes(e.button))return;
  e.preventDefault();
  if(e.button===2){
   if(manual||edit){manual=edit=false;corner=null;hot=-1;labels();schedule();return}
   if(outlining)return;
   toggleEraser();
   return
  }
  const raw=point(e);
  if(manual){
   if(!corner){corner=raw;labels();notify('点棋盘外框右下角');return}
   const w=raw.x-corner.x,h=raw.y-corner.y;
   if(w<.04||h<.04){corner=null;labels();notify('请先点左上角，再点右下角');return}
   if(recognize({x:corner.x,y:corner.y,w,h,n:+el('gridCols').value,m:+el('gridRows').value}))onScan?.();return
  }
  if(!grid){menu('bucketOptions');notify('请先点「识别」');return}
  const p=locate(raw),x=Math.floor(p.x),y=Math.floor(p.y),i=index(x,y);
  if(outlining){
   const anchor=vertex(p);
   if(anchor<0)return;
   el('notice').hidden=true;
   stroke={anchor,radius:Math.max(.08,snapRadius(18)),pointer:e.pointerId,last:p,before:cells.slice(),edges:new Set(edges)};
   canvas.setPointerCapture(e.pointerId);layer.dot(grid,anchor,true);return
  }
  if(i<0)return;
  if(edit){
   const removed=cells[i];remember(cells.slice());grid.mask[i]=1-grid.mask[i];cells[i]=0;
   bindEdges();edges=new Set([...edges].filter(id=>legal.has(id)&&!fixed.has(id)));
   cells=groupCells(cells,grid.n,removed,walls());changed();return
  }
  if(erasing){
   // One gesture is one undo entry, including any fragments recolored along the way.
   stroke={pointer:e.pointerId,removed:new Set(),before:cells.slice(),last:p};
   canvas.setPointerCapture(e.pointerId);visit(x,y);schedule();return
  }
  if(!grid.mask[i])return;
  let pick=color;
  if(cells[i]&&cells[i]%stride===pick)pick=(pick+1)%bucketColors.length;
  stroke={pointer:e.pointerId,tag:stride*(stride+1)+pick,from:i,
   auto:!explicit||pick!==color,start:pick,previous:cells[i]?cells[i]%stride:null,
   prior:new Set(edges),before:cells.slice(),last:p,allowed:new Set([i])};
  canvas.setPointerCapture(e.pointerId);visit(x,y);schedule()
 };
 canvas.onpointermove=e=>{
  if(stroke&&stroke.pointer===e.pointerId){
   for(const p of e.getCoalescedEvents?.()||[])sample(p)
  }
  sample(e)
 };
 canvas.onpointerup=e=>{
  if(!stroke||stroke.pointer!==e.pointerId)return;
  sample(e);
  checkColor();
  const completed=stroke;stroke=null;
  if(completed.edges){
   layer.dot(grid,vertex(locate(point(e))),false);
   const sameEdges=edges.size===completed.edges.size&&[...edges].every(id=>completed.edges.has(id));
   if(sameEdges&&cells.every((tag,i)=>tag===completed.before[i]))return;
   remember(completed.before,completed.edges);
   changed();return
  }
  if(completed.removed?.size===0)return;
  remember(completed.before,completed.prior);
  cells=groupCells(cells,grid.n,completed.removed,completed.removed?walls():edges);
  if(!completed.removed){color=(completed.tag%stride+1)%bucketColors.length;explicit=false}
  changed()
 };
 canvas.onpointercancel=abort;
 canvas.onlostpointercapture=()=>{if(stroke)abort()};
 canvas.onpointerleave=()=>{if(!stroke)layer.dot(null);hot=-1;schedule()};
 window.addEventListener('blur',abort);
 function clear(){
  if(!grid||stroke)return;
  withdraw();
  if(!cells.some(Boolean)&&!edges.size)return;
  remember(cells.slice());cells=Array(cells.length).fill(0);edges=new Set();
  changed()
 }
 function publish(){
  if(stroke||manual||edit)return;
  if(!grid)return notify('没有可发送的棋盘，请先点「识别」');
  const {x,y,w,h,n,m}=grid;
  if(transmit({k:'solution',x,y,w,h,n,m,opacity:grid.opacity,cells:cells.slice(),edges:packEdges(grid,edges),fixed:packEdges(grid,fixed)})===false)return notify('尚未连接，草稿保留在本地');
  sent=true;notify('已发送')
 }
 el('scan').onclick=()=>scan();
 el('sendSolution').onclick=publish;
 el('eraseCell').onclick=toggleEraser;
 function toggleEraser(){
  if(!visible||stroke)return;
  manual=edit=false;corner=null;borderState(false);setEraser(!erasing);labels();schedule();
  notify(erasing?'橡皮擦':'填色')
 }
 el('bucketStatus').onclick=()=>{if(edit||manual){edit=manual=false;corner=null;labels();schedule()}else togglePanel('bucketOptions')};
 el('adjustMask').onclick=()=>{
  setEraser(false);borderState(false);edit=!edit;manual=false;labels();schedule();menu();
  notify('点选空洞，再点棋盘尺寸完成')
 };
 el('boxGrid').onclick=()=>{
  if(!['gridCols','gridRows'].every(id=>{const v=+el(id).value;return Number.isInteger(v)&&v>=1&&v<=32}))return notify('请填写 1 到 32 的列数和行数');
  setEraser(false);borderState(false);manual=true;edit=false;corner=null;menu();labels();notify('点棋盘外框左上角')
 };
 labels();
 return {setMode,clear,publish,scan,abort,toggleBorder,fillAll,busy:()=>!!stroke,
  next(){choose((color+1)%bucketColors.length);notify(bucketColors[color][0])},
  hostReset,
  clearLocal(){abort();setEraser(false);borderState(false);edges=new Set();legal=new Set();fixed=new Set();journal.forget('bucket');grid=detectedMask=null;cells=[];scanned=sent=explicit=false;nextScan=-Infinity;labels();schedule()}
 }
}

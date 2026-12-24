function createDrawing(board,send,journal){
 // Keep the wire coordinates stable, but rasterize in the displayed aspect ratio.
 const ctx=board.getContext('2d'),wireW=board.width,wireH=board.height;
 let W=wireW,H=wireH,penScale=1;
 const touch=!!send&&navigator.maxTouchPoints>0;
 let full=true,dirty=null;
 // A pen move changes only the final smoothed segment and its old round cap.
 function damage(x,y,pad){
  if(full)return;
  x*=W/wireW;y*=H/wireH;
  if(!dirty)dirty=[x-pad,y-pad,x+pad,y+pad];
  else{
   dirty[0]=Math.min(dirty[0],x-pad);dirty[1]=Math.min(dirty[1],y-pad);
   dirty[2]=Math.max(dirty[2],x+pad);dirty[3]=Math.max(dirty[3],y+pad)
  }
 }
 // Keep older strokes in a fixed-size layer. The latest 35 actions stay undoable.
 const layer=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;return c.getContext('2d')};
 const base=layer(),saved=layer(),history=[];
 let active=null,pointer=null,frame=0,settings,baseHasInk=false;
 const validColor=c=>typeof c==='string'&&/^#[a-f0-9]{6}$/i.test(c);
 const coords=({x,y})=>Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&x<=wireW&&y>=0&&y<=wireH;
 const clamp=(x,a,b)=>Math.min(Math.max(a,x),b);
 // Reuse the smoothed path prefix. The live tip never becomes a separate capped stroke.
 function penPath(s,sx,sy){
  let cache=s.curve;
  if(!cache||cache.sx!==sx||cache.sy!==sy){
   const path=new Path2D();
   path.moveTo(s.p[0][0]*sx,s.p[0][1]*sy);
   cache=s.curve={path,next:1,sx,sy}
  }
  const p=s.p;
  for(;cache.next<p.length-1;cache.next++){
   const a=p[cache.next],b=p[cache.next+1];
   cache.path.quadraticCurveTo(a[0]*sx,a[1]*sy,(a[0]+b[0])*sx/2,(a[1]+b[1])*sy/2)
  }
  const path=new Path2D(cache.path),last=p.at(-1);
  path.lineTo(last[0]*sx+(p.length===1 ? .01 : 0),last[1]*sy);
  return path
 }
 function draw(g,s){
  if(s.m==='clear'){g.clearRect(0,0,W,H);return}
  const sx=W/wireW,sy=H/wireH;
  const path=penPath(s,sx,sy);
  g.lineCap=g.lineJoin='round';
  g.lineWidth=(s.w+3)*penScale;g.strokeStyle=s.c==='#ffffff'?'#302329bb':'#ffffffbf';g.stroke(path);
  g.lineWidth=s.w*penScale;g.strokeStyle=s.c;g.stroke(path)
 }
 function commit(s){
  history.push(s);draw(saved,s);
  if(history.length>35){
   const oldest=history.shift();draw(base,oldest);
   baseHasInk=oldest.m!=='clear'
  }
  journal?.record('ink',true)
 }
 function redraw(){
  saved.clearRect(0,0,W,H);saved.drawImage(base.canvas,0,0);
  for(const s of history)draw(saved,s);
 }
 const observer=new ResizeObserver(([entry])=>{
  const {width,height}=entry.contentRect;
  if(!width||!height)return;
  const normal=Math.min(wireW/width,wireH/height);
  const scale=touch?Math.min(normal,Math.max(1,devicePixelRatio),1600/width,900/height):normal;
  penScale=scale/normal;
  const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
  if(w===W&&h===H)return;
  // Preserve the flattened prefix; recent actions are replayed at the new dimensions.
  saved.canvas.width=w;saved.canvas.height=h;
  if(baseHasInk)saved.drawImage(base.canvas,0,0,w,h);
  base.canvas.width=board.width=W=w;base.canvas.height=board.height=H=h;
  if(baseHasInk)base.drawImage(saved.canvas,0,0);
  full=true;redraw();schedule()
 });
 observer.observe(board);
 function schedule(){if(!frame)frame=send?requestAnimationFrame(paint):setTimeout(paint,6)}
 function paint(){
  frame=0;
  const box=full||!dirty?[0,0,W,H]:dirty;
  full=false;dirty=null;
  const x=Math.max(0,Math.floor(box[0])),y=Math.max(0,Math.floor(box[1]));
  const w=Math.min(W,Math.ceil(box[2]))-x,h=Math.min(H,Math.ceil(box[3]))-y;
  if(w<=0||h<=0)return;
  ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
  ctx.clearRect(x,y,w,h);
  if(history.length||baseHasInk)ctx.drawImage(saved.canvas,x,y,w,h,x,y,w,h);
  if(active)draw(ctx,active);
  ctx.restore()
 }
 function add(o){
  if(!active||!coords(o))return;
  const p=[o.x,o.y],pts=active.p;
  const pad=(active.w+5)*penScale+3;
  damage(o.x,o.y,pad);
  for(let j=Math.max(0,pts.length-2);j<pts.length;j++)damage(pts[j][0],pts[j][1],pad);
  if(active.p.length<12000){
   const prev=active.p.at(-1);
   if(prev[0]!==o.x||prev[1]!==o.y)active.p.push(p)
  }
 }
 function apply(o){
  if(!o||typeof o!=='object')return;
  const {k,m,c,w,x,y}=o;
  if(k==='start'){
   if(!coords(o)||!validColor(c)||m!=='pen')return;
   if(!Number.isInteger(w)||w<1||w>30)return;
   if(active)full=true;
   active={m,c,w,p:[[x,y]]};damage(x,y,(w+5)*penScale+3);
  }else if(k==='move'&&active)add(o);
  else if(k==='end'&&active){
   add(o);const s=active;active=null;
   commit(s);
  }else if(k==='undo'&&!active&&history.length){
   full=true;history.pop();redraw()
  }else if(k==='clear'&&!active){
   full=true;if(history.at(-1)?.m!=='clear')commit({m:'clear'})
  }else if(k==='reset'||k==='cancel'){
   full=true;active=null;pointer=null;clearTimeout(flushTimer);flushTimer=0;batch=[];
   if(k==='reset'){journal?.forget('ink');history.length=0;baseHasInk=false;base.clearRect(0,0,W,H);saved.clearRect(0,0,W,H)}
  }else return;
  schedule()
 }
 // Keep a short playback queue for bursts. Never wait on the video frame clock.
 let pending=[],playTimer=0,baseTime=0,lastSample=0;
 function pump(){
  playTimer=0;
  const now=performance.now();
  while(pending.length&&pending[0].due<=now+1)apply(pending.shift().o);
  if(pending.length)playTimer=setTimeout(pump,Math.max(1,Math.min(7,pending[0].due-now)))
 }
 function receive(o){
  if(send)return apply(o);
  if(o?.k==='points'){
   if(!Array.isArray(o.p)||o.p.length>192||o.p.length%3||!active)return;
   const now=performance.now(),end=o.p.at(-1);
   if(!Number.isFinite(end)||end<0||end>86400000)return;
   // Let small timing fluctuations settle, but cap catch-up to about two frames.
   if(Math.abs(baseTime+end-now)>32)baseTime=now+5-end;
   let due=pending.at(-1)?.due||now;
   for(let i=0;i<o.p.length;i+=3){
    const t=o.p[i+2];if(!Number.isFinite(t)||t<lastSample||t>end)continue;
    lastSample=t;due=Math.max(due,Math.min(now+16,baseTime+t));
    pending.push({due,o:{k:'move',x:o.p[i],y:o.p[i+1]}});
   }
   if(pending.length>240)while(pending.length>100)apply(pending.shift().o);
   if(!playTimer)pump();return
  }
  if(o?.k==='start'){baseTime=performance.now()+5;lastSample=0}
  if(pending.length&&o?.k==='end'){pending.push({due:pending.at(-1).due,o});return}
  clearTimeout(playTimer);playTimer=0;
  if(o?.k!=='cancel'&&o?.k!=='reset')for(const item of pending)apply(item.o);
  pending=[];apply(o)
 }
 let batch=[],flushTimer=0,originTime=0,prev=null;
 function flush(){
  clearTimeout(flushTimer);flushTimer=0;
  if(batch.length){const p=batch;batch=[];send({k:'points',p})}
 }
 function publish(o){flush();if(send(o)===false)return false;receive(o);return true}
 function attach(read){
  settings=read;
  function point(e,r=board.getBoundingClientRect()){
   return {x:clamp(Math.round((e.clientX-r.left)*wireW/r.width),0,wireW),y:clamp(Math.round((e.clientY-r.top)*wireH/r.height),0,wireH)}
  }
  board.onpointerdown=e=>{
   if(e.button||!e.isPrimary||pointer!==null)return;
   const last=point(e);
   originTime=e.timeStamp;prev=last;
   pointer=e.pointerId;board.setPointerCapture(pointer);publish({k:'start',...settings(),...last})
  };
  const raw=window.isSecureContext&&'onpointerrawupdate' in window;
  function collect(e){
   const r=board.getBoundingClientRect(),samples=e.getCoalescedEvents?.();
   for(const a of samples?.length?samples:[e]){
    const last=point(a,r);
    if(prev?.x===last.x&&prev?.y===last.y)continue;
    prev=last;apply({k:'move',...last});
    batch.push(last.x,last.y,Math.max(0,Math.round(a.timeStamp-originTime)));
    if(batch.length>=144)flush()
   }
   if(batch.length&&!flushTimer)flushTimer=setTimeout(flush,touch?15:8)
  }
  if(raw)board.addEventListener('pointerrawupdate',e=>{if(active&&e.pointerId===pointer)collect(e)});
  board.onpointermove=e=>{
   if(!e.isPrimary)return;
   if(e.pointerId===pointer&&active){if(!raw)collect(e)}
  };
  board.onpointerup=e=>{
   if(e.pointerId===pointer){
    pointer=null;publish({k:'end',...point(e)})
   }
  };
  function cancel(){if(pointer!==null)publish({k:'cancel'})}
  board.onpointercancel=cancel;
  board.onlostpointercapture=e=>{if(e.pointerId===pointer)cancel()};
  window.addEventListener('blur',cancel)
 }
 return {receive,attach,publish,busy:()=>pointer!==null,
  canClear:()=>history.length?history.at(-1).m!=='clear':baseHasInk}
}

// Schedule relative to a fixed origin. Late slots are skipped, never replayed in bursts.
function frameClock(fps,emit){
 let period=1000/fps,origin=performance.now();
 let next=0,closed=false,timer;
 function step(){
  if(closed)return;
  const elapsed=performance.now()-origin;
  if(elapsed+.25>=next*period){
   const slot=Math.max(next,Math.floor(elapsed/period));
   next=slot+1;
   emit(Math.round((origin+slot*period)*1000))
  }
  // Avoid waking just before a slot and taking another nested timer delay.
  if(!closed)timer=setTimeout(step,Math.max(1,Math.ceil(next*period-(performance.now()-origin)-.2)))
 }
 timer=setTimeout(step,0);
 const stop=()=>{closed=true;clearTimeout(timer)};
 stop.setFps=value=>{
  if(closed||fps===value)return;
  clearTimeout(timer);
  const last=origin+(next-1)*period;
  fps=value;period=1000/fps;origin=Math.max(performance.now(),last+period);next=0;
  timer=setTimeout(step,Math.max(0,Math.ceil(origin-performance.now()-.2)))
 };
 return stop
}
function fixedVideo(track,fps,onError,enabled=()=>true){
 const reader=new MediaStreamTrackProcessor({track,maxBufferSize:1}).readable.getReader();
 const output=new MediaStreamTrackGenerator({kind:'video'}),writer=output.writable.getWriter();
 output.contentHint='motion';
 // Retimestamp from the cached surface. Passing a captured VideoFrame straight
 // to the generator can preserve the old capture clock across repeated frames.
 let canvas,ctx,drawn=null;
 let closed=false,latest=null,busy=false;
 const fail=()=>{if(!closed){close();onError()}};
 const stopClock=frameClock(fps,timestamp=>{
  if(closed||!latest||busy||!track.enabled||!enabled())return;
  let frame;
  try{
   const w=latest.displayWidth,outH=latest.displayHeight;
   if(!canvas){
    canvas=new OffscreenCanvas(w,outH);ctx=canvas.getContext('2d',{alpha:false,desynchronized:true})
   }
   if(canvas.width!==w||canvas.height!==outH){canvas.width=w;canvas.height=outH;drawn=null}
   if(drawn!==latest){ctx.drawImage(latest,0,0,w,outH);drawn=latest}
   frame=new VideoFrame(canvas,{timestamp,alpha:'discard'});
   busy=true;
   writer.write(frame).catch(fail).finally(()=>{busy=false;frame.close()})
  }catch{frame?.close();fail()}
 });
 async function read(){
  while(!closed){
   const {done,value}=await reader.read();
   if(done){fail();return}
   if(closed){value.close();return}
   latest?.close();latest=value
  }
 }
 function close(){
  closed=true;stopClock();latest?.close();latest=drawn=null;canvas=ctx=null;
  reader.cancel().catch(()=>{});writer.close().catch(()=>{});output.stop()
 }
 read().catch(fail);
 return {track:output,close,setFps:stopClock.setFps}
}

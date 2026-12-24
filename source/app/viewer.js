const $=id=>document.getElementById(id),dock=$('dock'),bar=$('bar'),opts=$('options'),board=$('board'),ctx=board.getContext('2d');
// Window width controls layout only. A narrow desktop still has key hints.
const mobileUI=!!navigator.userAgentData?.mobile||/Android|iPhone|iPod|iPad|Mobile/i.test(navigator.userAgent)||
 (navigator.maxTouchPoints>0&&(navigator.platform==='MacIntel'||
  (matchMedia('(pointer:coarse) and (hover:none)').matches&&!matchMedia('(any-pointer:fine)').matches)));
dock.classList.toggle('mobile',mobileUI);
const icons={
 freeze:'M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M3 10l4-1-1-4M21 14l-4 1 1 4M3 14l4 1-1 4M21 10l-4-1 1-4',
 resume:'M7 4l13 8-13 8Z',
 scan:'M3 9V5a2 2 0 0 1 2-2h4m6 0h4a2 2 0 0 1 2 2v4m0 6v4a2 2 0 0 1-2 2h-4m-6 0H5a2 2 0 0 1-2-2v-4M3 12h18',
 fill:'M3 12 12 3l9 9-9 9z M3 12h18M5 2l8 8 M21 16q-4 5 0 6q4-1 0-6z',
 send:'M3 10 21 3l-7 18-3-8-8-3z M11 13 21 3',
 border:'M5 5h14v14H5z M12 5v14 M5 12h14',
 eraser:'M3 13l10-10a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3L11 21H8l-5-5a2 2 0 0 1 0-3Z M7 9l8 8 M11 21h10',
 bucket:'M4 4h6a2.5 2.5 0 1 1 4 0h6v6a2.5 2.5 0 1 0 0 4v6h-6a2.5 2.5 0 1 0-4 0H4v-6a2.5 2.5 0 1 1 0-4Z',
 grip:'M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1',
 pen:'M4 16L16 4q2-2 4 0t0 4L8 20l-6 2z M14 6l4 4M4 16l4 4',
 undo:'M9 5 3 11l6 6M3 11h11q7 0 7 7v1',
 clear:'M3 6h18M9 6V3h6v3M5 6l1 14q0 1 2 1h8q2 0 2-1l1-14M10 10v7m4-7v7',
 full:'M3 9V4h6m6 0h6v5M3 15v5h6m6 0h6v-5',
 exit:'M9 4v5H3m18 0h-6V4M3 15h6v5m6 0v-5h6',
 fold:'M5 10l7 7 7-7',
 host:'M4 3h16a1 1 0 0 1 1 1v12H3V4a1 1 0 0 1 1-1M12 16v5M8 21h8'
};
function icon(b,k){
 b.querySelector('svg')?.remove();
 b.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[k]+'"/></svg>')
}
document.querySelectorAll('[data-i]').forEach(b=>icon(b,b.dataset.i));
document.querySelectorAll('[title]').forEach(b=>{
 if(mobileUI)b.title=b.title.replace(/ \((?:[A-Z]|空格)\)$/,'').replace('按 E 发送','点发送按钮分享').replace(' · 右键切换','');
 b.setAttribute('aria-label',b.title)
});
const color='#ee365c';
let mode='bucket',host=false,folded=false,position=null,moving=null,timer;
function toast(s){clearTimeout(timer);$('notice').textContent=s;$('notice').hidden=false;timer=setTimeout(()=>$('notice').hidden=true,1600)}
const penButton=document.querySelector('[data-tool=pen]');
const panels=new Map([['colors',penButton],['bucketOptions',$('bucketStatus')],['colorOptions',$('paint')]]);
let panel=null,expanded=null;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function place(){
 if(dock.hidden)return;
 const W=innerWidth,H=innerHeight,row=$('puzzleRow');
 // Keep both mode buttons centered at the same screen coordinates, also after dragging.
 if(!folded&&(!expanded||expanded.W!==W||expanded.H!==H)){
  const hidden=row.hidden;row.hidden=false;
  const rect=dock.getBoundingClientRect();
  expanded={W,H,w:rect.width,h:rect.height};
  row.hidden=hidden
 }
 const {width:w,height:h}=dock.getBoundingClientRect(),box=folded?{w,h}:expanded;
 const cx=clamp(position?position[0]*W:W/2,box.w/2+5,W-box.w/2-5);
 const cy=position?position[1]*H:H-box.h/2-clamp(H*.027,7,25);
 const y=clamp(cy-box.h/2,5,H-box.h-5);
 dock.style.left=cx-w/2+'px';dock.style.top=y+'px';
 if(panel){
  const ow=opts.offsetWidth,oh=opts.offsetHeight,t=panels.get(panel).getBoundingClientRect();
  opts.style.left=clamp(t.left+t.width/2-ow/2,5,W-ow-5)+'px';
  opts.style.top=clamp(y>=oh+12?y-oh-9:y+h+9,5,H-oh-5)+'px'
 }
}
function menu(name=null){
 if(name&&folded){folded=false;bar.hidden=false;$('folded').hidden=true}
 panel=name;opts.hidden=!name;
 for(const [id,anchor] of panels){
  $(id).hidden=id!==name;
  anchor.setAttribute('aria-expanded',String(id===name))
 }
 place()
}
function togglePanel(name){menu(name===panel?null:name)}
function layout(){bar.hidden=folded;$('folded').hidden=!folded;menu()}
$('paint').onclick=()=>togglePanel('colorOptions');
document.addEventListener('pointerdown',e=>{
 if(panel&&!opts.contains(e.target)&&!panels.get(panel).contains(e.target))menu()
});
function fold(){folded=!folded;layout()}
$('fold').onclick=fold;
document.querySelectorAll('.grip,#folded').forEach(b=>{
 b.onpointerdown=e=>{if(!e.isPrimary)return;const r=dock.getBoundingClientRect();moving={x:e.clientX,y:e.clientY,cx:r.left+r.width/2,cy:r.top+(folded?r.height:expanded.h)/2,drag:false};b.setPointerCapture(e.pointerId)};
 b.onpointermove=e=>{if(!moving||!b.hasPointerCapture(e.pointerId))return;const dx=e.clientX-moving.x,dy=e.clientY-moving.y;if(!moving.drag&&Math.hypot(dx,dy)<3)return;moving.drag=true;position=[(moving.cx+dx)/innerWidth,(moving.cy+dy)/innerHeight];place()};
 b.onpointerup=()=>{if(b.id==='folded'&&moving&&!moving.drag)fold();moving=null};
 b.onpointercancel=()=>moving=null;
 if(b.id==='folded')b.onclick=e=>{if(!e.detail)fold()};else b.ondblclick=()=>{position=null;place()};
});
function select(m){
 if(drawing.busy()||bucket.busy())return;
 if(m!=='bucket')resumeLive();
 mode=m;
 document.querySelectorAll('[data-tool]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tool===m));
 menu();style();
 toast(m==='bucket'?'解谜模式':'交流模式');
 bucket.setMode(m==='bucket')
}
document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{
 if(b===penButton&&mode==='pen')togglePanel('colors');
 else select(b.dataset.tool)
});
function style(){
 dock.style.setProperty('--ink',color);$('value').value=$('width').value+' px';$('sample').style.height=$('width').value+'px';
 icon($('folded'),mode);
 place()
}
$('width').oninput=style;
async function fullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{toast(mobileUI?'当前浏览器无法进入全屏':'可在桌面浏览器按 F11 全屏')}}
$('full').onclick=fullscreen;
document.onfullscreenchange=()=>{const b=$('full'),is=!!document.fullscreenElement;icon(b,is?'exit':'full');b.querySelector('span').textContent=is?'退出':'全屏';b.title=(is?'退出全屏':'全屏')+(mobileUI?'':' (F)');b.setAttribute('aria-label',b.title);place()};
window.onresize=place;
document.addEventListener('keydown',e=>{
 if(dock.hidden||host||e.isComposing||e.target.isContentEditable)return;
 if(e.key==='Escape'){menu();return}
 if(e.target.matches('textarea,input:not([type=range])')&&!opts.hidden)return;
 if(e.target.matches('input[type=range]')&&!opts.hidden&&e.key.startsWith('Arrow'))return;
 let k=e.key.toLowerCase();
 if(mode==='bucket'&&(k===' '||e.code==='Space')&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey){
  e.preventDefault();
  if(!e.repeat&&!drawing.busy()&&!bucket.busy())bucket.scan();
  return
 }
 if(mode==='bucket'&&k==='tab'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey){
  e.preventDefault();
  if(e.repeat||drawing.busy()||bucket.busy())return;
  bucket.next();
  return
 }
 if(drawing.busy()||bucket.busy()||e.repeat)return;
 if(k==='f'&&!e.ctrlKey&&!e.metaKey){fullscreen();return}
 if(!e.altKey&&!e.shiftKey&&k==='z'){e.preventDefault();undo();return}
 if(e.ctrlKey||e.altKey||e.metaKey)return;
 if(!e.shiftKey&&k==='w'&&mode==='bucket'){
  e.preventDefault();bucket.toggleBorder();return
 }
 if(!e.shiftKey&&k==='q'&&mode==='bucket'){
  e.preventDefault();toggleFreeze();return
 }
 if(!e.shiftKey&&mode==='bucket'&&k==='e'){
  e.preventDefault();bucket.publish();return
 }
 if(!e.shiftKey&&mode==='bucket'&&k==='a'){
  e.preventDefault();bucket.fillAll();return
 }
 if(!e.shiftKey&&k==='r'){e.preventDefault();$('clear').click();return}
 if(k==='h'){fold();return}
 if(!e.shiftKey&&(k==='arrowleft'||k==='arrowright')){
  e.preventDefault();select(mode==='pen'?'bucket':'pen')
 }
});
// Keep the transport and decoder live. Only the puzzle image is held locally.
const still=$('still'),freezeButton=$('freeze');
freezeButton.onclick=toggleFreeze;
function freezeState(value){
 still.hidden=!value;
 dock.classList.toggle('frozen',value);
 icon(freezeButton,value?'resume':'freeze');
 freezeButton.querySelector('span').textContent=value?'恢复':'冻结';
 freezeButton.setAttribute('aria-pressed',String(value));
 if(typeof meter!=='undefined')meter.status(value);
 sendAnnotation({k:'frozen',value})
}
function puzzleSource(){return still.hidden?video:still}
function resumeLive(){
 if(still.hidden)return;
 freezeState(false);
 still.width=still.height=0;
 fit()
}
function toggleFreeze(){
 if(mode!=='bucket'||stage.hidden||bucket.busy())return;
 if(!still.hidden){resumeLive();toast('实时画面');return}
 const src=puzzleSource();
 const w=src.videoWidth??src.naturalWidth??src.width,h=src.videoHeight??src.naturalHeight??src.height;
 if(!w||!h||src.readyState<2)return toast('画面尚未就绪，请稍后再试');
 try{
  still.width=w;still.height=h;
  still.getContext('2d',{alpha:false}).drawImage(src,0,0,w,h)
 }catch{
  still.width=still.height=0;toast('冻结失败，请稍后重试');return
 }
 freezeState(true);toast('已冻结');
 fit()
}
function sendSolution(message){
 const sent=sendAnnotation(message);
 if(sent!==false&&message.k==='solution')resumeLive();
 return sent
}
const video=document.querySelector('video'),stage=document.querySelector('main');
let pc,ws,channel,pulse,lastPulse=0,aborted=false,playing=false,deadline;
const meter=makeMeter(document.body);
function sendAnnotation(o){
 if(channel?.readyState!=='open')return false;
 try{channel.send(JSON.stringify(o))}catch{return false}
 return true
}
// Ink has an ordered peer-side replay buffer. Fill snapshots stay local until E.
function createJournal(){
 let actions=[],group=null;
 function push(action){
  if(!action.ink&&!action.bucket)return;
  actions.push(action);
  if(actions.length>35)actions.shift()
 }
 return {
  record(layer,entry){if(group)group[layer]=entry;else push({[layer]:entry})},
  forget(layer){
   for(const action of actions)delete action[layer];
   actions=actions.filter(a=>a.ink||a.bucket)
  },
  newBoard(sent){
   // Reset old overlays, never transmit the new local draft on a rescan.
   const reset={k:'reset'};
   if((sent||drawing.canClear())&&drawing.publish(reset))return;
   drawing.receive(reset)
  },
  clear(){
   if(drawing.busy()||bucket.busy())return;
   group={};
   try{
    if(drawing.canClear()&&!drawing.publish({k:'clear'}))return;
    bucket.clear();
    if(group.bucket)toast('已清空')
   }finally{push(group);group=null}
  },
  undo(){
   if(drawing.busy()||bucket.busy()||!actions.length)return;
   const action=actions.at(-1);
   if(action.ink&&!drawing.publish({k:'undo'}))return;
   actions.pop();
   if(action.bucket){action.bucket();toast('已撤销')}
  }
 }
}
const journal=createJournal();
const drawing=createDrawing(board,sendAnnotation,journal);
const bucket=createBucket($('buckets'),puzzleSource,sendSolution,toast,journal,()=>sendAnnotation({k:'refresh'}));
drawing.attach(()=>({m:mode,w:+$('width').value*1.5,c:color}));
function undo(){journal.undo()}
$('undo').onclick=undo;$('clear').onclick=journal.clear;
$('leave').onclick=()=>exitRoom('你已退出房间','重新加入需要房主再次确认。');
$('again').onclick=()=>{
 if(!aborted)return;
 aborted=playing=false;pc=channel=ws=null;
 rtcRound=0;$('again').hidden=true;
 startJoin();$('hint').textContent='已在本页保留填色草稿，重新加入后可手动发送。'
};
const diagnosis=createDiagnostics();
let progress={};
function startJoin(){
 progress={};diagnosis.arm('join');
 status('正在申请加入','请等待房主确认。');connect()
}
$('joinAfter').onclick=startJoin;
function status(a,b){meter.display(null);$('status').textContent=a;$('hint').textContent=b;$('waiting').hidden=false;dock.hidden=stage.hidden=true}
function exitRoom(a,b,failed=false){
 if(aborted)return;
 if(failed)diagnosis.arm('closed');else diagnosis.reset();
 aborted=true;clearTimeout(deadline);status(a,b);$('again').hidden=false;
 releaseRTC();meter.display(null);ws?.close();drawing.receive({k:'reset'});
 resumeLive();bucket.abort();bucket.hostReset();
}
function fit(){
 const src=puzzleSource(),w=src.videoWidth??src.width,h=src.videoHeight??src.height;
 if(!w||!h)return;
 const scale=Math.min(innerWidth/w,innerHeight/h);
 stage.style.width=(w*scale)+'px';stage.style.height=(h*scale)+'px';place()
}
function show(){
 if(aborted||!playing||channel?.readyState!=='open')return;
 diagnosis.reset();clearTimeout(deadline);$('waiting').hidden=true;stage.hidden=dock.hidden=false;fit();
 if(!initialized){initialized=true;bucket.setMode(true)}

}
let initialized=false;
video.onresize=fit;
window.onresize=fit;
function signal(o){if(ws?.readyState===1)ws.send(JSON.stringify(o))}
let rtcRound=0,firstVideo=false,confirmed=false;
let iceSample;
function sampleIce(peer,round){
 clearTimeout(iceSample);
 async function poll(){
  if(peer!==pc||confirmed||aborted)return;
  try{
   const stats=iceReport.summarize(await peer.getStats());
   if(stats&&peer===pc&&!confirmed)signal({type:'health',kind:'ice',round,...stats})
  }catch{}
  if(peer===pc&&!confirmed)iceSample=setTimeout(poll,3000)
 }
 iceSample=setTimeout(poll,3100)
}
function releaseRTC(){
 clearTimeout(iceSample);
 firstVideo=confirmed=false;lastReceive=rxDisplay=null;
 const old=pc;pc=null;
 if(channel)channel.onopen=channel.onclose=channel.onmessage=null;
 pulse=null;lastPulse=0;channel=null;video.onplaying=null;video.srcObject=null;old?.close()
}
function confirmFrame(){
 if(!firstVideo||aborted||channel?.readyState!=='open')return;
 if(!confirmed){channel.send(JSON.stringify({k:'firstFrame',frozen:!still.hidden}));confirmed=true}
 playing=true;show()
}
function trouble(){
 if(aborted)return;
 signal({type:'rtcTrouble',round:rtcRound});
 playing=false;bucket.abort();drawing.receive({k:'cancel'});
 clearTimeout(deadline);diagnosis.arm('media');
 status('直连未成功','请保持页面打开，等待重新协商，或点击测试连接。')
}
let lastReceive,rxDisplay;
async function displayReceiver(peer,data){
 try{
  const stats=await peer.getStats();
  if(peer!==pc||aborted)return;
  const v=Array.from(stats.values()).find(v=>v.type==='inbound-rtp'&&v.kind==='video');
  const old=lastReceive;lastReceive=v;
  if(!v||!old||v.id!==old.id||v.timestamp<=old.timestamp)return;
  const fps=(v.framesDecoded-old.framesDecoded)*1000/(v.timestamp-old.timestamp);
  const count=v.jitterBufferEmittedCount-old.jitterBufferEmittedCount;
  const bufferMs=count>0?(v.jitterBufferDelay-old.jitterBufferDelay)*1000/count:null;
  rxDisplay={decoded:fps,bufferMs,target:data.target}
 }catch{}
}
function remoteControl(m){
 if(m.k==='meter'&&!aborted){
  if(m.id<=lastPulse)return;
  lastPulse=m.id;
  if(m.data.target!==rxDisplay?.target)rxDisplay=null;
  const ack={k:'meterAck',id:m.id,...rxDisplay};
  if(pulse?.readyState==='open')pulse.send(JSON.stringify(ack));else sendAnnotation(ack);
  meter.display({...m.data,...rxDisplay});
  if(pc)displayReceiver(pc,m.data);return
 }
 if(m.k==='reset'){drawing.receive(m);bucket.hostReset()}
}
async function onmessage(m){
 if(m.type==='exhausted'){exitRoom('直连未成功','已重试三次。请检查双方网络，重新连接可保留草稿。',true);return}
 if(m.type==='wait'){
  diagnosis.reset();
  status('核对码  '+m.code,'把这四位数字告诉房主，等待对方允许加入。');
  return
 }
 if(m.type==='accepted'){
  diagnosis.arm('media');
  status('正在建立画面连接',mobileUI?'连接成功后可在底栏切换模式。':'连接成功后，按 F 全屏，按 H 收起工具栏。');
  deadline=setTimeout(trouble,20000);return
 }
 if(m.type==='ice'){
  if(!pc||m.round!==rtcRound)return;
  const peer=pc;
  peer.addIceCandidate(m.ice).catch(()=>{if(peer===pc)progress.failed='ice'})
  return
 }
 if(m.type!=='offer'||!Number.isSafeInteger(m.round)||m.round<=rtcRound)return;
 // The join deadline belongs to the first offer only. The host times each trial.
 clearTimeout(deadline);releaseRTC();rtcRound=m.round;
 playing=false;bucket.abort();drawing.receive({k:'cancel'});diagnosis.arm('media');
 if($('waiting').hidden||progress.offer)status('正在重新建立画面连接','正在重新尝试直连，无需重新申请。');
 progress={offer:true};
 let peer;
 try{peer=pc=new RTCPeerConnection({iceServers:m.servers,bundlePolicy:'max-bundle',iceCandidatePoolSize:1})}
 catch{progress.failed='browser';trouble();return}
 const round=rtcRound;
 sampleIce(peer,round);
 pc.onicecandidate=e=>{if(e.candidate&&pc===peer)signal({type:'ice',round,ice:e.candidate.toJSON()})};
 pc.onconnectionstatechange=()=>{if(pc===peer&&peer.connectionState==='failed')trouble()};
 pc.ontrack=e=>{
  if(peer!==pc)return;
  try{if('jitterBufferTarget' in e.receiver)e.receiver.jitterBufferTarget=0;if('playoutDelayHint' in e.receiver)e.receiver.playoutDelayHint=0}catch{}
  video.onplaying=()=>{if(peer===pc&&video.readyState>=2){firstVideo=true;confirmFrame()}};
  video.srcObject=new MediaStream([e.track]);video.play().catch(()=>{})
 };
 pc.ondatachannel=e=>{
  if(peer!==pc)return;
  if(e.channel.label==='latency'){
   pulse=e.channel;
   pulse.onmessage=ev=>{if(peer===pc){const m=JSON.parse(ev.data);if(m.k==='meter')remoteControl(m)}};
   return
  }
  if(e.channel.label!=='pen')return;
  channel=e.channel;channel.onopen=confirmFrame;
  channel.onclose=()=>{if(peer===pc)trouble()};
  channel.onmessage=e=>{if(peer===pc)remoteControl(JSON.parse(e.data))};confirmFrame()
 };
 await peer.setRemoteDescription(m.sdp);if(pc!==peer)return;
 const answer=await peer.createAnswer();if(pc!==peer)return;
 await peer.setLocalDescription(answer);
 if(pc===peer){signal({type:'answer',round,sdp:peer.localDescription.toJSON()});progress.answer=true}
}
const inviteKey=location.hash.slice(1);
function socketURL(){return (location.protocol==='https:'?'wss://':'ws://')+location.host+'/connect'}
function connect(attempt=0){
 const key=inviteKey;
 let socket;
 try{socket=ws=new WebSocket(socketURL())}catch{return exitRoom('房间入口未连通','请检查浏览器和网络设置。',true)}
 let opened=false;
 const timeout=setTimeout(()=>{if(!opened)socket.close()},6500);
 socket.onopen=()=>{
  clearTimeout(timeout);
  if(socket!==ws||aborted)return socket.close();
  opened=true;signal({type:'join',key})
 };
 let queue=Promise.resolve();
 ws.onmessage=e=>{
  if(socket!==ws||aborted)return;
  // Diagnostic replies must not wait behind a stalled SDP operation.
  if(typeof e.data==='string'){
   let m;try{m=JSON.parse(e.data)}catch{return}
   if(m.type==='probe'){signal({type:'echo',id:m.id});return}
   if(m.type==='reached'||m.type==='diagnosis'){diagnosis.receive(m);return}
   queue=queue.then(()=>socket===ws&&!aborted&&onmessage(m)).catch(()=>{
    if(socket!==ws||aborted)return;
    if(m.type==='ice')progress.failed='ice';
    trouble()
   })
  }
 };
 socket.onclose=e=>{
  clearTimeout(timeout);if(socket!==ws||aborted)return;
  if(!opened&&attempt<2){
   status('正在重试连接','公网入口暂未响应，请保持此页面打开。');
   setTimeout(()=>{if(socket===ws&&!aborted)connect(attempt+1)},800*(attempt+1));
  }else connectionClosed(e)
 };
 function connectionClosed(e){exitRoom(({4001:'房主拒绝了申请',4003:'邀请已失效',4004:'房间已有一位朋友'})[e.code]||'房间连接已断开','请确认房主仍在共享。点击重新连接可保留本页的填色草稿。',![4001,4003,4004].includes(e.code))}
}
style();
if(/^[\w-]{32}$/.test(inviteKey))$('checkPanel').hidden=$('joinAfter').hidden=false;
else status('邀请链接不完整','请让房主重新复制完整链接。');

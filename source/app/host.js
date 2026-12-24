'use strict';
const $=id=>document.getElementById(id),video=document.querySelector('video'),{run,post}=desk;
let stream,paced,pc,pipe,pulse,seq=0,timer,quality,height,targetFps,maxRate,pending=[],serial=Promise.resolve();
const say=m=>$('msg').textContent=m,state=m=>$('state').textContent=m;
const err=e=>String(e.message||e).replace(/^Error invoking remote method .*?: Error: /,'');
// One host-only list for room creation and live changes. Rates are ceilings in kb/s.
const profiles=new Map([
 ['720',[720,60,2000]],
 ['30',[1080,30,2000]],['1080',[1080,60,3200]],['120',[1080,120,5500]],
 ['1440-30',[1440,30,4000]],['1440',[1440,60,5800]],['1440-120',[1440,120,10000]]
]);
// Reserve enough headroom for the fastest clock plus scheduling jitter.
// fixedVideo controls actual cadence, so switching never needs a new SDP offer.
const maxFps=120,senderLimit=Math.ceil(maxFps*1.15);
{
 const select=$('liveQuality');
 for(const [key,[h,f]] of profiles)select.add(new Option((h===1440?'2K · ':'')+h+'p · '+f+' 帧',key));
 select.value='1440-120'
}
function selectProfile(key){
 quality=$('liveQuality').value=key;
 const [h,f,kb]=profiles.get(key);
 height=h;targetFps=f;maxRate=kb*1000
}
function captureLimits(h,f){
 const frameRate={ideal:f,max:f};
 return {width:{max:Math.round(h*16/9)},height:{max:h},frameRate}
}
$('liveQuality').onchange=async()=>{
 const menu=$('liveQuality'),key=menu.value,s=stream;
 if(!s?.active||menu.disabled||quality===key||!profiles.has(key))return;
 const [h,f,kb]=profiles.get(key),track=s.getVideoTracks()[0];
 menu.disabled=true;
 try{
  await track.applyConstraints(captureLimits(h,f));
  if(stream!==s)return;
  const p=pc,sender=p?.getSenders().find(item=>item.track?.kind==='video');
  if(sender){
   const params=sender.getParameters();
   params.encodings[0].maxBitrate=kb*1000;
   params.encodings[0].maxFramerate=paced?senderLimit:f;
   params.degradationPreference='maintain-resolution';
   try{await sender.setParameters(params)}catch(e){if(pc===p)throw e}
  }
  if(stream!==s)return;
  selectProfile(key);resetPacing();
  paced?.setFps(f);
  previousVideo=null;perf={route:perf.route,profile:h,target:f};
  say('')
 }catch(e){
  if(stream!==s)return;
  await track.applyConstraints(captureLimits(height,targetFps)).catch(()=>{});
  if(stream===s)say('切换画质失败，保留原档位。'+err(e))
 }finally{
  if(stream===s){menu.value=quality;menu.disabled=false}
 }
};
async function refresh(){
 const old=$('source').value;$('refresh').disabled=true;
 try{
  const list=await run('list');
  $('source').replaceChildren(new Option(list.length?'请选择正在运行的游戏窗口':'请先启动游戏，再点刷新',''));
  for(const s of list)$('source').add(new Option(s.name,s.id));
  $('source').value=list.find(s=>s.id===old)?.id||''
 }catch(e){say(err(e))}finally{$('refresh').disabled=false}
}
refresh();
let hasToken=false;
const savedAuth=run('polarStatus').then(ok=>{hasToken=!!ok;updateSettings()}).catch(()=>{});

$('cpSite').onclick=()=>run('polarPortal').catch(()=>say('请打开 dashboard.cpolar.com，在「验证」中复制 Authtoken。'));
$('forgetPolar').onclick=async()=>{
 try{await run('polarForget');hasToken=false;$('cpToken').value='';updateSettings();say('已从本机清除 cpolar 令牌。')}
 catch(e){say(err(e))}
};
function updateSettings(){
 $('polarAuth').hidden=hasToken;
 $('advanced').hidden=!hasToken;
 if(!hasToken)$('advanced').open=false
}
$('refresh').onclick=refresh;
updateSettings();
let frozen=false;
function friendState(value,notify=true){
 if(typeof value!=='boolean')return;
 if(value!==frozen&&notify)post('notice',value?'freeze':'live');
 frozen=value;post('frozen',value);
 $('stats').textContent='朋友 · '+(value?'冻结':'实时')
}
let perf={},probeId=0,lastAck=0,previousVideo=null,latestMs=null;
const sentAt=new Map(),recent=[];
let selectedPair='';
function recentLatency(now){
 while(recent.length&&now-recent[0].at>30000)recent.shift();
 const a=recent.map(x=>x.ms).sort((a,b)=>a-b);
 if(!a.length){$('latencyReport').textContent='尚未收到测速回应';return}
 const pct=n=>Math.round(100*a.filter(v=>v<n).length/a.length)+'%';
 const p95=Math.round(a[Math.ceil(a.length*.95)-1]);
 $('latencyReport').textContent='最近 30 秒 · '+a.length+' 次有效往返 · P95 '+p95+' ms · 低于 60 ms '+pct(60)+' · 低于 100 ms '+pct(100)
}
function showMeter(data){
 post('meter',data)
}
function ackMeter({id,decoded,bufferMs}){
 const start=sentAt.get(id);
 if(start===undefined||id<=lastAck)return;
 lastAck=id;sentAt.delete(id);latestMs=performance.now()-start;
 recent.push({at:performance.now(),ms:latestMs});recentLatency(performance.now());
 if(Number.isFinite(decoded))post('netStats',{event:'receive',route:perf.route,decoded,bufferMs});
 showMeter({...perf,ms:latestMs})
}
function startMeter(route){
 recent.length=0;selectedPair='';$('adapterPath').textContent=$('latencyReport').textContent='';
 clearInterval(timer);previousVideo=null;sentAt.clear();latestMs=null;perf={route,profile:height,target:targetFps};showMeter(perf);
 function beat(){
  if(pc)measure(pc);
  const now=performance.now();
  for(const [id,t] of sentAt)if(now-t>6000)sentAt.delete(id);
  if(sentAt.size>=3){recentLatency(now);latestMs=null;showMeter({profile:height,target:targetFps})}
  if(perf.target)post('netStats',{event:'send',...perf,ms:latestMs});
  const id=++probeId;sentAt.set(id,now);control({k:'meter',id,data:{...perf,ms:latestMs}})
 }
 beat();timer=setInterval(beat,1000)
}
// Build the QR entirely on the host. Keep the full fragment containing the invite key.
function hideQR(){
 $('qrPanel').hidden=true;$('qrButton').setAttribute('aria-expanded','false')
}
function setInvite(url){
 hideQR();
 $('url').value=url;$('copy').disabled=!url;$('renew').hidden=!url;
 $('qrInvite').hidden=!url;
 const canvas=$('qrCode');
 canvas.width=canvas.height=0
}
function showQR(){
 const url=$('url').value,canvas=$('qrCode');
 if(!url||$('invite').hidden)return;
 if(!canvas.width){
  const code=qrcode(0,'M');
  code.addData(url,'Byte');code.make();
  const n=code.getModuleCount(),unit=Math.max(1,Math.floor(246/(n+8)));
  canvas.width=canvas.height=(n+8)*unit;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='black';
  for(let row=0;row<n;row++)for(let col=0;col<n;col++){
   if(code.isDark(row,col))ctx.fillRect((col+4)*unit,(row+4)*unit,unit,unit)
  }
 }
 $('qrPanel').hidden=false;$('qrButton').setAttribute('aria-expanded','true')
}
$('qrButton').onmouseenter=showQR;
$('qrButton').onmouseleave=$('qrButton').onblur=hideQR;
$('qrButton').onfocus=e=>{if(e.target.matches(':focus-visible'))showQR()};
$('qrButton').onclick=showQR;
window.addEventListener('blur',hideQR);
window.addEventListener('keydown',e=>{if(e.key==='Escape')hideQR()});
function peerOff(){
 sessionOpen=false;closePeer();clearChecks();
 showMeter(null);sentAt.clear();clearInterval(timer);
 $('diagnostics').hidden=true;$('diagnostics').open=false;
 $('actions').hidden=$('ask').hidden=true;$('invite').hidden=false;$('stats').textContent='本机预览'
}
function stop(reason=''){
 ++seq;$('routes').hidden=true;$('detail').textContent='';peerOff();stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;
 run('stop');$('setup').hidden=false;$('live').hidden=true;$('create').disabled=false;
 $('copy').textContent='复制链接';setInvite('');state('准备就绪');say(reason)
}
$('stop').onclick=()=>stop('共享已停止，原邀请链接已关闭。');
$('create').onclick=async()=>{
 let id=$('source').value;if(!id)return say('请先选择游戏窗口。');
 selectProfile('1440-120');$('liveQuality').disabled=true;
 const n=++seq;
 {
  $('create').disabled=true;
  try{
   await savedAuth;
   if(!hasToken){
    if(!$('cpToken').value.trim()){$('cpToken').focus();return say('首次使用请在 cpolar 官网登录并粘贴 Authtoken。')}
    await run('polarSave',$('cpToken').value);
    $('cpToken').value='';hasToken=true;updateSettings()
   }
  }catch(e){return say(err(e))}
  finally{$('create').disabled=false}
  if(seq!==n)return
 }
 $('create').disabled=true;say('');state('准备共享');$('title').textContent=$('source').selectedOptions[0].text;
 $('invite').hidden=false;$('renew').hidden=true;$('setup').hidden=true;$('live').hidden=false;
 try{
  await run('select',id);if(seq!==n)return;
  const h=1440,f=maxFps;
  const s=await navigator.mediaDevices.getDisplayMedia({audio:false,video:{width:{ideal:Math.round(h*16/9)},height:{ideal:h},frameRate:{ideal:f,max:f}}});
  if(n!==seq){s.getTracks().forEach(t=>t.stop());return}
  stream=s;const track=s.getVideoTracks()[0];track.contentHint='motion';
  track.onended=()=>{if(n===seq)stop('共享窗口已关闭。')};
  await track.applyConstraints(captureLimits(height,targetFps));
  if(n!==seq)return;video.srcObject=s;$('liveQuality').disabled=false;
  state('正在建立公网入口…');
  const url=await run('open');if(n!==seq)return;
  setInvite(url);
  state('等待朋友加入')
  }catch(e){if(n===seq)stop('创建失败。'+err(e))}
};
$('renew').onclick=()=>{
 if(!stream||$('invite').hidden)return;
 stop();$('create').click()
};
$('copy').onclick=async()=>{
 const id=seq;await run('copy');if(id!==seq)return;
 $('copy').textContent='已复制';setTimeout(()=>{if(id===seq)$('copy').textContent='复制链接'},1600)
};
$('reject').onclick=()=>run('accept',false);
let attemptIndex=0,round=0,retryTimer,retryCount=0,linked=false,sessionOpen=false;
let autoWait;
function closePeer(){
 clearTimeout(checkTimer);clearTimeout(autoWait);clearTimeout(retryTimer);round++;linked=false;
 const old=pc;pc=null;pipe=pulse=null;old?.close();
 paced?.close();paced=null;pending=[];serial=Promise.resolve()
}
function scheduleRetry(){
 if(!sessionOpen||linked||retryCount>=3)return;
 clearTimeout(retryTimer);
 const id=round;
 retryTimer=setTimeout(()=>{
  if(!sessionOpen||id!==round||linked)return;
  retryCount++;beginPeer()
 },[1500,6000,20000][retryCount])
}
function failedPeer(id){
 if(!sessionOpen||id!==round)return;
 post('netStats',{event:'failed',round:id,answered:!!pc?.remoteDescription});
 closePeer();clearInterval(timer);showMeter(null);
 post('ready',false);post('ink',{k:'cancel'});$('actions').hidden=true;
 if(retryCount>=3){
  state('直连失败');say('请双方检查网络，朋友可重新申请加入。');
  post('signal',{type:'exhausted'});return
 }
 state('正在重试直连…');scheduleRetry()
}
function promote(id){
 if(!sessionOpen||id!==round||linked||!pc||pipe?.readyState!=='open')return;
 post('netStats',{event:'linked',round:id});
 linked=true;clearChecks();clearTimeout(autoWait);clearTimeout(retryTimer);retryCount=0;
 post('ready',true);$('actions').hidden=false;
 state('共享中 · 2 人');$('detail').textContent='';startMeter('WebRTC')
}
$('approve').onclick=async()=>{
 $('ask').hidden=true;state('正在连接…');
 const n=seq,epoch=round;
 try{
  if(!await run('accept',$('code').textContent)||n!==seq||epoch!==round||!stream)return;
  sessionOpen=true;attemptIndex=retryCount=0;$('diagnostics').hidden=false;beginPeer()
 }catch(e){if(n===seq)say(err(e))}
};
async function beginPeer(){
 if(!sessionOpen||!stream?.active)return;
 closePeer();
 const id=round;
 resetReport();resetPacing();
 state('正在连接…');
 try{
  post('netStats',{event:'try',round:id});
  const urls=attemptIndex++%2===0
   ?['stun:stun.miwifi.com:3478','stun:stun.hitv.com:3478','stun:stun.douyucdn.cn:18000']
   :['stun:stun.miwifi.com:3478','stun:stun.cloudflare.com:3478','stun:stun.l.google.com:19302'];
  const attemptServers=[{urls}];
  const p=pc=new RTCPeerConnection({iceServers:attemptServers,bundlePolicy:'max-bundle',iceCandidatePoolSize:1});
  watchChecks(p);
  autoWait=setTimeout(()=>{if(id===round&&!linked)failedPeer(id)},18000);
  // Publish the description first, including when ICE events arrive during setLocalDescription.
  const early=[];let offered=false;
  p.onicecandidate=e=>{
   if(!e.candidate||pc!==p)return;
   const ice=e.candidate.toJSON();trackPath(0,ice);
   const msg={type:'ice',ice,round:id};
   if(offered)post('signal',msg);else early.push(msg)
  };
  p.onconnectionstatechange=()=>{
   if(pc!==p)return;
   if(p.connectionState==='failed'){failedPeer(id);return}
   if(!linked)return;
   if(p.connectionState==='disconnected'){
    state('网络波动，正在重连…');
    clearTimeout(autoWait);autoWait=setTimeout(()=>{if(pc===p&&p.connectionState!=='connected')failedPeer(id)},4500)
   }
   if(p.connectionState==='connected'){clearTimeout(autoWait);state('共享中 · 2 人')}
  };
  const ch=pipe=p.createDataChannel('pen',{ordered:true});
  ch.onclose=()=>{if(pc===p)failedPeer(id)};
  const meterChannel=pulse=p.createDataChannel('latency',{ordered:false,maxRetransmits:0});
  meterChannel.onmessage=e=>{
   if(pc!==p||typeof e.data!=='string'||e.data.length>160)return;
   try{const m=JSON.parse(e.data);if(m.k==='meterAck')ackMeter(m)}catch{}
  };
  let t=0,total=0;
  ch.onmessage=e=>{
   if(p!==pc||typeof e.data!=='string'||e.data.length>16000)return;
   if(performance.now()-t>1000){t=performance.now();total=0}
   if(++total>1000)return;
   try{
    const m=JSON.parse(e.data);
    if(m.k==='firstFrame'){if(!linked){promote(id);friendState(!!m.frozen,false)}return}
    annotation(m)
   }catch{}
  };
  const source=stream.getVideoTracks()[0];
  let tx;
  const fallback=()=>{if(pc===p){paced=null;say('当前环境无法固定送帧，已改用原始采集流。');tx?.sender.replaceTrack(source).catch(()=>failedPeer(id))}};
  try{paced=fixedVideo(source,targetFps,fallback,()=>p.connectionState==='connected')}catch{fallback()}
  const sendTrack=paced?.track||source;
  tx=p.addTransceiver(sendTrack,{direction:'sendonly',streams:[new MediaStream([sendTrack])],sendEncodings:[{maxBitrate:maxRate,maxFramerate:paced?senderLimit:targetFps}]});
  const params=tx.sender.getParameters();params.degradationPreference='maintain-resolution';
  await tx.sender.setParameters(params).catch(()=>{});if(pc!==p)return;
  const codecs=RTCRtpSender.getCapabilities('video').codecs;
  if(codecs.some(c=>c.mimeType==='video/H264'))tx.setCodecPreferences([...codecs].sort((a,b)=>Number(b.mimeType==='video/H264')-Number(a.mimeType==='video/H264')));
  const offer=await p.createOffer();if(pc!==p)return;
  await p.setLocalDescription(offer);if(p!==pc)return;
  trackDescription(0,p.localDescription);
  post('signal',{type:'offer',round:id,sdp:p.localDescription.toJSON(),servers:attemptServers});
  offered=true;for(const msg of early)post('signal',msg)
 }catch{failedPeer(id)}
}
let checkTimer;
function clearChecks(){
 clearTimeout(checkTimer);$('iceChecks').hidden=true;$('iceChecks').textContent=''
}
function showChecks(p,checks){
 if(!p||pc!==p||linked)return;
 post('netStats',{event:'hostIce',round,...checks,answered:!!p.remoteDescription,mappedHost:paths[0].has('srflx')||paths[0].has('prflx'),mappedGuest:paths[1].has('srflx')||paths[1].has('prflx')});
 if(!checks)return;
 const el=$('iceChecks');
 el.hidden=false;
 el.textContent='最近一次检查 · '+iceReport.line('房主',checks)+
  (iceReport.sameExit(p)?'。双方有相同的公网 IPv4 映射地址。':'')
}
// Only sample active negotiations.
function watchChecks(p){
 clearTimeout(checkTimer);
 async function sample(){
  if(p!==pc||linked)return;
  try{showChecks(p,iceReport.summarize(await p.getStats()))}catch{}
  if(p===pc&&!linked)checkTimer=setTimeout(sample,3000)
 }
 checkTimer=setTimeout(sample,3400)
}
function trackDescription(side,d){
 for(const candidate of d?.sdp?.match(/^a=candidate:.*$/gm)||[])trackPath(side,{candidate})
}
let paths=[new Set(),new Set()];
function resetReport(){paths=[new Set(),new Set()];$('detail').textContent='正在协商连接…';$('routes').hidden=false;reportPaths()}
function trackPath(side,c){const type=(c.candidate||'').match(/ typ (host|srflx|prflx)/)?.[1];if(type&&!paths[side].has(type)){paths[side].add(type);reportPaths()}}
function reportPaths(){
 $('routes').textContent=paths.map((types,i)=>(i?'朋友':'房主')+' · '+(types.size?[...types].map(t=>({host:'本地',srflx:'公网映射',prflx:'对端映射'})[t]).join(' / '):'等待地址')).join('　　')
}
function annotation(m){
 if(!linked)return;
 if(m?.k==='frozen'){friendState(m.value);return}
 if(m?.k==='refresh'){post('notice','board');return}
 if(m?.k==='solution'){
  if(validFill(m)){post('ink',m);post('notice','solution')}
  return
 }
 if(m?.k==='meterAck'){ackMeter(m);return}
 if(['start','move','points','end','clear','undo','cancel','reset','clearSolution'].includes(m?.k))post('ink',m)
}
window.addEventListener('online',()=>{if(sessionOpen&&!linked){retryCount=0;beginPeer()}});
// Reduce the video budget only on sustained sender backlog. Let WebRTC do
// its normal bandwidth estimation, preserving the selected frame clock.
let rateLimit=0,congested=0,clearTicks=0,adjusting=false;
function resetPacing(){rateLimit=maxRate;congested=clearTicks=0}
async function tuneSender(p,queueMs,actualKbps,estimate){
 if(!linked||p!==pc||adjusting||$('liveQuality').disabled||!Number.isFinite(queueMs)||actualKbps<100)return;
 congested=queueMs>32?congested+1:0;
 clearTicks=queueMs<13?clearTicks+1:0;
 let rate=rateLimit;
 if(congested>=2){
  rate=Math.max(650000,Math.round(Math.min(rate*.8,actualKbps*900,estimate>0?estimate*.88:Infinity)))
 }else if(clearTicks>=4&&rate<maxRate)rate=Math.min(maxRate,Math.ceil(rate*1.13+40000));
 if(rate===rateLimit)return;
 const sender=p.getSenders().find(s=>s.track?.kind==='video');
 if(!sender)return;
 const key=quality;
 adjusting=true;
 try{
  const params=sender.getParameters();
  params.encodings[0].maxBitrate=rate;
  await sender.setParameters(params);
  if(p===pc&&key===quality){rateLimit=rate;congested=clearTicks=0}
 }catch{}finally{adjusting=false}
}
async function measure(p){
 if(pc!==p)return;
 try{
  const stats=await p.getStats();if(pc!==p)return;
  const rows=Array.from(stats.values()),v=rows.find(s=>s.type==='outbound-rtp'&&s.kind==='video');
  const pair=stats.get(rows.find(s=>s.type==='transport')?.selectedCandidatePairId);
  const route=pair?'P2P 直连':'WebRTC';
  const types={host:'本地',srflx:'映射',prflx:'对端映射'};
  const local=stats.get(pair?.localCandidateId),remotePath=stats.get(pair?.remoteCandidateId);
  const network=pair?(types[local?.candidateType]||'未知')+' ↔ '+(types[remotePath?.candidateType]||'未知')+' · '+(local?.protocol||'').toUpperCase():null;
  const iceMs=Number.isFinite(pair?.currentRoundTripTime)?pair.currentRoundTripTime*1000:null;
  if(pair&&selectedPair!==pair.id){
   selectedPair=pair.id;
   const addr=local?.address||local?.ip||local?.relatedAddress;
   $('adapterPath').textContent='协商线路 · '+network;
   if(addr)run('activeAdapter',addr).then(name=>{
    if(pc===p&&selectedPair===pair.id&&name)$('adapterPath').textContent='本机网卡 · '+name+'　'+network
   }).catch(()=>{})
  }

  const remote=stats.get(v?.remoteId)||rows.find(s=>s.type==='remote-inbound-rtp'&&s.kind==='video');
  const old=previousVideo?.id===v?.id?previousVideo:null;
  const dt=v?.timestamp-old?.timestamp,frames=v?.framesEncoded-old?.framesEncoded;
  perf={route,network,iceMs,profile:height,target:targetFps,w:v?.frameWidth,h:v?.frameHeight,
   fps:dt>0?frames*1000/dt:v?.framesPerSecond,
   kb:dt>0?(v.bytesSent-old.bytesSent)*8/dt:null,
   enc:frames>0?(v.totalEncodeTime-old.totalEncodeTime)*1000/frames:null,
   loss:remote?.fractionLost==null?null:remote.fractionLost*100,
   jitter:remote?.jitter==null?null:remote.jitter*1000};
  const packets=v?.packetsSent-old?.packetsSent;
  const queueMs=packets>0?(v.totalPacketSendDelay-old.totalPacketSendDelay)*1000/packets:null;
  if(Number.isFinite(queueMs)){
   perf.queueMs=queueMs;
   tuneSender(p,queueMs,perf.kb,pair?.availableOutgoingBitrate);
   $('detail').textContent='发送排队 '+Math.round(queueMs)+' ms · 码率上限 '+(rateLimit/1e6).toFixed(2)+' Mbps'
  }
  previousVideo=v
 }catch{}
}
function control(m){
 if(m.k==='meter'&&pulse?.readyState==='open')pulse.send(JSON.stringify(m));
 else if(pipe?.readyState==='open')pipe.send(JSON.stringify(m));
}
$('clear').onclick=()=>{post('ink',{k:'reset'});control({k:'reset'})};
async function signal(m,p){
 if(!p||p!==pc||m.round!==round)return;
 if(m.type==='rtcTrouble'){failedPeer(m.round);return}
 if(m.type==='answer'&&m.sdp?.type==='answer'){
  await p.setRemoteDescription(m.sdp);
  if(p!==pc)return;
  trackDescription(1,p.remoteDescription);
  for(const ice of pending.splice(0))p.addIceCandidate(ice).catch(()=>{})
 }else if(m.type==='ice'){trackPath(1,m.ice);if(!p.remoteDescription){if(pending.length<100)pending.push(m.ice)}else p.addIceCandidate(m.ice).catch(()=>{})}
}
async function reportConnection(id){
 const p=pc,epoch=round;
 let sent=null,checks=null;
 if(p)try{
  const stats=await p.getStats();
  checks=iceReport.summarize(stats);
  sent=Array.from(stats.values()).find(v=>v.type==='outbound-rtp'&&v.kind==='video')?.framesEncoded
 }catch{}
 if(!stream||!sessionOpen)return;
 const changed=pc!==p||epoch!==round;
 if(!changed)showChecks(p,checks);
 // Report milestones only. No addresses, credentials or screen contents.
 post('signal',{type:'diagnosis',id,changed,round:epoch,checks,sameExit:iceReport.sameExit(p),capturing:stream.active&&video.videoWidth>0,
  answer:!!p?.remoteDescription,local:paths[0].size>0,remote:paths[1].size>0,
  mapped:paths.map(set=>set.has('srflx')||set.has('prflx')),
  sent:sent>0})
}
desk.on((k,v)=>{
 if(k==='diagnose')reportConnection(v);

 if(k==='join'){hideQR();$('copy').textContent='复制链接';say('');state('等待你确认');$('code').textContent=v;$('invite').hidden=true;$('ask').hidden=false}
 if(k==='left'){$('routes').hidden=true;$('detail').textContent='';peerOff();state('等待朋友加入')}
 if(k==='lost')stop('窗口已关闭，或画板已退出。');
 if(k==='preparing')state(v);
 if(k==='offline'){stop('公网入口已断开，请重新建房。')}
 if(k==='signal'){
  const p=pc;
  serial=serial.then(()=>signal(v,p)).catch(()=>{if(p&&p===pc&&v.round===round)failedPeer(round)})
 }
 if(k==='keys')$('keys').textContent=v?'Alt + Shift + C':'快捷键已被占用';
 if(k==='key'&&linked)$('clear').click()
});

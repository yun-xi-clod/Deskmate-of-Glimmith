// Reveal a button on timeout. Send nothing until the guest clicks it.
function createDiagnostics(){
 const panel=$('checkPanel'),button=$('checkDirect'),result=$('checkResult');
 let phase='',timer,run=null,serial=0;
 function reset(){
  phase='';clearTimeout(timer);
  if(run){clearTimeout(run.timeout);run.socket?.close();run=null}
  panel.hidden=button.hidden=result.hidden=$('joinAfter').hidden=true;
  result.textContent='';button.disabled=false;button.textContent='测试连接'
 }
 function arm(next){
  if(phase===next)return;
  if(next==='closed'&&phase&&!run){phase=next;return}
  reset();phase=next;
  timer=setTimeout(()=>{panel.hidden=button.hidden=false},8000)
 }
 function finish(check,message){
  if(check!==run)return;
  run=null;clearTimeout(check.timeout);check.socket?.close();
  panel.dataset.state='done';result.textContent=message;
  button.textContent='重新测试';
  setTimeout(()=>{if(serial===check.id&&!run)button.disabled=false},Math.max(0,550-(performance.now()-check.start)))
 }
 function reach(check){
  const socket=check.socket=new WebSocket(socketURL());
  socket.onopen=()=>{if(check===run)socket.send(JSON.stringify({type:'reach',key:inviteKey}))};
  socket.onmessage=event=>{
   if(JSON.parse(event.data).type==='reached')finish(check,'房间入口正常，邀请有效。\n原连接未建立或已中断，请重新连接并核对四位数字。')
  };
  socket.onclose=e=>finish(check,e.code===4003?'邀请已失效。请房主重新复制链接。':'房间入口未连通。请确认房间仍在共享，或让房主换链接。')
 }
 async function receive(m){
  const check=run;
  if(!check||m.id!==check.id)return;
  if(m.type==='reached'){check.rtt=Math.round(performance.now()-check.start);return}
  const peer=pc;
  let videoStats,checks=null;
  if(peer)try{
   const stats=await peer.getStats(),rows=Array.from(stats.values());
   videoStats=rows.find(s=>s.type==='inbound-rtp'&&s.kind==='video');
   checks=iceReport.summarize(stats)
  }catch{}
  if(check!==run)return;
  const lines=['房间入口已连通 · 房主已响应'+(check.rtt!=null?' · 信令往返 '+check.rtt+' ms':'')];
  const report=msg=>finish(check,lines.concat(msg).join('\n'));
  if(!m.capturing)return report('房主端还没有采集到画面。请让房主检查游戏窗口是否最小化或已关闭。');
  if(m.changed||peer!==pc)return report('正在重试直连，请稍后再测。');
  if(progress.offer&&m.round!=null&&m.round!==rtcRound)return report('本轮直连已经结束，请等待重试后再测。');
  if(!progress.offer)return report('房主已允许加入，但本页还没收到连接参数。请房主查看连接详情。');
  if(progress.failed==='browser')return report('浏览器未能启动 WebRTC。可换用新版 Edge / Chrome。');
  if(!progress.answer||!m.answer)return report(progress.answer?'本页已发送应答，房主尚未确认。请检查信令连接。':'浏览器没有完成画面协商。请重新连接。');
  lines.push('双方已完成连接参数交换');
  const ice=peer?.iceConnectionState;
  if(!['connected','completed'].includes(ice)){
   const help='请确认双方的 IPv6 连接正常，或换网络后重试。';
   if(!m.local||!m.remote){
    const who=!m.local&&!m.remote?'双方':!m.local?'房主端':'同桌端';
    return report(who+'尚无可用连接地址。'+help)
   }
   if(progress.failed==='ice')return report('浏览器未能处理对端连接地址。'+help);
   if(m.mapped?.length===2){
    const missing=['房主','同桌'].filter((_,i)=>!m.mapped[i]);
    lines.push(missing.length?missing.join('和')+'暂未取得公网映射，仍可能通过 IPv6 连接。':'双方均有公网映射，但尚未打通。')
   }
   lines.push(iceReport.line('房主',m.checks),iceReport.line('同桌',checks),iceReport.hint(m.checks,checks));
   if(m.sameExit)lines.push('双方有相同的公网 IPv4 映射，请检查网络是否隔离了设备。');
   return report(help)
  }
  lines.push('直连线路已连通');
  if(peer.connectionState!=='connected')return report('连接握手尚未完成。请稍后再测。');
  if(!playing){
   if(videoStats?.framesDecoded>0)return report('视频已解码，浏览器尚未播放。请允许此页播放视频，或换用新版 Edge / Chrome。');
   if(videoStats?.bytesReceived>0)return report('已收到视频数据，但尚未解码出首帧。请房主降低画质，或尝试更换浏览器。');
   return report(m.sent?'房主已经编码画面，但本页还未收到视频数据。请检查网络。':'房主的视频编码尚未出帧。请检查房主预览或降低共享画质。')
  }
  report('画面已就绪，标注通道尚未打开。可重新连接。')
 }
 button.onclick=()=>{
  if(!phase||run||button.hidden)return;
  const check=run={id:++serial,start:performance.now()};
  button.disabled=true;result.hidden=false;panel.dataset.state='testing';
  result.textContent='正在检查房间入口和本次连接…';
  check.timeout=setTimeout(()=>finish(check,check.rtt==null?
   '房间信令未响应。请检查网络和房间状态，必要时请房主换链接。':
   '房间入口已连通，但房主程序未响应。请让房主检查共享窗口。'),4000);
  try{
   if(phase==='media'&&ws?.readyState===1)signal({type:'diagnose',id:check.id});
   else reach(check)
  }catch{finish(check,'浏览器未能打开房间连接，请检查网络或尝试更换浏览器。')}
 };
 return {reset,arm,receive}
}

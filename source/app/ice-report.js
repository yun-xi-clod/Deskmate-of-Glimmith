// Only aggregate the ICE checks already performed by the browser. Never send addresses.
const iceReport=(()=>{
 function summarize(stats){
  const pairs=Array.from(stats.values()).filter(p=>p.type==='candidate-pair');
  if(!pairs.length)return null;
  const has=(p,k)=>Number.isFinite(p[k])&&p[k]>=0;
  const sum=k=>pairs.every(p=>has(p,k))?pairs.reduce((n,p)=>n+p[k],0):null;
  const attempted=pairs.filter(p=>p.requestsSent>0);
  const types=p=>[p.localCandidateId,p.remoteCandidateId].map(id=>stats.get(id)?.candidateType);
  const known=attempted.every(p=>types(p).every(Boolean));
  const tries=sum('requestsSent')===null?null:attempted.length;
  const count=f=>known&&tries!==null?attempted.filter(p=>f(types(p))).length:null;
  return {tries,hosts:count(t=>t.every(v=>v==='host')),
   sent:sum('requestsSent'),incoming:sum('requestsReceived'),answers:sum('responsesReceived'),
   ok:pairs.some(p=>p.state==='succeeded')}
 }
 function line(who,s){
  if(!s)return who+'暂无配对统计';
  const n=v=>Number.isSafeInteger(v)&&v>=0?v:'—';
  const types=[s.hosts!=null?'本地地址组合 '+n(s.hosts):''].filter(Boolean);
  return who+'尝试 '+n(s.tries)+' 组'+(types.length?'（'+types.join('，')+'）':'')+' · 发请求 '+n(s.sent)+' 次 · 收请求 '+n(s.incoming)+' 次 · 收回应 '+n(s.answers)+' 次'
 }
 function hint(a,b){
  if(!a||!b)return '部分统计暂不可用，请稍后再测。';
  if(a.ok||b.ok)return '已有地址配对通过检查，正在等待线路选定或握手完成。';
  if(a.answers>0||b.answers>0)return '已有检查收到回应，尚未选定可用线路。';
  if(a.incoming>0||b.incoming>0)return '已收到对端请求，尚未确认双向连通。';
  if(a.sent===0||b.sent===0)return '至少一端尚未发出检查，请稍后再测。';
  if([a,b].every(v=>v.sent>0&&v.incoming===0&&v.answers===0))
   return '双方都已发出检查，均未收到对端请求或回应。';
  return '部分统计不完整，暂时无法判断是否双向连通。'
 }
 function sameExit(pc){
  const values=d=>new Set(Array.from((d?.sdp||'').matchAll(/^a=candidate:\S+ \d+ udp \d+ ((?:\d+\.){3}\d+) \d+ typ srflx\b/gim),m=>m[1]));
  const local=values(pc?.localDescription);
  return [...values(pc?.remoteDescription)].some(ip=>local.has(ip))
 }
 return {summarize,line,hint,sameExit}
})();

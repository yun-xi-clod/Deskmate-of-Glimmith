const http=require('node:http'), crypto=require('node:crypto'), fs=require('node:fs'), path=require('node:path');
const {WebSocketServer,WebSocket}=require('ws');
function entryOrigin(value){
 try{
  const u=new URL(value);
  if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.pathname==='/'&&!u.search&&!u.hash&&
    /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(u.hostname)&&!u.hostname.endsWith('.local')&&!u.hostname.endsWith('.localhost'))return u.origin
 }catch{}
 throw Error('请填写可信隧道提供的 HTTPS 根地址，不要带端口、路径、账号或参数。')
}
// Verify that the public WSS route ends in this room. The probe never receives the invite key.
function verifyEntry(origin,proof,signal,Client=WebSocket){
 return new Promise((resolve,reject)=>{
  const socket=new Client('wss://'+new URL(origin).host+'/connect',{origin,handshakeTimeout:8000,maxPayload:1024,perMessageDeflate:false});
  let done=false;
  const finish=message=>{
   if(done)return;
   done=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);
   socket.terminate();message?reject(Error(message)):resolve()
  };
  const cancel=()=>finish('已取消');
  const timer=setTimeout(()=>finish('cpolar 入口等待超时。请确认隧道指向本机 本机 并支持 WebSocket。'),11000);
  socket.on('error',e=>finish(e.code==='ENOTFOUND'||e.code==='EAI_AGAIN'?'cpolar 入口域名无法解析，请检查地址是否已更换。':'无法建立cpolar 入口的安全 WebSocket。请检查 HTTPS 地址、隧道状态及本地端口。'));
  socket.on('close',()=>finish('cpolar 入口在验证时断开，请检查 WebSocket 转发。'));
  socket.on('open',()=>socket.send(JSON.stringify({type:'verifyEntry'})));
  socket.on('message',data=>finish(data.toString()===proof?'':'cpolar 入口未指向当前房间，请重新核对隧道。'));
  signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel()
 })
}
const {Cpolar}=require('./cpolar');
function guestPage(){
  const load=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
  const guest=load('viewer.html')
   .replace(/<link rel="stylesheet" href="\/([\w-]+\.css)">/g,(_,name)=>'<style>'+load(name)+'</style>')
   .replace(/<script src="\/([\w-]+\.js)"><\/script>/g,(_,name)=>'<script nonce="__NONCE__">'+load(name)+'</script>');
  return guest;
}
class Room{
 constructor(report){this.report=report;this.key=crypto.randomBytes(24).toString('base64url');this.done=false}
 async start(token){
  const proof=crypto.randomUUID();
  const guest=guestPage();
  const server=this.server=http.createServer((req,res)=>{
   res.setHeader('Cache-Control','no-store');
   res.setHeader('X-Content-Type-Options','nosniff');
   res.setHeader('Referrer-Policy','no-referrer');
   res.setHeader('Permissions-Policy','camera=(), microphone=(), display-capture=()');
   if(req.method!=='GET'||req.url!=='/'){res.writeHead(404);return res.end()}
   const nonce=crypto.randomBytes(18).toString('base64');
   res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"'; connect-src 'self' wss: ws:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'");
   res.setHeader('Content-Type','text/html; charset=utf-8');
   res.end(guest.replaceAll('__NONCE__',nonce))
  });
  server.maxConnections=40;
  const wss=this.wss=new WebSocketServer({server,path:'/connect',maxPayload:65536,perMessageDeflate:false});
  wss.on('connection',(ws,req)=>{
   ws.on('error',()=>{});
   if(!this.origin||req.headers.origin!==this.origin||this.done)return ws.close(4000);
   ws._socket?.setNoDelay(true);
   let auth=false,alive=true,count=0,tick=Date.now();
   const deadline=setTimeout(()=>ws.close(4003),8000);
   const ping=setInterval(()=>{count=0;if(!alive)return ws.terminate();alive=false;ws.ping()},15000);
   ws.on('pong',()=>alive=true);
   ws.on('close',()=>{
    clearTimeout(deadline);clearInterval(ping);clearInterval(ws.clock);
    if(this.peer===ws){this.log?.add('left');this.peer=null;this.allowed=false;this.report('left')}
   });
   ws.on('message',(buf,binary)=>{
    if(Date.now()-tick>1000){tick=Date.now();count=0}
    if(binary||++count>100||this.done)return ws.close(4000);
    let m;try{m=JSON.parse(buf.toString())}catch{return ws.close(4000)}
    if(!m||typeof m!=='object')return ws.close(4000);
    if(!auth){
     if(m.type==='verifyEntry'){ws.send(proof);return ws.close(1000)}
     // A failed join may have no open signaling socket. This check never takes a seat.
     if(m.type==='reach'){
      if(m.key!==this.key)return ws.close(4003);
      ws.send(JSON.stringify({type:'reached'}));return ws.close(1000)
     }
     if(m.type!=='join'||m.key!==this.key)return ws.close(4003);
     if(this.peer)return ws.close(4004);
     clearTimeout(deadline);auth=true;this.peer=ws;this.allowed=false;
     const code=this.pendingCode=String(crypto.randomInt(1000,10000));
     this.send({type:'wait',code});this.log?.add('join');this.report('join',code);return
    }
    if(this.peer===ws&&this.allowed&&m.type==='echo'&&m.id===ws.probe&&ws.began){
     this.log?.add('signal',{signalMs:performance.now()-ws.began});ws.began=0;return
    }
    if(this.peer===ws&&this.allowed&&m.type==='health'&&m.kind==='ice'){
     if(ws.lastIce&&Date.now()-ws.lastIce<400)return;
     ws.lastIce=Date.now();
     this.log?.add('guestIce',{round:m.round,tries:m.tries,sent:m.sent,incoming:m.incoming,answers:m.answers,ok:m.ok});
     return
    }
    if(this.peer===ws&&this.allowed&&m.type==='diagnose'&&Number.isSafeInteger(m.id)){
     if(ws.lastCheck&&Date.now()-ws.lastCheck<500)return;
     ws.lastCheck=Date.now();
     this.send({type:'reached',id:m.id});
     this.report('diagnose',m.id);return
    }
    if(this.peer===ws&&this.allowed&&(m.type==='answer'||m.type==='ice'||m.type==='rtcTrouble'))this.report('signal',m)
   })
  });
  await new Promise((ok,bad)=>{server.once('error',bad);server.listen(0,'127.0.0.1',ok)});
  if(this.done){server.close();throw Error('已取消')}
   const tunnel=this.tunnel=new Cpolar(this.report);
   this.origin=await tunnel.start(server.address().port,token,async(url,signal)=>{
    const origin=entryOrigin(url);
    this.origin=origin;
    try{await verifyEntry(origin,proof,signal)}
    catch(e){if(this.origin===origin)this.origin=null;throw e}
   });
   if(this.done)throw Error('已取消');
   return this.origin+'/#'+this.key
 }
 send(m){if(this.peer?.readyState===1)this.peer.send(JSON.stringify(m))}
 accept(code){if(!this.peer)return false;if(!code){this.peer.close(4001);return false}if(code!==this.pendingCode||this.allowed)return false;this.allowed=true;this.log?.add('accept');this.send({type:'accepted'});
  const ws=this.peer;
  ws.probe=0;
  const probe=()=>{
   if(ws!==this.peer||ws.readyState!==1)return;
   if(ws.began)this.log?.add('signal');
   ws.began=performance.now();this.send({type:'probe',id:++ws.probe})
  };
  if(this.log){probe();ws.clock=setInterval(probe,5000)}
  return true
 }
 close(){
  this.done=true;
  this.tunnel?.close();
  if(this.wss){for(const client of this.wss.clients)client.terminate();this.wss.close()}
  if(this.server){this.server.close();this.server.closeAllConnections()}
 }
}
module.exports={Room,guestPage,entryOrigin,verifyEntry};

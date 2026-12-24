'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const checksum='ae4a871c33f8cd3a6ad118247b6205219b2008425d018f56cb9feec8aca90cea';
function tokenValue(text){
 const value=String(text||'').trim().replace(/^(?:cpolar(?:\.exe)?\s+)?authtoken\s+/i,'');
 if(!/^[A-Za-z0-9._~+\/=-]{12,512}$/.test(value))throw Error('请从 cpolar 后台的「验证」复制 Authtoken。');
 return value
}
function tokenStore(dir,safe){
 const file=path.join(dir,'cpolar-token.bin');
 return {
  read(){
   try{return tokenValue(safe.decryptString(fs.readFileSync(file)))}catch{return ''}
  },
  save(text){
   const value=tokenValue(text);
   if(!safe.isEncryptionAvailable())throw Error('Windows 加密服务不可用，未保存令牌。');
   const tmp=file+'.'+crypto.randomUUID();
   try{
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(tmp,safe.encryptString(value),{flag:'wx',mode:0o600});fs.renameSync(tmp,file)
   }catch{throw Error('无法加密保存 cpolar 令牌。')}
   finally{try{fs.unlinkSync(tmp)}catch{}}
  },
  forget(){try{fs.rmSync(file,{force:true})}catch{throw Error('清除令牌失败，请检查文件权限。')}}
 }
}
// cpolar rereads the same YAML path when it starts each named tunnel.
// Each open gets its own instance and a fresh client PID check.
function configPipe(){
 const k=require('koffi').load('kernel32.dll');
 const create=k.func('intptr_t CreateNamedPipeW(str16, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, void *)');
 const connect=k.func('int ConnectNamedPipe(intptr_t, void *)');
 const owner=k.func('int GetNamedPipeClientProcessId(intptr_t, void *)');
 const write=k.func('int WriteFile(intptr_t, void *, uint32_t, void *, void *)');
 const release=k.func('int CloseHandle(intptr_t)');
 const name='\\\\.\\pipe\\tongzhuo-'+crypto.randomUUID()+'.yml';
 // OUTBOUND + FIRST_PIPE_INSTANCE; NOWAIT + REJECT_REMOTE_CLIENTS.
 let handle=create(name,0x80002,9,2,4096,4096,0,null);
 if(Number(handle)===-1)throw Error('Windows 无法建立 cpolar 临时配置通道。');
 let timer,closed=false,reads=0;
 const close=()=>{clearInterval(timer);if(!closed){closed=true;if(Number(handle)!==-1)release(handle)}};
 function send(pid,data,failed){
  const id=Buffer.alloc(4);
  const due=Date.now()+10000;
  timer=setInterval(()=>{
   if(closed||reads>=8)return;
   connect(handle,null);
   if(!owner(handle,id)||!id.readUInt32LE()){
    if(!reads&&Date.now()>due){close();failed()}return
   }
   if(id.readUInt32LE()!==pid){close();failed();return}
   // Have the next instance listening before EOF lets the client reopen.
   const current=handle;
   handle=create(name,2,9,2,4096,4096,0,null);
   if(Number(handle)===-1){release(current);close();failed();return}
   const bytes=Buffer.from(data),written=Buffer.alloc(4);
   const ok=write(current,bytes,bytes.length,written,null)&&written.readUInt32LE()===bytes.length;
   bytes.fill(0);release(current);
   if(!ok){close();failed();return}
   if(++reads>=8)close()
  },10)
 }
 return {name,send,close,get reads(){return reads}}
}
function links(line){
 const found=[];
 for(const m of line.replace(/\\\//g,'/').matchAll(/https:\/\/([a-z0-9][a-z0-9.-]*\.[a-z]{2,})(?=[/\s"'\\,)\]}]|$)/ig)){
  const host=m[1].toLowerCase();
  if(!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(host)||/^(?:www|api|dashboard|console|docs)\./.test(host))continue;
  if(/\.cpolar\.[a-z.]+$/.test(host)||/\b(?:url|public_url|forwarding|tunnel|https_url)\b|转发地址/i.test(line))found.push('https://'+host)
 }
 return found
}
function problem(line){
 if(/invalid.{0,20}(?:token|credential)|auth(?:entication|orization)? failed|token.{0,24}(?:invalid|expired|not valid)|登录失败|认证失败|令牌无效|未认证/i.test(line))return 'cpolar 认证失败，请核对账号状态和 Authtoken。';
 if(/too many|limit exceeded|maximum number|already online|隧道数量|超出限制|超出.*配额|已达到上限/i.test(line))return 'cpolar 连接数或隧道额度已满，请在官方后台核对在线隧道。';
 if(/实名|real.name verification/i.test(line))return '请在 cpolar 官网完成账号要求的验证。';
 if(/failed to read config/i.test(line))return 'cpolar 读取本地配置通道失败。';
 if(/parsing configuration|unknown config file/i.test(line))return 'cpolar 无法解析房间配置。';
 return ''
}
function localPort(){
 return new Promise((resolve,reject)=>{
  const server=require('node:net').createServer();
  server.once('error',()=>reject(Error('无法分配 cpolar 本机状态端口。')));
  server.listen(0,'127.0.0.1',()=>{const port=server.address().port;server.close(()=>resolve(port))})
 })
}
function configuration(token,port,region,statusPort){
 return ['authtoken: '+JSON.stringify(token),'update: false','web_addr: 127.0.0.1:'+statusPort,
  'region: '+region,'tunnels:','  tongzhuo:','    proto: http','    addr: 127.0.0.1:'+port,
  '    bind_tls: true','    inspect: false','    region: '+region,''].join('\n')
}
class Cpolar {
 constructor(report,options={}){
  this.report=report;this.launch=options.launch||spawn;this.pipe=options.pipe||configPipe;
  this.binary=options.binary||path.join(process.resourcesPath,'cpolar.exe');
  this.timeout=options.timeout||26000;this.abort=new AbortController()
 }
 stopChild(){
  const child=this.child;this.child=null;
  this.channel?.close();this.channel=null;
  if(child&&child.exitCode===null&&!child.killed)child.kill()
 }
 close(){this.abort.abort();this.stopChild()}
 async start(port,token,verify){
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('无效的本地端口。');
  if(!token)throw Error('请先填写 cpolar 的 Authtoken。');
  token=tokenValue(token);
  if(this.launch===spawn){
   const digest=await fs.promises.readFile(this.binary).then(buf=>crypto.createHash('sha256').update(buf).digest('hex'),()=>'');
   if(checksum!==digest)throw Error('cpolar 组件校验失败，请重新解压同桌程序。')
  }
  let error;
  for(const region of ['cn_top','cn']){
   if(this.abort.signal.aborted)throw Error('已取消');
   this.report('preparing',region==='cn_top'?'cpolar · 申请国内网址…':'cpolar · 切换国内节点…');
   const statusPort=await localPort();
   if(this.abort.signal.aborted)throw Error('已取消');
   try{return await this.attempt(port,token,region,verify,statusPort)}
   catch(e){this.stopChild();if(!e.retry||this.abort.signal.aborted)throw e;error=e}
  }
  throw error
 }
 attempt(port,token,region,verify,statusPort){
  return new Promise((resolve,reject)=>{
   const channel=this.channel=this.pipe(),signal=this.abort.signal;
   const args=['start','-config='+channel.name,'-region='+region,'-inspect-addr=127.0.0.1:'+statusPort,'-dashboard=off','-daemon=off','-processMode=single','-log=stdout','-log-level=INFO','tongzhuo'];
   let p;
   try{p=this.child=this.launch(this.binary,args,{windowsHide:true,stdio:['ignore','pipe','pipe']})}
   catch{reject(Error('无法启动内置 cpolar。'));return}
   let done=false,online='',checking=false,seen=false,statusTimer;
   const queue=[],pending=new Set(),test=new AbortController();
   const cancel=()=>finish('已取消');
   const finish=(message,retry=false)=>{
    if(done)return;
    done=true;clearTimeout(timeout);clearTimeout(statusTimer);signal.removeEventListener('abort',cancel);channel.close();test.abort();
    if(message)reject(Object.assign(Error(message),{retry}));else resolve(online)
   };
   const timeout=setTimeout(()=>finish(seen?'cpolar 已分配地址，但未能验证 WebSocket 回连，请稍后重试。':'cpolar 未返回 HTTPS 地址，请检查网络、账号和节点可用性。',true),this.timeout);
   signal.addEventListener('abort',cancel,{once:true});
   if(p.pid)channel.send(p.pid,configuration(token,port,region,statusPort),()=>finish('cpolar 无法读取本次授权，请重新创建房间。'));
   const check=async()=>{
    if(checking||done)return;
    checking=true;
    while(queue.length&&!done){
     const url=queue.shift();
     seen=true;this.report('preparing','cpolar · 验证邀请链接…');
     for(let i=0;i<3&&!done;i++){
      try{
       await verify(url,test.signal);
       if(!done&&p===this.child){online=url;finish()}break
      }catch{if(!done)await new Promise(r=>setTimeout(r,600*(i+1)))}
     }
    }
    checking=false
   };
   const read=line=>{
    if(this.child!==p||done)return;
    const error=problem(line);if(error){finish(error);return}
    for(const url of links(line)){
     if(pending.has(url)||pending.size>=6)continue;
     pending.add(url);queue.push(url)
    }
    if(queue.length)check()
   };
   // Some client builds only display the URL in the local status interface.
   const poll=async()=>{
    if(done||checking)return;
    try{
     const resp=await fetch('http://127.0.0.1:'+statusPort+'/api/tunnels',{signal:AbortSignal.any([test.signal,AbortSignal.timeout(1000)]),redirect:'error'});
     if(resp.ok&&resp.headers.get('content-type')?.includes('json')){
      const body=await resp.json();
      if(Array.isArray(body?.tunnels))for(const t of body.tunnels){
       if(t.name==='tongzhuo'||String(t.config?.addr||'').endsWith(':'+port))read('public_url='+String(t.public_url||''))
      }
     }else await resp.body?.cancel()
    }catch{}
    if(!done&&!checking)statusTimer=setTimeout(poll,1200)
   };
   statusTimer=setTimeout(poll,1300);
   for(const stream of [p.stdout,p.stderr]){
    let buffer='';
    stream.setEncoding('utf8');
    stream.on('data',chunk=>{
     if(done)return;
     const lines=(buffer+chunk).split(/[\r\n]+/);buffer=lines.pop().slice(-4096);
     for(const line of lines)read(line)
    });
    stream.on('end',()=>read(buffer))
   }
   p.once('error',()=>finish('无法启动内置 cpolar，请检查程序文件。'));
   p.once('close',()=>{
    if(this.child!==p)return;
    if(!done)finish('cpolar 在申请网址时退出，请检查账号授权或连接状态。',true);
    else if(online&&!signal.aborted)this.report('offline')
   })
  })
 }
}
module.exports={Cpolar,configPipe,configuration,tokenStore,tokenValue,links,problem};

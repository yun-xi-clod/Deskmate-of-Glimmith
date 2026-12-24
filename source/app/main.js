const {app,BrowserWindow,safeStorage,shell,clipboard,desktopCapturer,ipcMain,globalShortcut,screen,session}=require('electron');
const path=require('path'),K=require('koffi'),{Room}=require('./room');
const {tokenStore}=require('./cpolar');
const {NetworkLog}=require('./network-log');
const logDir=()=>path.join(app.getPath('userData'),'network-logs');
const auth=()=>tokenStore(app.getPath('userData'),safeStorage);
const u=K.load('user32.dll'),dwm=K.load('dwmapi.dll');
const foreground=u.func('uint64_t GetForegroundWindow()'),iconic=u.func('int IsIconic(uint64_t)'),visible=u.func('int IsWindowVisible(uint64_t)'),valid=u.func('int IsWindow(uint64_t)'),getRect=u.func('int GetWindowRect(uint64_t, void *)'),frame=dwm.func('int DwmGetWindowAttribute(uint64_t, uint32_t, void *, uint32_t)');
const pid=u.func('uint32_t GetWindowThreadProcessId(uint64_t, void *)');
const pidBuffer=Buffer.alloc(4),boundsBuffer=Buffer.alloc(16);
function owner(h){return pid(h,pidBuffer)?pidBuffer.readUInt32LE():0}
let host,glass,room,chosen,watch,previous='',ready=false,generation=0;
const {desktopHud}=require('./desktop');
let hud;
app.setName('同桌油漆桶');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
const pref={preload:path.join(__dirname,'preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false};
function send(w,type,data){if(w&&!w.isDestroyed())w.webContents.send('event',type,data)}
function say(t,v){send(host,t,v)}
function windows(){return desktopCapturer.getSources({types:['window'],thumbnailSize:{width:0,height:0}})}
function anchor(){
 if(!glass||!chosen)return;
 const h=chosen.h;
 if(!valid(h)||owner(h)!==chosen.pid){say('lost');stop();return}
 if(!visible(h)||iconic(h)){if(glass.isVisible())glass.hide();return}
 // Track the source size even while the host is looking at the controls.
 // Only show the annotation layer when the shared window is in front.
 const show=ready&&foreground()===h;
 if(!show&&glass.isVisible())glass.hide();
 if(!ready)return;
 const buf=boundsBuffer;
 if(frame(h,9,buf,16)!==0&&!getRect(h,buf))return;
 const x=buf.readInt32LE(0),y=buf.readInt32LE(4),r=buf.readInt32LE(8),b=buf.readInt32LE(12);
 if(r<=x||b<=y)return;
 if(!previous||x!==previous.x||y!==previous.y||r!==previous.r||b!==previous.b){
  glass.setBounds(screen.screenToDipRect(null,{x,y,width:r-x,height:b-y}));previous={x,y,r,b};

 }
 if(show&&!glass.isVisible())glass.showInactive();

}
function stop(){
 generation++;hud?.close();hud=null;
 clearTimeout(watch);globalShortcut.unregisterAll();
 const old=room;room=null;old?.log?.close();old?.close();chosen=null;ready=false;previous='';
 if(glass&&!glass.isDestroyed())glass.destroy();glass=null
}
function protect(w){
 w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 w.webContents.on('will-navigate',e=>e.preventDefault());
 w.webContents.on('render-process-gone',()=>{stop();if(w===host)app.quit();else say('lost')})
}
async function start(id){
 stop();
 const generationId=generation;
 const source=(await windows()).find(x=>x.id===id&&x.id.startsWith('window:'));
 if(generationId!==generation)throw Error('已取消');
 if(!source)throw Error('窗口已关闭，请刷新后重新选择。');
 let h=Number(id.split(':')[1]);
 if(!valid(h)||iconic(h)||owner(h)===process.pid)throw Error('请先将游戏恢复到窗口或无边框模式。');
 chosen={h,source,pid:owner(h)};
 glass=new BrowserWindow({show:false,transparent:true,frame:false,focusable:false,skipTaskbar:true,hasShadow:false,resizable:false,enableLargerThanScreen:true,webPreferences:pref});
 protect(glass);glass.setIgnoreMouseEvents(true);glass.setAlwaysOnTop(true,'screen-saver');
 hud=desktopHud(pref);
 await Promise.all([glass.loadFile('overlay.html'),hud.load()]);
 if(generationId!==generation)throw Error('已取消');
 const poll=()=>{if(generation!==generationId)return;anchor();if(ready)hud?.hover();if(generation===generationId)watch=setTimeout(poll,ready?70:500)};
 poll()
}
function keys(){
 say('keys',globalShortcut.register('Alt+Shift+C',()=>say('key','clear')))
}
ipcMain.handle('action',async(e,k,v)=>{
 if(e.sender!==host?.webContents)throw Error('无权限');
 switch(k){
 case 'list':return (await windows()).filter(s=>s.name&&s.id.startsWith('window:')&&owner(Number(s.id.split(':')[1]))!==process.pid).map(s=>({id:s.id,name:s.name}));
 case 'polarStatus':return !!auth().read();
 case 'polarSave':auth().save(v);return true;
 case 'polarForget':auth().forget();return true;
 case 'polarPortal':return shell.openExternal('https://dashboard.cpolar.com/');
 case 'activeAdapter':{
   if(typeof v!=='string'||!v)return '';
   for(const [name,addrs] of Object.entries(require('node:os').networkInterfaces())){
    if(addrs.some(a=>a.address===v||a.address===v.replace(/^::ffff:/,'')))return name
   }
   return ''
 }
 case 'select':return start(v);
 case 'open':{
   if(!chosen)throw Error('请先选择窗口。');
   const r=room=new Room((t,m)=>{
    if(room!==r)return;
    if(t==='left'){ready=false;hud?.display(false);send(glass,'ink',{k:'reset'})}
    say(t,m)
   });
   r.log=new NetworkLog(logDir(),'cpolar');
   try{const url=await r.start(auth().read());if(r!==room)throw Error('已取消');r.log.add('ready');keys();return url}
   catch(err){r.log.add('error');if(r===room)stop();throw err}
 }
 case 'copy':if(room)clipboard.writeText(room.origin+'/#'+room.key);break;
 case 'accept':return room?.accept(v);
 case 'stop':stop();break
 }
});
const notices=new Map([
 ['freeze','对方已冻结画面。'],['live','对方已恢复实时画面。'],
 ['board','对方已更新棋盘。'],['solution','对方已发送解法。']
]);
ipcMain.on('post',(e,k,m)=>{
 if(hud?.receive(e,k,m))return;
 if(e.sender!==host?.webContents||!room)return;
 if(!room.allowed)return;
 if(k==='netStats'){
  room.log?.add(m.event,m);return
 }
 if(k==='meter'||k==='frozen')hud?.update(k,m);
 if(ready&&k==='notice'&&notices.has(m))hud?.alert(notices.get(m));
 if(k==='signal')room.send(m);
 if(k==='ink')send(glass,'ink',m);
 if(k==='ready'){ready=m;anchor();hud?.display(ready)}
});
app.whenReady().then(async()=>{
 session.defaultSession.setDisplayMediaRequestHandler((req,cb)=>{
   if(chosen&&req.frame===host.webContents.mainFrame&&req.videoRequested&&owner(chosen.h)===chosen.pid)cb({video:chosen.source});else cb({})
 });
 host=new BrowserWindow({title:'同桌 · 双人解谜',icon:path.join(__dirname,'icon.ico'),width:800,height:620,minWidth:650,minHeight:565,show:false,autoHideMenuBar:true,backgroundColor:'#151816',webPreferences:pref});
 protect(host);host.setMenu(null);host.on('closed',()=>{stop();app.quit()});
 await host.loadFile('host.html');host.show();
});
app.on('before-quit',stop);

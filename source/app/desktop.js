'use strict';
const {BrowserWindow,screen}=require('electron');

// These windows are independent of the game-sized, click-through ink layer.
function desktopHud(webPreferences){
 const area=()=>screen.getPrimaryDisplay().workArea;
 function floating(width,height,x,y){
  const w=new BrowserWindow({x,y,width,height,webPreferences,show:false,transparent:true,frame:false,
   focusable:false,skipTaskbar:true,hasShadow:false,resizable:false,maximizable:false,minimizable:false,fullscreenable:false});
  w.setAlwaysOnTop(true,'screen-saver');
  w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  w.webContents.on('will-navigate',e=>e.preventDefault());
  return w
 }
 const a=area(),panel=floating(224,92,a.x+a.width-240,a.y+16);
 const alerts=floating(380,112,a.x+Math.round((a.width-380)/2),a.y+14);
 alerts.setIgnoreMouseEvents(true);
 let mini=false,locked=false,pinned=true,hit,ignoring=false,expiry,active=false;
 function send(w,k,v){if(!w.isDestroyed())w.webContents.send('event',k,v)}
 function hover(){
  if(!locked||!hit||!active||panel.isDestroyed())return;
  const p=screen.getCursorScreenPoint(),b=panel.getBounds(),x=p.x-b.x,y=p.y-b.y;
  const ignore=x<hit.x||y<hit.y||x>=hit.x+hit.width||y>=hit.y+hit.height;
  if(ignoring!==ignore){ignoring=ignore;panel.setIgnoreMouseEvents(ignore)}
 }
 function configure(state){
  if(locked&&state.locked)return;
  if(state.pinned!==pinned){pinned=!!state.pinned;panel.setAlwaysOnTop(pinned,'screen-saver')}
  if(state.mini!==mini){
   mini=!!state.mini;
   const b=panel.getBounds(),width=mini?40:224,height=mini?40:92;
   const area=screen.getDisplayMatching(b).workArea;
   const x=Math.max(area.x,Math.min(area.x+area.width-width,b.x+b.width-width));
   const y=Math.max(area.y,Math.min(area.y+area.height-height,b.y));
   panel.setBounds({x,y,width,height})
  }
  locked=!!state.locked;hit=state.hit;
  if(locked)hover();
  else if(ignoring){ignoring=false;panel.setIgnoreMouseEvents(false)}
 }
 function alert(text){
  if(!active||alerts.isDestroyed())return;
  const a=area();
  alerts.setPosition(a.x+Math.round((a.width-380)/2),a.y+14);
  if(!alerts.isVisible())alerts.showInactive();
  send(alerts,'alert',text);
  clearTimeout(expiry);expiry=setTimeout(()=>{if(!alerts.isDestroyed())alerts.hide()},1450)
 }
 function display(on){
  active=on;
  if(on){
   if(!panel.isDestroyed()&&!panel.isVisible()){panel.showInactive();hover()}
  }else{
   clearTimeout(expiry);
   send(alerts,'clear');send(panel,'meter',null);
   for(const w of [panel,alerts])if(!w.isDestroyed())w.hide()
  }
 }
 return {
  load:()=>Promise.all([panel.loadFile('hud.html'),alerts.loadFile('hud.html',{hash:'alerts'})]),
  receive(e,k,m){
   if(panel.isDestroyed()||e.sender!==panel.webContents)return false;
   if(k==='hud')configure(m);
   return true
  },
  display,alert,hover,
  update:(k,v)=>send(panel,k,v),
  close(){clearTimeout(expiry);for(const w of [panel,alerts])if(!w.isDestroyed())w.destroy()}
 }
}
module.exports={desktopHud};

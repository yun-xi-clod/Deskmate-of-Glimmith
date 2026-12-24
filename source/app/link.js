function makeMeter(parent,desktop=false){
 const box=document.createElement('div');
 box.id='latency';box.hidden=true;
 const button=(name,title,path)=>'<button type="button" class="'+name+'" title="'+title+'" aria-label="'+title+'"><svg viewBox="0 0 20 20"><path d="'+path+'"/></svg></button>';
 box.innerHTML='<div class="netline"><b></b><strong></strong>'+
  (desktop?button('pin','取消置顶','M6 3h8l-1 7 3 3H4l3-3z M10 13v5'):'')+
  button('lock','锁定','M5 9h10v8H5z M7 9V6a3 3 0 0 1 6 0 M10 12v2')+
  button('miniToggle','最小化','M5 10h10')+'</div><div class="netinfo"></div><div class="netquality"></div>';
 parent.append(box);
 const get=q=>box.querySelector(q),lock=get('.lock'),pin=get('.pin'),toggle=get('.miniToggle');
 let pos=[1,0],locked=false,pinned=true,mini=false,drag,expiry,frozen=false;
 const limit=v=>Math.min(1,Math.max(0,v));
 function place(){
  if(desktop||box.hidden)return;
  box.style.left=10+Math.max(0,parent.clientWidth-box.offsetWidth-20)*pos[0]+'px';
  box.style.top=10+Math.max(0,(parent===document.body?innerHeight:parent.clientHeight)-box.offsetHeight-20)*pos[1]+'px'
 }
 if(!desktop){window.addEventListener('resize',place);const resize=new ResizeObserver(place);resize.observe(parent);resize.observe(box)}
 function title(btn,label){
  btn.title=label;btn.setAttribute('aria-label',label)
 }
 function configure(){
  box.classList.toggle('mini',mini);box.classList.toggle('locked',locked);
  title(lock,locked?'解锁':'锁定');lock.setAttribute('aria-pressed',String(locked));
  lock.firstChild.firstChild.setAttribute('d','M5 9h10v8H5z M7 9V6a3 3 0 0 1 6 0'+(locked?'v3':'')+' M10 12v2');
  title(toggle,mini?'展开连接信息':'最小化');toggle.disabled=locked;
  toggle.firstChild.firstChild.setAttribute('d',mini?'M4 17v-5m6 5V7m6 10V3':'M5 10h10');
  if(pin){
   title(pin,pinned?'取消置顶':'置顶');pin.disabled=locked;pin.setAttribute('aria-pressed',String(pinned));
   const {x,y,width,height}=lock.getBoundingClientRect();
   desk.post('hud',{mini,locked,pinned,hit:{x,y,width,height}})
  }
  place()
 }
 if(pin)pin.onclick=()=>{pinned=!pinned;configure()};
 lock.onclick=()=>{locked=!locked;configure()};
 toggle.onclick=()=>{mini=!mini;configure()};
 if(!desktop){
  box.onpointerdown=e=>{
   if(locked||mini||e.target.closest('button')||e.button||!e.isPrimary)return;
   const r=box.getBoundingClientRect();
   drag={id:e.pointerId,x:e.clientX-r.left,y:e.clientY-r.top};box.setPointerCapture(e.pointerId)
  };
  box.onpointermove=e=>{
   if(drag?.id!==e.pointerId)return;
   const r=parent.getBoundingClientRect();
   pos=[limit((e.clientX-r.left-drag.x-10)/Math.max(1,parent.clientWidth-box.offsetWidth-20)),limit((e.clientY-r.top-drag.y-10)/Math.max(1,(parent===document.body?innerHeight:parent.clientHeight)-box.offsetHeight-20))];place()
  };
  box.onlostpointercapture=()=>drag=null
 }
 function status(value){
  frozen=!!value;
  get('b').textContent=frozen?'冻结':'实时';box.classList.toggle('frozen',frozen)
 }
 const fmt=(n,unit='',d=0)=>Number.isFinite(n)&&n>=0?n.toFixed(d)+unit:'—';
 function display(data){
  clearTimeout(expiry);box.hidden=!data;if(!data)return;
  const {ms,profile,target,loss,jitter}=data;
  get('strong').textContent=Number.isFinite(ms)&&ms<1?'<1 ms':fmt(ms,' ms');
  get('.netinfo').textContent=(profile===1440?'2K':fmt(profile,'p'))+'   ·   '+fmt(data.decoded??data.fps)+' / '+fmt(target)+' fps';
  get('.netquality').textContent='丢包 '+fmt(loss,'%',1)+'   ·   抖动 '+fmt(jitter,' ms');
  place();
  if(Number.isFinite(ms))expiry=setTimeout(()=>display({profile,target}),3500)
 }
 configure();status(false);
 return {display,status}
}
if(location.hash==='#alerts'){
 const stack=document.createElement('div');stack.id='alerts';document.body.append(stack);
 desk.on((k,value)=>{
  if(k==='clear'){stack.replaceChildren();return}
  if(k!=='alert')return;
  if(stack.children.length>=2)stack.lastChild.remove();
  const node=document.createElement('div');
  node.textContent=value;stack.prepend(node);
  for(const el of stack.children){
   el.getAnimations().filter(a=>!a.animationName).forEach(a=>a.cancel());
   el.animate([{transform:'translateY(-55px)'},{transform:'translateY(0)'}],{duration:170,easing:'ease-out'})
  }
  node.onanimationend=()=>node.remove()
 })
}else{
 const meter=makeMeter(document.body,true);
 desk.on((k,v)=>{
  if(k==='meter')meter.display(v);
  if(k==='frozen')meter.status(v)
 })
}
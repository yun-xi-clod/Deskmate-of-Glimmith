const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desk',{
 run:(k,v)=>ipcRenderer.invoke('action',k,v),
 post:(k,v)=>ipcRenderer.send('post',k,v),
 on:fn=>ipcRenderer.on('event',(_,k,v)=>fn(k,v))
});

'use strict';
const fs=require('node:fs'),path=require('node:path'),version=require('./package.json').version;
const numeric=new Set('round tries hosts sent incoming answers target w h kb fps enc loss jitter queueMs iceMs ms signalMs decoded bufferMs'.split(' '));
const flags=new Set(['mappedHost','mappedGuest','ok','answered']);
const labels={route:['P2P 直连','WebRTC'],entry:['cpolar']};
const events=new Set('open ready error join accept left try hostIce guestIce failed linked signal send receive stop'.split(' '));
function clean(event,data={}){
 if(!events.has(event))return;
 const row={at:Date.now(),event};
 for(const k of numeric)if(Number.isFinite(data[k])&&Math.abs(data[k])<=1e9)row[k]=Math.round(data[k]*10)/10;
 for(const k of flags)if(typeof data[k]==='boolean')row[k]=data[k];
 for(const [k,opts] of Object.entries(labels))if(opts.includes(data[k]))row[k]=data[k];
 return row
}
const files=dir=>fs.readdirSync(dir).filter(n=>/^session-\d{13}-\d+\.jsonl$/.test(n)).sort().reverse();
class NetworkLog{
 constructor(dir,entry){
  this.dir=dir;this.entry=entry;
  this.rotate()
 }
 rotate(){
  this.stream?.end();this.bytes=0;
  try{
   fs.mkdirSync(this.dir,{recursive:true});
   const name='session-'+Date.now()+'-'+process.pid+'.jsonl';
   const fd=fs.openSync(path.join(this.dir,name),'wx');
   const stream=this.stream=fs.createWriteStream(null,{fd});
   stream.on('error',()=>{if(this.stream===stream)this.stream=null});
   for(const old of files(this.dir).slice(5))fs.unlink(path.join(this.dir,old),()=>{})
  }catch{this.stream=null}
  this.add('open',{entry:this.entry})
 }
 add(event,data){
  if(this.closed)return;
  const row=clean(event,data);if(!row)return;
  if(this.bytes>=2*1024*1024)this.rotate();
  const line=JSON.stringify({...row,version})+'\n';
  this.bytes+=Buffer.byteLength(line);
  if(this.stream&&!this.stream.writableNeedDrain)this.stream.write(line)
 }
 close(){this.add('stop');this.closed=true;this.stream?.end()}

}
module.exports={NetworkLog};
// Read only the decoded video frame, never the annotations or desktop.
function readPuzzle(source,manual=null){
 const w=source.videoWidth||source.naturalWidth||source.width,h=source.videoHeight||source.naturalHeight||source.height;
 if(!w||!h)return null;
 const cv=document.createElement('canvas'),s=Math.min(1,1600/h,2900/w);
 const W=cv.width=Math.round(w*s),H=cv.height=Math.round(h*s);
 const ctx=cv.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(source,0,0,W,H);
 const pixels=ctx.getImageData(0,0,W,H).data,L=new Uint8Array(W*H);
 for(let i=0;i<L.length;i++)L[i]=(pixels[4*i]+2*pixels[4*i+1]+pixels[4*i+2])>>2;
 const unit=Math.min(W*1.2,H)/1200;
 const x0=Math.max(0,Math.round((W-H*1.14)/2)),y0=0;
 function peaks(row){
  const len=row?H:W,step=row?W:1,across=row?1:W;
  const margin=Math.max(Math.ceil(14*unit),row?y0:x0);
  const a=Math.max(4,row?x0:y0),b=(row?W:H)-a;
  const scores=new Float32Array(len),r=Math.max(2,Math.round(4*unit))*step,r2=Math.max(4,Math.round(10*unit))*step;
  for(let q=margin;q<len-margin;q++){
   let count=0,run=0;
   for(let t=a;t<b;t++){
    const i=row?q*W+t:t*W+q,z=L[i];
    if(z<185&&((L[i-r]>z+35&&L[i+r]>z+35)||(z<105&&Math.max(L[i-r2],L[i+r2])>z+60))){
     run++;count+=run>12?2.6:run>3?1:.25
    }else run=0
   }
   scores[q]=count/(b-a)
  }
  const order=Array.from(scores.keys()).filter(i=>scores[i]>.053).sort((i,j)=>scores[j]-scores[i]);
  const peaks=[],radius=Math.max(4,Math.round(14*unit));
  for(const q of order){
   if(peaks.some(p=>Math.abs(p.q-q)<radius*1.65))continue;
   let sum=0,mass=0;
   for(let j=q-radius;j<=q+radius;j++){
    const v=Math.max(0,(scores[j]||0)-scores[q]*.24);
    sum+=j*v;mass+=v
   }
   if(mass)peaks.push({q,x:sum/mass,s:scores[q]});
   if(peaks.length===38)break
  }
  return peaks.sort((a,b)=>a.x-b.x)
 }
 function fit(lines,length){
  const fits=[];
  for(let i=0;i<lines.length;i++)for(let j=i+2;j<lines.length;j++){
   const lo=lines[i].x,hi=lines[j].x;
   if(hi-lo<Math.min(W,H)*.18)continue;
   for(let n=2;n<=Math.min(32,(j-i+1)*1.55);n++){
    const d=(hi-lo)/n;if(d<unit*36||d>H*.4)continue;
    let score=0,match=0;
    for(let k=0;k<=n;k++){
     let best=0;
     for(let p=i;p<=j;p++){
      const e=Math.abs(lo+d*k-lines[p].x)/d;
      if(e<.096)best=Math.max(best,Math.min(.85,lines[p].s)*Math.pow(1-e*6,2))
     }
     score+=best?best-.045:-.11;
     if(best)match++
    }
    if(match/(n+1)<.50)continue;
    score+=.57*Math.min(1.5,lines[i].s,lines[j].s);
    score-=Math.abs((lo+hi)/2-length/2)*1.25/length;
    fits.push({lo,hi,d,n,score})
   }
  }
  return fits.sort((a,b)=>b.score-a.score).slice(0,90)
 }
 let g=manual;
 if(!g){
  const xx=peaks(false),yy=peaks(true),X=fit(xx,W),Y=fit(yy,H);
  let top=0;
  for(const x of X)for(const y of Y){
   const diff=Math.abs(Math.log(x.d/y.d));if(diff>.084)continue;
   const score=x.score+y.score-12*diff;
   if(score>top){top=score;g={x:x.lo/W,y:y.lo/H,w:(x.hi-x.lo)/W,h:(y.hi-y.lo)/H,n:x.n,m:y.n}}
  }
  if(!g||top<1.1)return null
 }
 // Sample the inner ring rather than the symbol in the middle of the cell.
 const mask=[];
 for(let j=0;j<g.m;j++)for(let i=0;i<g.n;i++){
  let wood=0,total=0;
  for(let u=0;u<18;u++)for(let v=0;v<18;v++){
   if(u>=4&&u<14&&v>=4&&v<14)continue;
   const x=Math.floor(W*(g.x+(i+.15+.7*u/17)*g.w/g.n));
   const y=Math.floor(H*(g.y+(j+.15+.7*v/17)*g.h/g.m));
   const p=4*(y*W+x),r=pixels[p],green=pixels[p+1],b=pixels[p+2];
   if(r>154&&green>117&&r-green>5&&r-green<84&&green-b>19&&r-b>41&&r-b<149)wood++;
   total++
  }
  mask.push(wood/total<.54?1:0)
 }
 if(!manual&&mask.filter(Boolean).length<mask.length*.17)return null;
 // A printed wall has a continuous dark rail. Test parallel tracks along the
 // middle of each edge so symbols, crossing points and dotted guides are ignored.
 const dx=g.w*W/g.n,dy=g.h*H/g.m;
 const rails=[];
 function solid(i,j,vertical){
  const len=vertical?dy:dx;
  const x=W*g.x+i*dx,y=H*g.y+j*dy;
  // Original dividers have two continuous rails roughly twice as far apart
  // as the game's player-drawn seams. Scale by screen height, not cell count.
  const r=Math.max(3,Math.ceil(10*unit));
  const count=Math.max(16,Math.round(len*.74));
  let first=null;
  for(let offset=-r;offset<=r;offset++){
   let hits=0;
   for(let k=0;k<count;k++){
    const t=(.13+.74*k/count)*len;
    const a=Math.round(x+(vertical?offset:t)),b=Math.round(y+(vertical?t:offset));
    const at=b*W+a;
    if(L[at]<100&&L[at+(vertical?1:W)*(offset<0?-r:r)]>L[at]+32)hits++;
    if(k+1-hits>count*.23)break
   }
   if(hits<count*.77)continue;
   if(first===null)first=offset;
   if(offset-first>=9*unit)return true
  }
  return false
 }
 for(let j=0;j<g.m;j++)for(let i=0;i<g.n;i++){
  const k=j*g.n+i,v=2*(j*(g.n+1)+i);
  if(!mask[k])continue;
  if(i&&mask[k-1]&&solid(i,j,true))rails.push(v+1);
  if(j&&mask[k-g.n]&&solid(i,j,false))rails.push(v)
 }
 return {...g,mask,rails}
}

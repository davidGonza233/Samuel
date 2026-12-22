/* Compatible con huella.json v1 generado por el analizador anterior. */
const STEP_MS=150;
const MATCH_SECONDS=3.6;
const MATCH_FRAMES=Math.round(MATCH_SECONDS*1000/STEP_MS);
const THRESHOLD=0.57; // Medida experimental, no probabilidad real.
class HuellaAudio {
 constructor(){this.ctx=null;this.stream=null;this.timer=null;this.analizador=null;}
 async iniciar(onFrame){
  if(this.ctx)await this.detener();
  this.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
  try{
   this.ctx=new (window.AudioContext||window.webkitAudioContext)();
   await this.ctx.resume();
   const source=this.ctx.createMediaStreamSource(this.stream);
   this.analizador=this.ctx.createAnalyser();this.analizador.fftSize=4096;this.analizador.smoothingTimeConstant=0;
   source.connect(this.analizador);
   const freq=new Float32Array(this.analizador.frequencyBinCount),time=new Float32Array(this.analizador.fftSize);
   this.timer=setInterval(()=>{
    if(!this.analizador)return;
    this.analizador.getFloatFrequencyData(freq);this.analizador.getFloatTimeDomainData(time);
    let sum=0;for(let i=0;i<time.length;i++)sum+=time[i]*time[i];
    const rms=Math.sqrt(sum/time.length),hzBin=this.ctx.sampleRate/this.analizador.fftSize;
    const bands=[];let maxDB=-Infinity;
    for(let b=0;b<20;b++){
     const start=190*Math.pow(4000/190,b/20),end=190*Math.pow(4000/190,(b+1)/20);
     const first=Math.max(1,Math.floor(start/hzBin)),last=Math.min(freq.length-1,Math.ceil(end/hzBin));
     let power=0,n=0;
     for(let j=first;j<=last;j++)if(Number.isFinite(freq[j])){
      power+=Math.pow(10,freq[j]/10);n++;maxDB=Math.max(maxDB,freq[j]);
     }
     bands.push(n?Math.log(1e-12+power/n):Math.log(1e-12));
    }
    const mean=bands.reduce((a,b)=>a+b,0)/20,v=bands.map(x=>x-mean),norm=Math.hypot(...v);
    const active=rms>0.003&&maxDB>-85&&norm>0.3;
    onFrame(active?v.map(x=>Math.round(100*x/norm)/100):null,rms,maxDB);
   },STEP_MS);
  }catch(e){await this.detener();throw e;}
 }
 async detener(){if(this.timer!==null)clearInterval(this.timer);this.timer=null;
  if(this.stream)this.stream.getTracks().forEach(t=>t.stop());this.stream=null;this.analizador=null;
  if(this.ctx){try{await this.ctx.close();}catch(e){}}this.ctx=null;
 }
}
function huellaValida(obj){return obj&&obj.version===1&&obj.stepMs===STEP_MS&&Array.isArray(obj.frames)&&
 obj.frames.length>=MATCH_FRAMES&&obj.frames.length<=150&&obj.frames.every(v=>v===null||
 (Array.isArray(v)&&v.length===20&&v.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<10)));}
function comparar(ref,current){
 const L=current.length;
 if(!Array.isArray(ref)||ref.length<L*0.85||current.filter(Boolean).length<L*0.72)return 0;
 let best=0;
 for(const rate of [0.88,0.94,1,1.06,1.12]){
  const endSpan=(L-1)*rate;
  for(let offset=0;offset+endSpan<ref.length;offset++){
   const a=[],b=[];
   for(let i=0;i<L;i++){
    if(!current[i])continue;
    const pos=offset+i*rate,n=Math.floor(pos),t=pos-n;
    const x=ref[n],y=ref[Math.min(n+1,ref.length-1)];
    if(!x||!y)continue;
    a.push(x.map((v,j)=>v*(1-t)+y[j]*t));b.push(current[i]);
   }
   if(a.length<L*0.72)continue;
   const N=a.length,am=new Array(20).fill(0),bm=new Array(20).fill(0);
   for(let i=0;i<N;i++)for(let j=0;j<20;j++){am[j]+=a[i][j]/N;bm[j]+=b[i][j]/N;}
   let dot=0,aa=0,bb=0,dyn=0,da=0,db=0;
   for(let i=0;i<N;i++)for(let j=0;j<20;j++){
    const x=a[i][j],y=b[i][j];dot+=x*y;aa+=x*x;bb+=y*y;
    const dx=x-am[j],dy=y-bm[j];dyn+=dx*dy;da+=dx*dx;db+=dy*dy;
   }
   const timbre=aa>0&&bb>0?dot/Math.sqrt(aa*bb):0;
   const cambios=da>1e-6&&db>1e-6?dyn/Math.sqrt(da*db):0;
   const score=Math.max(0,0.42*timbre+0.58*cambios);
   best=Math.max(best,score);
  }
 }
 return Math.min(1,best);
}

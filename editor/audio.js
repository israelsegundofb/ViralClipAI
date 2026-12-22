import {clamp} from './core.js'
let ac
export function soundContext(){
  ac ||= new AudioContext({sampleRate:48000})
  if(ac.state==='suspended')ac.resume().catch(()=>{})
  return ac
}
export const decode=async file=>soundContext().decodeAudioData(await file.arrayBuffer())
const cache=new Map()
export function effect(id){
  if(cache.has(id))return cache.get(id)
  const sr=48000, seconds={pop:.16,boing:.72,fail:1.12,scratch:.44,whistle:.75,ding:.87,impact:.6,whoosh:.42}[id]
  const buffer=new AudioBuffer({numberOfChannels:1,sampleRate:sr,length:Math.ceil(sr*seconds)})
  const data=buffer.getChannelData(0),TAU=2*Math.PI
  let phase=0,seed=21,lp=0,lp2=0
  for(let i=0;i<data.length;i++){
    const t=i/sr,x=i/data.length
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const noise=seed/2147483648-1
    lp+=.18*(noise-lp);lp2+=.035*(lp-lp2)
    const wave=f=>Math.sin(phase+=TAU*f/sr)
    let y=0
    switch(id){
      case 'pop': y=wave(340+1050*(1-Math.exp(-35*t)))*Math.exp(-25*t);break
      case 'boing':y=wave(255+170*Math.sin(53*t)*Math.exp(-4*t)+80*Math.exp(-8*t))*Math.exp(-4*t);break
      case 'ding':y=(.65*wave(1175)+.28*Math.sin(TAU*1761*t)+.07*Math.sin(TAU*2355*t))*Math.exp(-5*t);break
      case 'whistle':y=wave(1620+40*Math.sin(36*t)-1240*x**1.36)*Math.sin(Math.PI*x)**.6;break
      case 'scratch':y=(wave(240+1190*Math.abs(Math.sin(16*t)))+.4*lp)*Math.sin(16*t)*.72;break
      case 'whoosh':y=(lp-lp2)*2.3*Math.sin(Math.PI*x)**2;break
      case 'impact':y=wave(49+210*Math.exp(-28*t))*Math.exp(-7*t)+noise*.45*Math.exp(-35*t);break
      case 'fail':{
        const f=t<.22?392:t<.44?349:294-52*(t-.44)+6*Math.sin(36*t)
        const a=wave(f)
        y=(.55*a+.24*Math.sin(2*phase)+.18*Math.sin(3*phase))*Math.min(1,Math.abs(Math.sin(Math.PI*Math.min(t,.56)/.22))*6)*(1-x*.45)
      }
    }
    data[i]=clamp(y,-1,1)*.8*Math.min(1,t*700,(seconds-t)*75)
  }
  cache.set(id,buffer);return buffer
}
export function synthBed(d){
  const sr=24000,b=new AudioBuffer({numberOfChannels:1,sampleRate:sr,length:sr*d}),y=b.getChannelData(0)
  let seed=17,foam=0
  for(let i=0;i<y.length;i++){
    const t=i/sr,p=t%4,u=t%1,f=[146.83,196,220,174.61][Math.floor(t/4)%4]
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;foam+=.06*((seed/2147483648-1)-foam)
    y[i]=.1*Math.sin(Math.PI*p/4)*Math.sin(6.283*f*t)+.085*Math.sin(6.283*f*(u<.5?2:3)*t)*Math.exp(-5*(u%.5))+.18*foam*(1+.7*Math.sin(t*1.1))+.13*Math.sin(6.283*(62*u+7*(1-Math.exp(-20*u))))*Math.exp(-14*u)
  }
  return b
}
// The same transport and gain automation drive live playback and offline rendering.
export function route(ctx,buf,from,duration,vol,when,duck=0,loop=false){
  if(!buf||!vol||duration<=0||(!loop&&from>=buf.duration))return null
  const node=ctx.createBufferSource(),gain=ctx.createGain()
  node.buffer=buf;node.loop=loop;node.connect(gain);gain.connect(ctx.destination)
  const playtime=Math.min(duration,loop?duration:buf.duration-from)
  gain.gain.setValueAtTime(duck>0?vol*.24:vol,when)
  if(duck>0&&duck<playtime-.05){gain.gain.setValueAtTime(vol*.24,when+duck);gain.gain.linearRampToValueAtTime(vol,when+Math.min(duck+.25,playtime-.02))}
  gain.gain.setValueAtTime(duck>=playtime-.05?vol*.24:vol,when+Math.max(0,playtime-.015))
  gain.gain.linearRampToValueAtTime(0,when+playtime)
  node.start(when,from,playtime)
  return node
}
export function overlayAudio(ctx,c,at=0,origin=null){
  const nodes=[],now=ctx.currentTime,du=c.e-c.s-at,duck=(c.voice&&c.voiceVol?c.voice.duration:0)-at
  const play=(...a)=>{const n=route(ctx,...a);if(n)nodes.push(n)}
  if(origin)play(origin,at,du,c.original,now,duck)
  if(c.music)play(c.music,at%c.music.duration,du,c.musicVol,now,duck,true)
  play(c.voice,at,du,c.voiceVol,now)
  for(const fx of c.effects){
    const start=Math.max(0,fx.t-at),into=Math.max(0,at-fx.t)
    play(effect(fx.id),into,du-start,c.fxVol*(fx.t<duck+at ? .35 : 1),now+start)
  }
  return ()=>nodes.forEach(n=>{try{n.stop()}catch{}})
}
export async function mix(c,original,duration){
  const ctx=new OfflineAudioContext(2,Math.floor(duration*48000),48000)
  overlayAudio(ctx,c,0,original)
  const b=await ctx.startRendering()
  let peak=1
  for(let ch=0;ch<2;ch++){const y=b.getChannelData(ch);for(let i=0;i<y.length;i++)peak=Math.max(peak,Math.abs(y[i]))}
  if(peak>1)for(let ch=0;ch<2;ch++){const y=b.getChannelData(ch);for(let i=0;i<y.length;i++)y[i]*=.97/peak}
  return b
}

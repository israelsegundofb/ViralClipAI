// Source time is in seconds. Every rendered cut is one continuous, independently editable interval.
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
export const round=x=>Math.round(x*1000)/1000
export function clock(t,dec=false){
  const v=Math.max(0,Math.round(t*(dec?10:1))), s=dec?Math.floor(v/10):v
  return [Math.floor(s/60),s%60].map(n=>String(n).padStart(2,'0')).join(':')+(dec?'.'+(v%10):'')
}
export function seconds(s){
  const a=s.trim().replace(',','.').split(':')
  return a.length<=3&&a.every(x=>/^\d+(\.\d+)?$/.test(x))?a.reduce((n,x)=>n*60+Number(x),0):NaN
}
export function subtitles(text){
  return text.replace(/\r/g,'').split(/\n\s*\n/).flatMap(b=>{
    const lines=b.split('\n'), i=lines.findIndex(l=>l.includes('-->'))
    if(i<0)return []
    const [s,e]=lines[i].split('-->').map(t=>seconds(t.trim().split(/\s/)[0]))
    const body=lines.slice(i+1).join(' ').replace(/<[^>]*>/g,'').trim()
    return e>s&&body?[{s,e,text:body}]:[]
  }).sort((a,b)=>a.s-b.s)
}
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
const significant=s=>norm(s).match(/[a-z0-9]{5,}/g)?.filter(w=>!['gente','sobre','muito','tambem','entao','quando','assim','agora','aquele','porque','dessa','deste','mesmo','estao','coisa','tinha','ainda','antes','depois','fazer','nesse','todos','pessoas'].includes(w))||[]
const sum=(a,f)=>a.reduce((v,x)=>v+f(x),0)
// Rank peaks in context instead of cutting the file into fixed-length blocks.
export function highlights({duration:D,levels=[],scenes=[],cues=[]},limit=60){
  const cap=Math.min(90,limit,D), n=Math.ceil(D), arr=()=>new Float32Array(n)
  const loud=arr(),visual=arr(),signal=arr(),speech=arr(),salience=arr(),freq=new Map()
  const top=[...levels].sort((a,b)=>a-b)[Math.floor(levels.length*.97)]||.001
  for(let i=0;i<levels.length;i++)loud[Math.floor(i/4)]=Math.max(loud[Math.floor(i/4)],Math.min(1,levels[i]/top))
  for(const f of scenes){const i=Math.floor(f.t);if(i<n)visual[i]=Math.max(visual[i],f.change)}
  const peak=Math.max(.085,...visual.slice(0,50000))
  for(const c of cues) for(const w of new Set(significant(c.text)))freq.set(w,(freq.get(w)||0)+1)
  const boundaries=[0,D],phrases=[]
  for(let q=0;q<cues.length;q++){
    const c=cues[q],body=norm(c.text),words=significant(c.text)
    const key=sum([...new Set(words)],w=>Math.min(3,freq.get(w)))/Math.max(4,words.length)
    const emphasis=Number(/[?!]|\d+[%.,]?|\b(mas|motivo|alerta|revelou|segredo|problema|resultado|mudou|solucao|decisao|nunca|primeir[ao]|importante|precisa|descobr|desafio|inacreditavel|erro)\b/.test(body))
    const weight=(.16+key*.28+.48*emphasis)*Math.min(1,body.length/20)
    phrases.push({...c,weight})
    if(!q||c.s-cues[q-1].e>.32||/[.!?]$/.test(cues[q-1].text))boundaries.push(c.s)
    if(/[.!?]$/.test(c.text)||cues[q+1]?.s-c.e>.3)boundaries.push(c.e)
    for(let i=Math.max(0,Math.floor(c.s));i<Math.min(n,c.e);i++){speech[i]=1;salience[i]=Math.max(salience[i],weight)}
  }
  for(let i=1;i<levels.length;i++)if(levels[i]<top*.085&&levels[i-1]>top*.12)boundaries.push(i/4)
  for(let i=0;i<n;i++){
    visual[i]=Math.min(1,visual[i]/peak)
    const delta=Math.abs(loud[i]-(loud[i-1]??loud[i]))
    signal[i]=.35*loud[i]+.28*delta+.43*visual[i]+.9*salience[i]+.12*speech[i]
  }
  const prefix=new Float64Array(n+1)
  for(let i=0;i<n;i++)prefix[i+1]=prefix[i]+signal[i]
  const avg=(a,b)=>{a=clamp(Math.floor(a),0,n-1);b=clamp(Math.ceil(b),a+1,n);return (prefix[b]-prefix[a])/(b-a)}
  const ranked=Array.from(signal,(v,i)=>({i,score:v*.22+avg(i-2,i+3)*.42+avg(i-cap*.3,i+cap*.55)*.36})).sort((a,b)=>b.score-a.score)
  const points=boundaries.sort((a,b)=>a-b),out=[]
  const snap=(t,lo,hi)=>{
    let best=clamp(t,lo,hi),dist=Math.min(cap*.15,5)
    for(const q of points){if(q>hi)break;if(q>=lo&&Math.abs(q-t)<dist){best=q;dist=Math.abs(q-t)}}
    return best
  }
  const goal=Math.min(10,Math.max(1,Math.ceil(D/cap*1.12-.15)))
  const len=D<=cap?D:Math.min(cap*.92,D/goal*1.08)
  for(const {i,score} of ranked){
    const pivot=Math.min(D,i+.38)
    if(out.some(c=>Math.abs(c.pivot-pivot)<len*.54))continue
    let s=clamp(pivot-len*.38,0,D-len), e=s+len
    if(D>cap){s=snap(s,Math.max(0,e-cap),Math.min(pivot,D-len*.72));e=snap(e,Math.min(D,Math.max(pivot,s+len*.72)),Math.min(D,s+cap))}
    s=Math.floor(s*1000)/1000;e=Math.min(D,s+cap,round(e))
    if(out.some(c=>Math.min(e,c.e)-Math.max(s,c.s)>.18*Math.min(e-s,c.e-c.s)))continue
    const phrase=phrases.filter(c=>c.e>s&&c.s<e).sort((a,b)=>(b.weight-.01*Math.abs(b.s-pivot))-(a.weight-.01*Math.abs(a.s-pivot)))[0]
    const title=phrase?.text||(!score?'Trecho selecionado':visual[i]>.6?'Mudança de cena':loud[i]>.72?'Pico de áudio':'Variação de ritmo')
    out.push({s,e,pivot,title,reason:phrase?'Fala em destaque':visual[i]>.6?'Cena':loud[i]>.72?'Áudio':'Ritmo'})
    if(out.length>=goal||D<=cap)break
  }
  if(D<=cap&&D>=24&&ranked[0]?.score>.02){
    // Give short sources a focused highlight as well as the option of keeping the whole video.
    const full=out[0],target=Math.min(40,D*.62)
    const start=snap(full.pivot-target*.38,0,D-target)
    const stop=snap(start+target,Math.max(full.pivot+.2,start+target*.7),Math.min(D,start+target*1.15))
    if(stop<=D&&start<=full.pivot&&stop-start<cap-.1){
      return [{...full,s:round(start),e:Math.min(D,round(stop))},{...full,title:'Vídeo completo',reason:'Completo'}]
    }
  }
  return out.sort((a,b)=>a.s-b.s)
}
export const fxNames={pop:'Pop',boing:'Mola',fail:'Ops!',scratch:'Disco',ding:'Sino',whoosh:'Passagem',impact:'Impacto',whistle:'Assobio'}
export function autoFX(src,c,comic=false){
  const result=[], peaks=[], vol=src.levels, du=c.e-c.s
  const insert=(t,id,why)=>{
    if(t>=0&&t<du-.15&&!result.some(a=>Math.abs(a.t-t)<Math.min(4,du*.21)))result.push({t:round(t),id,why})
  }
  const spoken=src.cues.filter(x=>x.s<c.e&&x.e>c.s)
  const noisy=t=>spoken.some(x=>t>=x.s-.05&&t<x.e-.06)
  for(const x of spoken){
    const joke=/\b(ops|errei|engano|errado|falhou|falha|mentira|quase|caiu|perdi|risos|hahaha|opa|vixe|eita|oxe)\b/.test(norm(x.text))
    if(joke||/[!?]$/.test(x.text))peaks.push({time:x.e+.035,id:comic?(joke?'fail':x.text.endsWith('?')?'boing':'whistle'):'ding',why:joke?'Reação':'Fim de frase',rank:joke?5:4})
  }
  const loudest=vol.reduce((x,v)=>Math.max(x,v),.0001)
  for(let i=Math.max(2,Math.floor(c.s*4));i<Math.min(vol.length-1,c.e*4);i++){
    if(vol[i-1]>loudest*.28&&vol[i]<vol[i-1]*.26&&vol[i+1]<loudest*.15)peaks.push({time:i/4,id:comic?'boing':'pop',why:'Pausa',rank:1+vol[i-1]/loudest})
  }
  for(const f of src.scenes)if(f.change>.075)peaks.push({time:f.t,id:comic?'scratch':'whoosh',why:'Mudança de cena',rank:2+f.change})
  insert(.04,'pop','Abertura')
  for(const p of peaks.sort((a,b)=>b.rank-a.rank)){
    if(result.length>=Math.min(8,Math.ceil(du/10)+1))break
    if(!noisy(p.time))insert(p.time-c.s,p.id,p.why)
  }
  if(result.length===1&&!noisy(c.pivot))insert(c.pivot-c.s,comic?'boing':'impact','Destaque')
  return result.sort((a,b)=>a.t-b.t)
}
export function captionAt(cues,t){
  let lo=0,hi=cues.length
  while(lo<hi){const m=(lo+hi)>>1;if(cues[m].s<=t)lo=m+1;else hi=m}
  const c=cues[lo-1];if(!c||t>=c.e)return null
  const words=c.text.split(/\s+/),idx=Math.min(words.length-1,Math.floor(words.length*(t-c.s)/(c.e-c.s)))
  return {words:words.slice(Math.floor(idx/5)*5,Math.floor(idx/5)*5+5),idx:idx%5}
}

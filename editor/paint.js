import {captionAt,clamp} from './core.js'
import {framingAt,rectangles} from './focus.js'
const pi=Math.PI
const colorways=[
  ['#343477','#d16187','#ffae72','#ffdbc0','#76416b','#281d46','#ffedbb'],
  ['#193c65','#ff7151','#ffb540','#fff0ab','#ca5145','#411d41','#fff9d1'],
  ['#0e2859','#4653a0','#df7293','#ecb9b2','#4b428a','#111735','#ffe4ca'],
]
function random(n){const x=Math.sin(n*89.17+7.4)*47127;return x-Math.floor(x)}
const skylines=new Map()
function cacheSky(index){
  if(skylines.has(index))return skylines.get(index)
  const a=document.createElement('canvas');a.width=720;a.height=1280
  const g=a.getContext('2d'), col=colorways[index],cx=[430,338,287][index]
  const grad=g.createLinearGradient(0,0,0,780)
  for(const [i,x] of [0,.51,.8,1].entries())grad.addColorStop(x,col[i])
  g.fillStyle=grad;g.fillRect(0,0,720,1280)
  const bloom=g.createRadialGradient(cx,523,80,cx,523,490)
  bloom.addColorStop(0,'#ffd98288');bloom.addColorStop(1,'#ff543300');g.fillStyle=bloom;g.fillRect(0,0,720,800)
  g.fillStyle=col[6];g.beginPath();g.arc(cx,515,154,0,2*pi);g.fill()
  for(let i=0;i<85;i++){
    const u=random(i+17),v=random(i+76)
    g.fillStyle=i%4?'#ffe5b124':'#ff6b5928'
    g.beginPath();g.ellipse(720*u,v*600+80,160*random(i),1+4*random(i+12),-.044,0,2*pi);g.fill()
  }
  function hill(y,h,fill,n,end){
    g.fillStyle=fill;g.beginPath();g.moveTo(0,800)
    for(let x=0;x<=730;x+=3){
      const f=x/720,w=end?f:1-f
      g.lineTo(x,y-h*Math.pow(w,2)*(1+.3*Math.sin(x*.016+n)+.06*Math.sin(x*.07+n)+.05*random(x+n)) - 21*Math.sin(f*9+n))
    }g.lineTo(720,800);g.fill()
  }
  hill(696,133,col[4]+'a5',index+4,true);hill(718,250,col[4],index,false)
  hill(770,170,col[5]+'a9',index+9,true);hill(792,212,col[5],index+2,false)
  const sea=g.createLinearGradient(0,764,0,1280);sea.addColorStop(0,col[4]);sea.addColorStop(.35,col[5]);sea.addColorStop(1,'#091127')
  g.fillStyle=sea;g.fillRect(0,766,720,520)
  for(let i=0;i<2100;i++){
    const x=random(i+241)*720,v=random(i+5),y=766+v*v*520
    g.fillStyle=i%3?'#ffdfb326':'#180e3344';g.fillRect(x,y,random(i)*45+1,1+v*2)
  }
  for(let i=0;i<28000;i++){g.fillStyle=i%2?'#ffecb829':'#3d18301a';g.fillRect(random(i)*720,random(i+1600)*1280,1.7,1.6)}
  skylines.set(index,a);return a
}
export function coast(g,t){
  const k=t<31?1:t<65?0:2, cx=[430,338,287][k]
  g.save();g.scale(g.canvas.width/720,g.canvas.height/1280)
  g.drawImage(cacheSky(k),0,0)
  for(let i=0;i<390;i++){
    const v=random(i+44),w=v*80+40
    const x=cx+(random(i)-.5)*w*3+16*Math.cos(i+t*1.8)
    g.fillStyle='rgba(255,218,140,'+(.08+.42*(.5+.5*Math.sin(i+t*3))*(1-v))+')'
    g.fillRect(x,767+v*v*410,random(i+9)*50,1+v*2)
  }
  for(let i=0;i<7;i++){
    const x=(i*39+t*17+random(i)*190)%920-90,y=210+random(i+8)*138+15*Math.cos(t+i),s=11+random(i)*10
    g.strokeStyle='#241835';g.lineWidth=2.8;g.lineCap='round';g.beginPath()
    g.moveTo(x-s,y+3*Math.sin(t*3+i));g.quadraticCurveTo(x-4,y-8,x,y+3);g.quadraticCurveTo(x+4,y-8,x+s,y+3*Math.sin(t*3+i));g.stroke()
  }
  // Sailboat and its reflection
  g.translate(102+(t*8.4)%490,840+3*Math.sin(2*t));g.rotate(.04*Math.sin(1.5*t))
  g.fillStyle='#17182e';g.beginPath();g.moveTo(-37,0);g.lineTo(44,-1);g.lineTo(29,10);g.lineTo(-24,10);g.fill()
  g.fillRect(0,-106,3,106);g.fillStyle='#ffe7bb'
  g.beginPath();g.moveTo(-4,-99);g.lineTo(-6,-7);g.lineTo(-43,-7);g.fill()
  g.fillStyle='#ff9468';g.beginPath();g.moveTo(8,-83);g.lineTo(8,-7);g.lineTo(37,-7);g.fill()
  g.restore()
}
export function frame(g,src,c,t,image){
  const W=g.canvas.width,H=g.canvas.height,u=Math.max(0,t-c.s),du=c.e-c.s
  g.save();g.fillStyle='#080911';g.fillRect(0,0,W,H)
  const fade=clamp(u/.38,0,1),ease=1-(1-fade)**3
  const impulse=c.effects.reduce((v,e)=>Math.max(v,u>=e.t?Math.exp(-9*(u-e.t)):0),0)
  const zoom=(c.style==='impact'?1+.065*impulse:c.style==='glide'?1+.065*u/du:1)*c.zoom
  const focus=c.fit==='auto'?framingAt(c.track?.frames,t):null
  const split=focus?.kind==='split'
  if(src.demo){g.translate(W/2,H/2);g.scale(zoom,zoom);g.translate(-W/2,-H/2);coast(g,t)}
  else if(image){
    const w=image.videoWidth||image.width,h=image.videoHeight||image.height
    if(w&&h){
      const a=Math.max(W/w,H/h),b=Math.min(W/w,H/h)
      const panels=focus?rectangles(focus,w,h,W,H,c.reverse):[]
      if(panels.length){
        for(const r of panels)g.drawImage(image,r.x,r.y,r.width,r.dh,0,r.top,W,r.height)
        if(split){g.fillStyle='#101216';g.fillRect(0,H/2-2,W,4)}
      }else if(c.fit==='contain'||c.fit==='auto'){
        g.save();g.filter='blur('+Math.max(5,W*.036)+'px) brightness(45%)'
        g.drawImage(image,(W-w*a*1.25)/2,(H-h*a*1.25)/2,w*a*1.25,h*a*1.25);g.restore()
        const sc=c.fit==='auto'?b:b*zoom
        g.drawImage(image,(W-w*sc)*(c.fit==='auto'?.5:c.x),(H-h*sc)*(c.fit==='auto'?.5:c.y),w*sc,h*sc)
      }else{
        const sc=a*zoom
        g.drawImage(image,(W-w*sc)*c.x,(H-h*sc)*c.y,w*sc,h*sc)
      }
    }
  }
  g.restore()
  g.save();g.scale(W/720,H/1280)
  const title=c.title.trim(), opening=c.whole?du:Math.min(du,4.2)
  if(title&&u<opening){
    const lines=[]
    g.font='900 73px Arial, sans-serif'
    for(const line of title.split('\n')){
      let part=''
      for(const word of line.trim().split(/\s+/)){
        if(part&&g.measureText(part+' '+word).width>592){lines.push(part);part=''}
        part+=(part?' ':'')+word
      }
      if(part)lines.push(part)
    }
    const y=(split?640:220+.44*620)+(c.y-.44)*620,sz=split?c.size*.78:c.size
    g.save();g.globalAlpha=Math.min(1,(opening-u)*5)
    g.translate(360,y+(c.style==='glide'?(1-ease)*45:0))
    const scale=sz*(c.style==='impact'?1-.1*(1-ease)+.055*Math.sin(fade*pi):1)
    g.scale(scale,scale);g.textAlign='center';g.textBaseline='middle'
    g.shadowColor='#07091ec0';g.shadowBlur=12;g.shadowOffsetY=4
    const n=Math.min(lines.length,4)
    for(let i=0;i<n;i++){
      const yy=76*(i-(n-1)*.5)
      const txt=lines[i].toLocaleUpperCase('pt-BR')
      if(i===n-1&&c.style==='impact'){
        const w=Math.min(604,g.measureText(txt).width)+36
        g.save();g.rotate(-.038);g.fillStyle=c.accent;g.fillRect(-w/2,yy-38,w,78);g.shadowColor='transparent'
        g.fillStyle='#12131a';g.fillText(txt,0,yy+4,603);g.restore()
      }else{g.fillStyle=i===n-1&&n>1?c.accent:'#ffffff';g.fillText(txt,0,yy,603)}
    }
    g.restore()
  }
  const voiceCue=c.voice&&c.voiceText&&c.voiceVol>0&&u<c.voice.duration
  const sub=c.subs&&(voiceCue?captionAt([{s:0,e:c.voice.duration,text:c.voiceText}],u):captionAt(src.cues,t))
  if(sub){
    g.font='bold 41px Arial';g.textAlign='left';g.textBaseline='middle'
    const words=sub.words,lines=[[]];let width=0
    words.forEach((w,i)=>{const m=Math.min(g.measureText(w).width,560);if(width>0&&width+m>565){lines.push([]);width=0}lines.at(-1).push({w,i,m});width+=m+13})
    lines.forEach((line,j)=>{
      const width=line.reduce((s,q)=>s+q.m+13,0)-13,y=(split?1116:1008)-(lines.length-1-j)*58
      let x=(720-width)/2;g.fillStyle='#080911df';g.fillRect(x-15,y-29,width+30,58)
      for(const {w,i,m} of line){g.fillStyle=i===sub.idx?c.accent:'#fff';g.fillText(w,x,y,560);x+=m+13}
    })
  }
  if(c.progress){g.fillStyle=c.accent;g.fillRect(0,1271,720*u/du,9)}
  g.restore()
}

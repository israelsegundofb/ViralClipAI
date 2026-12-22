import {clamp,round,clock,seconds,subtitles,highlights,autoFX,fxNames} from './core.js'
import {parseMap,fromLink} from './cutmap.js'
import {coast,frame} from './paint.js'
import {soundContext,decode,overlayAudio,synthBed,route,effect} from './audio.js'
import {icon} from './icons.js'
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)]
const screen=$('#screen'),g=screen.getContext('2d',{alpha:false}),video=$('#source'),dialog=$('#dialog'),modal=$('#modal'),options=$('#options')
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const media=()=>import('./media.js')
let src,cuts,c,tab='clip',cursor=0,playing=false,stamp=0,raf,stopAudio,zoomed=false,
  lo=0,hi=0,job=null,toastTimer,outputUrl,undo=[],redo=[],drag,editStart,preListen
const report=(label,p)=>{if(!job)return;$('#jobLabel').textContent=label;const bar=$('#jobProgress');if(p==null)bar.removeAttribute('value');else bar.value=p}
function toast(s){clearTimeout(toastTimer);$('#toast').textContent=s;$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,4500)}
function open(body){
  pause()
  if(outputUrl){URL.revokeObjectURL(outputUrl);outputUrl=null}
  modal.innerHTML=body
  if(!dialog.open)dialog.showModal()
  modal.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>dialog.close())
}
function warn(msg){open('<h2>Verifique esta etapa</h2><p>'+esc(msg)+'</p><button data-close>Voltar ao editor</button>')}
function confirmStep(title,msg,yes,fn){
  open('<h2>'+esc(title)+'</h2><p>'+esc(msg)+'</p><button class="primary" id="yes">'+esc(yes)+'</button><button data-close>Cancelar</button>')
  $('#yes').onclick=()=>{dialog.close();fn()}
}
async function task(title,work,success){
  if(job)return
  pause();job=new AbortController()
  open('<h2>'+esc(title)+'</h2><p id="jobLabel">Preparando…</p><progress id="jobProgress" max="1"></progress><button id="cancel">Cancelar</button>')
  $('#cancel').onclick=()=>{job.abort();$('#cancel').disabled=true;report('Cancelando…')}
  const signal=job.signal
  try{
    const data=await work(signal)
    signal.throwIfAborted();dialog.close();success(data)
  }catch(e){dialog.close();if(!signal.aborted)warn(e.message||'Tente novamente.')}
  finally{job=null}
}
dialog.oncancel=e=>{if(job){e.preventDefault();job.abort()}}
dialog.onclose=()=>{if(!dialog.open)modal.querySelector('video')?.pause()}
function sample(){
  const scenes=[],canvas=document.createElement('canvas');canvas.width=108;canvas.height=192
  for(let t=0;t<96;t+=2){
    coast(canvas.getContext('2d'),t)
    scenes.push({t,change:[12,32,45,66,80].includes(t)?.39:.025,thumb:canvas.toDataURL('image/jpeg',.8)})
  }
  const levels=Float32Array.from({length:384},(_,i)=>.09+Math.abs(Math.sin(i*2.23)+Math.cos(i*.45))*.17+.38*Math.max(0,Math.cos((i-37)*Math.PI/64)))
  return {name:'Costa do Sol',duration:96,demo:true,levels,scenes,cues:[],bed:synthBed(96)}
}
function nearest(t){return src.scenes.reduce((a,b)=>Math.abs(a.t-t)<Math.abs(b.t-t)?a:b)}
function makeCuts(map){
  const out=map||highlights(src,Number($('#limit').value))
  return out.map((base,i)=>{
    const name=src.demo?['Fim de tarde','Últimos raios','Mar aberto','Céu de verão'][i%4]:base.title
    const snippet=src.cues.length&&base.reason==='Fala em destaque'?name.split(/\s+/).slice(0,8).join(' '):''
    const title=src.demo?['Fim de\ntarde','Últimos\nraios','Mar\naberto','Céu de\nverão'][i%4]:snippet
    const q={...base,name,title,x:.5,y:.44,zoom:1,fit:src.wide?'auto':'cover',track:null,reverse:false,size:.94,style:'impact',accent:'#c2f76d',
      whole:false,progress:true,subs:true,original:1,musicVol:.2,voiceVol:1,fxVol:.38,voice:null,music:null,
      tone:'clean',voiceId:'pt_BR-faber-medium',script:src.demo?'Quando o sol encosta no mar, o céu do Ceará muda de cor.':snippet?name.slice(0,320):'',custom:false}
    q.effects=autoFX(src,q)
    return q
  })
}
function reset(map,index=0){
  src.mapped=!!map;$('#loadMap').hidden=!!src.demo
  pause();undo=[];redo=[]
  cuts=makeCuts(map);choose(index)
  if(index)$('#choices').children[index]?.scrollIntoView({block:'nearest'})
  $('#filename').textContent=src.name;$('#badge').hidden=!src.demo
  $('#amount').textContent=cuts.length
  $('#mode').textContent=src.mapped?'Mapa de cortes • '+clock(src.duration):src.demo?'Demonstração • 01:36':(src.cues.length?'Falas + ':'')+(src.audio?'Áudio + cenas':'Cenas')+' • '+clock(src.duration)
  $('#transcribe').disabled=!!src.demo||!src.audio
  $('#transcribe').title=src.demo?'Importe um vídeo com áudio para transcrever':'Reconhecimento de voz local'
}
function choices(){
  $('#choices').innerHTML=cuts.map((q,i)=>'<button class="candidate '+(q===c?'on':'')+'" data-select="'+i+'"><img alt="" class="thumb" src="'+nearest(q.pivot).thumb+'"><div><small class="rank">CORTE '+String(i+1).padStart(2,'0')+' · '+Math.max(.1,Math.round((q.e-q.s)*10)/10).toLocaleString('pt-BR')+' s</small><strong title="'+esc(q.name)+'" class="truncate">'+esc(q.name)+'</strong><small>'+clock(q.s)+' — '+clock(q.e)+'</small></div></button>').join('')
}
$('#choices').onclick=e=>{const b=e.target.closest('[data-select]');if(b)choose(+b.dataset.select)}
function choose(i){
  pause();c=cuts[i];zoomed=false;cursor=c.s
  choices();panel();historyState();jump(c.s);timeline();scheduleTracking()
}
function tracked(){return c.track&&c.track.s<=c.s&&c.track.e>=c.e}
let trackTimer
function scheduleTracking(){
  clearTimeout(trackTimer)
  if(src.demo||c.fit!=='auto'||tracked())return
  trackTimer=setTimeout(()=>{if(!dialog.open&&!playing&&!drag)trackFaces()},370)
}
async function trackFaces(){
  if(src.demo||job||c.fit!=='auto'||tracked())return
  const cut=c
  let ok=false
  await task('Seguindo rostos',async signal=>{
    const {follow}=await import('./detect.js')
    return follow(src,cut.s,cut.e,signal,report)
  },data=>{
    ok=true;cut.track=data
    if(!data.seen)toast('Nenhum rosto encontrado. Mantive a cena inteira.')
    panel();paint()
  })
  if(!ok){cut.fit='contain';cut.zoom=1;cut.x=.5;panel();paint()}
}
function capture(){return {q:c,data:{...c,effects:c.effects.map(f=>({...f}))}}}
function historyState(){$('#undo').disabled=!undo.length;$('#redo').disabled=!redo.length}
function remember(snapshot=capture()){undo.push(snapshot);if(undo.length>24)undo.shift();redo=[];historyState()}
function restore(from,to){
  const last=from.pop();if(!last)return
  pause();c=last.q;to.push(capture());Object.assign(c,last.data);choose(cuts.indexOf(c))
}
$('#undo').onclick=()=>restore(undo,redo);$('#redo').onclick=()=>restore(redo,undo)
function paint(){
  if(!c)return
  frame(g,src,c,cursor,src.demo?null:video.readyState>=2?video:null)
  $('#elapsed').textContent=clock(cursor-c.s,true);$('#length').textContent=clock(c.e-c.s,true)
  $('#needle').style.left=clamp((cursor-lo)/(hi-lo||1)*100,0,100)+'%'
}
function jump(t){
  cursor=clamp(t,c.s,c.e)
  if(!src.demo)video.currentTime=Math.min(src.duration-.001,cursor)
  paint()
}
video.onseeked=paint;video.onloadeddata=paint
function pause(){
  if(!playing)return
  playing=false;cancelAnimationFrame(raf);video.pause();stopAudio?.();stopAudio=null
  $('#play').innerHTML=icon('play');$('#play').ariaLabel='Reproduzir'
}
async function toggle(){
  if(playing)return pause()
  if(c.fit==='auto'&&!tracked()){await trackFaces();return}
  try{preListen?.stop()}catch{}
  if(cursor>=c.e-.04)jump(c.s)
  const ctx=soundContext()
  playing=true;$('#play').innerHTML=icon('pause');$('#play').ariaLabel='Pausar'
  const at=cursor-c.s
  try{
    if(!src.demo){video.volume=c.original*duck(at);await video.play()}
    if(!playing)return
    stamp=ctx.currentTime-at
    const release=overlayAudio(ctx,c,at)
    const bed=src.demo?route(ctx,src.bed,cursor,c.e-cursor,c.original,ctx.currentTime,c.voiceVol?(c.voice?.duration||0)-at:0):null
    stopAudio=()=>{release();try{bed?.stop()}catch{}}
    tick()
  }catch(e){pause();if(e.name!=='AbortError')toast('Este navegador não conseguiu reproduzir o vídeo.')}
}
function duck(time){return c.voice&&c.voiceVol>0&&time<c.voice.duration ? .24 : 1}
function tick(){
  if(!playing)return
  cursor=src.demo?c.s+soundContext().currentTime-stamp:video.currentTime
  if(!src.demo)video.volume=c.original*duck(cursor-c.s)
  if(cursor>=c.e||(!src.demo&&video.ended)){pause();jump(c.e);return}
  paint();raf=requestAnimationFrame(tick)
}
$('#play').onclick=screen.onclick=toggle
function skip(t){pause();jump(cursor+t)}
$('#prev').onclick=()=>skip(-5);$('#next').onclick=()=>skip(5)
$('#full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('.viewer').requestFullscreen()}catch{toast('Tela cheia indisponível neste navegador.')}}
window.onkeydown=e=>{
  if(dialog.open||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return
  if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();toggle()}
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();skip((e.key==='ArrowLeft'?-1:1)*(e.shiftKey?1/30:1))}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?restore(redo,undo):restore(undo,redo)}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
function limitRange(start,end,which){
  const D=src.duration,min=Math.min(.35,D),cap=Math.min(90,Number($('#limit').value),D)
  if(which==='s')start=clamp(start,Math.max(0,end-cap),end-min)
  else if(which==='e')end=clamp(end,start+min,Math.min(D,start+cap))
  const delta=start-c.s
  c.s=start;c.e=Math.min(end,start+cap)
  c.pivot=clamp(c.pivot,c.s,c.e)
  if(c.custom)c.effects=c.effects.map(f=>({...f,t:round(f.t-(which==='both'?0:delta))})).filter(f=>f.t>=0&&f.t<c.e-c.s)
  else c.effects=c.tone==='off'?[]:autoFX(src,c,c.tone==='fun')
}
function timeline(freeze=false){
  const track=$('#track'),strip=$('#strip'),dpr=Math.min(2,devicePixelRatio||1)
  if(!freeze){
    const padding=(c.e-c.s)*.32
    lo=zoomed?Math.max(0,c.s-padding):0;hi=zoomed?Math.min(src.duration,c.e+padding):src.duration
  }
  const range=hi-lo,pos=t=>100*(t-lo)/range
  $('#window span').textContent=zoomed?'Ver tudo':'Aproximar corte'
  $('#rangeTime').textContent=clock(c.s,true)+' — '+clock(c.e,true)
  const w=strip.width=Math.max(1,Math.round(strip.clientWidth*dpr)),h=strip.height=Math.max(1,Math.round(strip.clientHeight*dpr))
  const x=strip.getContext('2d'),imH=Math.round(h*.58),iw=Math.max(35*dpr,imH*1.55)
  for(let i=0;i<w;i+=iw){
    const shot=nearest(lo+range*(i+iw*.5)/w)
    if(!shot.img){shot.img=new Image();shot.img.onload=()=>timeline(!!drag);shot.img.src=shot.thumb}
    const img=shot.img
    if(img.naturalWidth){
      const scale=Math.max(iw/img.width,imH/img.height)
      x.drawImage(img,(img.width-iw/scale)/2,(img.height-imH/scale)/2,iw/scale,imH/scale,i,0,iw,imH)
    }
  }
  x.fillStyle='#342d51';x.fillRect(0,imH,w,h-imH);x.fillStyle='#bba7ff'
  const max=src.levels.reduce((a,b)=>Math.max(a,b),.001)
  for(let i=0;i<w;i+=3*dpr){
    const t=lo+range*i/w,k=t*4,j=Math.floor(k),f=k-j
    const val=((src.levels[j]||0)*(1-f)+(src.levels[j+1]||0)*f)/max
    const dy=Math.max(1,val*(h-imH)*.89)
    x.fillRect(i,(h+imH-dy)/2,1.7*dpr,dy)
  }
  const a=pos(c.s),b=pos(c.e)
  x.fillStyle='#070911b8';x.fillRect(0,0,w*a/100,h);x.fillRect(w*b/100,0,w*(1-b/100),h)
  $('#region').style.left=a+'%';$('#region').style.right=100-b+'%'
  const steps=Math.max(2,Math.min(12,Math.floor(track.clientWidth/90)))
  $('#ruler').innerHTML=Array.from({length:steps+1},(_,i)=>'<span>'+clock(lo+range*i/steps,range<9)+'</span>').join('')
  $('#marks').innerHTML=c.effects.map(f=>'<span style="left:'+pos(c.s+f.t)+'%"></span>').join('')
  paint()
}
$('#window').onclick=()=>{zoomed=!zoomed;timeline()}
function timeAt(e){const r=$('#track').getBoundingClientRect();return lo+(hi-lo)*clamp((e.clientX-r.left)/r.width,0,1)}
$('#track').onpointerdown=e=>{
  pause();const id=e.target.id
  drag={id,x:e.clientX,at:timeAt(e),before:capture(),moved:false}
  $('#track').setPointerCapture(e.pointerId)
  if(id!=='start'&&id!=='end'){
    if(drag.at<c.s||drag.at>c.e){
      const d=c.e-c.s,begin=clamp(drag.at-d*.3,0,src.duration-d)
      limitRange(begin,begin+d,'both');drag.edited=true;timeline(true)
    }
    jump(drag.at)
  }
}
$('#track').onpointermove=e=>{
  if(!drag||Math.abs(e.clientX-drag.x)<2)return
  const {id,before}=drag,t=timeAt(e),q=before.data
  drag.moved=true
  if(id==='start'||id==='end'||id==='region'&&e.shiftKey){
    Object.assign(c,q)
    if(id==='start')limitRange(t,q.e,'s')
    else if(id==='end')limitRange(q.s,t,'e')
    else{const d=clamp(t-drag.at,-q.s,src.duration-q.e);limitRange(q.s+d,q.e+d,'both')}
    jump(id==='end'?c.e-.04:c.s);timeline(true);drag.edited=true
  }else jump(t)
}
$('#track').onpointerup=$('#track').onpointercancel=()=>{
  const old=drag;drag=null
  if(old?.edited){remember(old.before);panel();choices();timeline();scheduleTracking()}
}
for(const [id,k] of [['start','s'],['end','e']])$('#'+id).onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight'].includes(e.key))return
  e.preventDefault();e.stopPropagation();pause();remember()
  const d=e.key==='ArrowLeft'?-.1:.1
  limitRange(c.s+(k==='s'?d:0),c.e+(k==='e'?d:0),k)
  jump(k==='s'?c.s:c.e-.03);choices();panel();timeline();scheduleTracking()
}
window.addEventListener('resize',()=>timeline())
function range(key,label,min=0,max=100){
  const v=Math.round(c[key]*100)
  return '<div class="control"><div class="row spread"><label for="'+key+'">'+label+'</label><output>'+v+'%</output></div><input id="'+key+'" data-range="'+key+'" type="range" min="'+min+'" max="'+max+'" value="'+v+'"></div>'
}
const toggleField=(k,t)=>'<label class="switch">'+t+'<input type="checkbox" data-switch="'+k+'" '+(c[k]?'checked':'')+'></label>'
const segment=(k,choices)=>'<div class="seg">'+Object.entries(choices).map(([v,t])=>'<button class="'+(c[k]===v?'on':'')+'" data-k="'+k+'" data-value="'+v+'">'+t+'</button>').join('')+'</div>'
const action=(id,txt,ic='',cl='border')=>'<button class="wide '+cl+'" id="'+id+'">'+(ic?icon(ic):'')+txt+'</button>'
const hint=t=>'<p class="hint">'+t+'</p>'
const audioName=(b,name)=>b?hint(esc(name)+' · '+clock(b.duration,true)):''
function framingControls(){
  const modes={cover:'Preencher',contain:'Ajustar'}
  if(!src.demo)modes.auto='Rostos'
  let body=segment('fit',modes)
  if(c.fit!=='auto')return body+range('zoom','Zoom',100,220)+range('x','Posição horizontal')
  if(!tracked())return body+action('follow','Reenquadrar este corte','magic')
  body+=hint(c.track.split?'Dois rostos separados ficam um acima do outro. A pessoa da esquerda aparece primeiro por padrão.':c.track.seen?'Acompanha o rosto e mantém juntos os que cabem na cena.':'Nenhum rosto detectado. A cena inteira foi preservada.')
  if(c.track.split)body+=toggleField('reverse','Inverter topo e base')
  return body
}
function panel(){
  $$('.tabs button').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab))
  let html=''
  if(tab==='clip'){
    html='<div class="row spread"><h2>Ajustar corte</h2><span class="duration">'+(Math.round((c.e-c.s)*10)/10).toFixed(1).replace('.',',')+' s</span></div><div class="pair">'+
    ['s','e'].map(k=>'<div><label for="v'+k+'">'+(k==='s'?'Início':'Fim')+'</label><input class="timefield" id="v'+k+'" value="'+clock(c[k],true)+'" data-time="'+k+'"><button class="flat" data-here="'+k+'">Usar posição</button></div>').join('')+'</div><hr>'+
    '<h3>Enquadramento</h3>'+framingControls()+(c.note?hint(esc(c.note)):'')+
    '<hr><h3>Movimento</h3>'+segment('style',{impact:'Impacto',glide:'Suave',still:'Fixo'})+toggleField('progress','Barra de progresso')+
    action('newCut','Criar corte nesta posição','plus')
  }else if(tab==='text'){
    html='<h2>Texto de abertura</h2><textarea aria-label="Texto de abertura" data-field="title" rows="3" maxlength="80" placeholder="Escreva o título do corte">'+esc(c.title)+'</textarea>'+
      '<div class="row">'+['#c2f76d','#ffffff','#ffdf4a','#fb8b73','#a8beff','#d2a7ff'].map(v=>'<button aria-label="Cor '+v+'" data-k="accent" data-value="'+v+'" class="swatch '+(c.accent===v?'on':'')+'" style="--c:'+v+'"></button>').join('')+'</div>'+
      range('size','Tamanho',50,104)+range('y','Posição vertical')+toggleField('whole','Mostrar durante todo o corte')+'<hr><h3>Legendas animadas</h3>'+
      (src.cues.length||c.voice&&c.voiceText?toggleField('subs','Destacar palavra por palavra')+hint('O tempo das palavras é estimado dentro de cada frase.'+(c.voice&&c.voiceText?' A legenda da narração usa o roteiro gerado.':''))+(src.cues.length?action('editCaptions','Revisar legendas','type'):''):
      hint('Use a análise de falas ou importe um arquivo de legendas.'))+action('importSrt','Carregar SRT ou VTT','upload')
  }else if(tab==='sound'){
    html='<h2>Mixer de áudio</h2>'+range('original','Som do vídeo')+range('voiceVol','Narração')+range('fxVol','Efeitos sonoros')+range('musicVol','Trilha musical')+'<hr><h3>Trilha musical</h3>'+
      audioName(c.music,c.musicName)+action('addMusic',c.music?'Trocar música':'Importar música','upload')+(c.music?action('removeMusic','Remover música','','flat'):'')+hint('A trilha se repete até o fim do corte. A música e o áudio original diminuem durante a narração.')
  }else if(tab==='voice'){
    html='<h2>Narração em português</h2><textarea aria-label="Roteiro de narração" data-field="script" rows="5" maxlength="420" placeholder="Digite o que a voz deve falar…">'+esc(c.script)+'</textarea>'+
      '<label for="voiceId">Voz brasileira</label><select id="voiceId" class="wide"><option value="pt_BR-faber-medium">Faber</option><option value="pt_BR-edresson-low">Edresson</option></select>'+
      action('createVoice','Gerar narração','mic','primary')+hint('O primeiro uso baixa o modelo de voz. A geração é local. Para atualizar o áudio depois de editar o texto, gere novamente.')+
      action('addVoice','Importar minha voz','upload')+audioName(c.voice,c.voiceName)+
      (c.voice?range('voiceVol','Volume da voz')+action('listenVoice','Ouvir narração','play')+action('removeVoice','Remover narração','','flat')+(c.voice.duration>c.e-c.s?hint('A fala ultrapassa o corte. A parte final ficará de fora.'):''):'')
  }else{
    html='<h2>Efeitos sonoros</h2>'+segment('tone',{clean:'Leve',fun:'Humor',off:'Limpar'})+
      hint('Leve e Humor reposicionam os efeitos nas pausas e mudanças de cena. Use + para inserir no ponto atual.')+
      '<div class="fxgrid">'+Object.entries(fxNames).map(([id,label])=>'<div class="row"><button data-hear="'+id+'">'+icon('play')+label+'</button><button title="Inserir '+label+'" aria-label="Inserir '+label+'" data-add="'+id+'">'+icon('plus')+'</button></div>').join('')+'</div>'+
      range('fxVol','Volume dos efeitos')+'<hr><h3>Eventos no corte · segundos</h3>'+c.effects.map((e,i)=>'<div class="event"><div class="title">'+fxNames[e.id]+'<small>'+e.why+'</small></div><input type="number" aria-label="Tempo de '+fxNames[e.id]+'" data-move="'+i+'" min="0" step="0.05" value="'+e.t+'"><button class="plain icon" aria-label="Remover '+fxNames[e.id]+'" data-del="'+i+'">'+icon('x')+'</button></div>').join('')
  }
  options.innerHTML=html
  if($('#voiceId'))$('#voiceId').value=c.voiceId
}
$$('.tabs button').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;panel();options.scrollTop=0})
function updateTime(key,v){
  pause()
  if(!Number.isFinite(v)){toast('Use minutos e segundos, por exemplo 01:15.5.');panel();return}
  remember();limitRange(key==='s'?v:c.s,key==='e'?v:c.e,key)
  if(Math.abs(c[key]-v)>.06)toast('Ajustado aos limites do vídeo e à duração máxima do corte.')
  jump(key==='s'?c.s:c.e-.04);choices();timeline();panel();scheduleTracking()
}
options.onfocusin=e=>{if(e.target.matches('[data-range],[data-field]'))editStart=capture()}
options.onpointerdown=e=>{if(e.target.matches('[data-range]'))editStart=capture()}
options.oninput=e=>{
  const a=e.target,d=a.dataset
  if(d.range){pause();c[d.range]=+a.value/100;a.closest('.control').querySelector('output').textContent=a.value+'%';paint()}
  if(d.field){c[d.field]=a.value;if(d.field==='title'){pause();jump(c.s+.5)}}
}
options.onchange=e=>{
  const a=e.target,d=a.dataset
  if(d.range||d.field){if(editStart?.q===c)remember(editStart);editStart=capture();return}
  if(d.time){updateTime(d.time,seconds(a.value));return}
  pause();remember()
  if(d.switch)c[d.switch]=a.checked
  if(a.id==='voiceId')c.voiceId=a.value
  if(d.move!==undefined){const f=c.effects[+d.move];f.t=round(clamp(+a.value,0,Math.max(0,c.e-c.s-.05)));f.why='Manual';c.custom=true;panel();timeline()}
  paint()
}
options.onkeydown=e=>{if(e.key==='Enter'&&e.target.dataset.time)e.target.blur()}
function listen(b,volume){
  pause();try{preListen?.stop()}catch{}
  const ctx=soundContext();preListen=route(ctx,b,0,b.duration,volume,ctx.currentTime)
}
options.onclick=e=>{
  const a=e.target.closest('button');if(!a)return
  const d=a.dataset
  if(d.here){updateTime(d.here,cursor);return}
  if(d.hear){listen(effect(d.hear),c.fxVol);return}
  if(d.add||d.del!==undefined||d.k){
    pause();remember()
    if(d.k){
      c[d.k]=d.value
      if(d.k==='fit')scheduleTracking()
      if(d.k==='tone'){c.custom=false;c.effects=c.tone==='off'?[]:autoFX(src,c,c.tone==='fun')}
      if(d.k==='accent'||d.k==='style')jump(c.s+.45)
    }
    if(d.add){c.effects.push({id:d.add,t:round(clamp(cursor-c.s,0,c.e-c.s-.075)),why:'Manual'});c.custom=true;listen(effect(d.add),c.fxVol)}
    if(d.del!==undefined){c.effects.splice(+d.del,1);c.custom=true}
    panel();timeline();return
  }
  switch(a.id){
    case 'follow':trackFaces();break
    case 'addMusic':$('#musicFile').click();break
    case 'addVoice':$('#voiceFile').click();break
    case 'listenVoice':listen(c.voice,c.voiceVol);break
    case 'removeVoice':case 'removeMusic':pause();remember();c[a.id==='removeVoice'?'voice':'music']=null;panel();break
    case 'createVoice':narrate();break
    case 'importSrt':$('#capsFile').click();break
    case 'editCaptions':editCaptions();break
    case 'newCut':{
      const s=Math.min(cursor,Math.max(0,src.duration-1)),e=Math.min(src.duration,s+(+$('#limit').value))
      const q={...c,s,e,name:'Corte manual',pivot:s,custom:false,voice:null}
      q.effects=q.tone==='off'?[]:autoFX(src,q,q.tone==='fun')
      cuts.push(q);choose(cuts.length-1);$('#amount').textContent=cuts.length;$('#choices').lastElementChild.scrollIntoView({block:'nearest'});break
    }
  }
}
function editCaptions(){
  const cues=src.cues.filter(x=>x.s<c.e&&x.e>c.s)
  open('<h2>Revisar legendas</h2><div style="max-height:48vh;overflow:auto">'+cues.map(q=>'<label>'+clock(q.s,true)+'</label><textarea class="wide">'+esc(q.text)+'</textarea>').join('')+'</div><button class="primary" id="saveCaps">Aplicar ao vídeo</button><button data-close>Cancelar</button>')
  $('#saveCaps').onclick=()=>{
    $$('#modal textarea').forEach((t,i)=>{
      const old=cues[i].text,next=t.value.trim()
      if(old===next)return
      cues[i].text=next
      for(const cut of cuts){
        if(cut.name===old)cut.name=next||'Trecho selecionado'
        if(cut.script===old.slice(0,320))cut.script=next.slice(0,320)
        if(cut.title===old.split(/\s+/).slice(0,8).join(' '))cut.title=next.split(/\s+/).slice(0,8).join(' ')
        if(!cut.custom&&cut.tone!=='off')cut.effects=autoFX(src,cut,cut.tone==='fun')
      }
    })
    dialog.close();choices();panel();timeline()
  }
}
for(const k of ['voice','music'])$('#'+k+'File').onchange=e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return
  task('Lendo áudio',()=>decode(f),b=>{remember();if(k==='voice')c.voiceText='';c[k]=b;c[k+'Name']=f.name;panel();jump(c.s)})
}
function analyzer(signal,worker,data,title){
  return new Promise((resolve,reject)=>{
    const abort=()=>finish(()=>reject(new DOMException('Cancelado','AbortError')))
    const timer=setTimeout(()=>finish(()=>reject(Error('O modelo não respondeu. Verifique a conexão e tente novamente.'))),240000)
    function finish(cb){clearTimeout(timer);signal.removeEventListener('abort',abort);cb()}
    signal.addEventListener('abort',abort,{once:true})
    worker.onmessage=({data:r})=>{
      if('progress' in r)return report('Baixando modelo…',r.progress)
      if(r.working)return report(title)
      if(r.error)return finish(()=>reject(Error('Falha ao carregar ou executar o modelo. Você também pode importar sua voz ou legendas. '+r.error.slice(0,150))))
      finish(()=>resolve(r))
    }
    worker.onerror=()=>finish(()=>reject(Error('Não foi possível iniciar o modelo local. Verifique o acesso à internet e tente novamente.')))
    worker.postMessage(data,data.pcm?[data.pcm.buffer]:[])
  })
}
function narrate(){
  if(!c.script.trim()){toast('Escreva o texto da narração.');return}
  task('Gerando narração',async signal=>{
    const worker=new Worker(new URL('./speech.js',import.meta.url),{type:'module'})
    try{
      report('Carregando a voz brasileira…')
      const {wav}=await analyzer(signal,worker,{action:'voice',text:c.script.trim(),voice:c.voiceId},'Gerando voz…')
      return await decode(wav)
    }finally{worker.terminate()}
  },b=>{
    remember();c.voice=b;c.voiceText=c.script.trim();c.voiceName=c.voiceId.includes('faber')?'Faber':'Edresson';panel();jump(c.s)
    toast('Narração adicionada ao corte.');listen(b,c.voiceVol)
  })
}
function transcribe(precise,onlyClip=false){
  const begin=onlyClip?c.s:0,finish=onlyClip?c.e:src.duration
  task('Analisando falas',async signal=>{
    const {readAudio}=await media(),worker=new Worker(new URL('./speech.js',import.meta.url),{type:'module'})
    const cues=[]
    try{
      for(let t=begin;t<finish;t+=84){
        signal.throwIfAborted()
        const end=Math.min(finish,t+84),label='Transcrevendo '+clock(t)+' a '+clock(end)
        report(label,(t-begin)/(finish-begin))
        const b=await readAudio(src,t,end,16000,true,signal)
        const pcm=b.getChannelData(0).slice()
        const {chunks}=await analyzer(signal,worker,{action:'asr',pcm,precise},label)
        for(const x of chunks){
          let s=t+(x.timestamp[0]||0),e=Math.min(end,t+(x.timestamp[1]??end-t))
          if(e>s&&x.text.trim())cues.push({s,e,text:x.text.trim()})
        }
      }
    }finally{worker.terminate()}
    if(!cues.length)throw Error('Não encontrei falas. Os cortes existentes foram preservados.')
    return cues
  },data=>{
    if(onlyClip){
      const outside=src.cues.flatMap(q=>{
        if(q.e<=begin||q.s>=finish)return [q]
        return [...(q.s<begin?[{...q,e:begin}]:[]),...(q.e>finish?[{...q,s:finish}]:[])]
      })
      src.cues=[...outside,...data].sort((a,b)=>a.s-b.s)
      for(const cut of cuts)if(!cut.custom&&cut.tone!=='off'&&cut.s<finish&&cut.e>begin)cut.effects=autoFX(src,cut,cut.tone==='fun')
      c.subs=true;panel();timeline();scheduleTracking()
    }else{src.cues=data;reset()}
    toast('Revise a transcrição em Texto.')
  })
}
$('#transcribe').onclick=()=>{
  open('<h2>Analisar falas em português</h2><p>O reconhecimento é local. O primeiro uso baixa o modelo Whisper. Transcrever só o corte preserva seus ajustes. Analisar o vídeo inteiro substitui os cortes e o mapa CSV. Revise nomes e números antes de publicar.</p><label for="speechModel">Modelo de transcrição</label><select id="speechModel"><option value="base">Mais preciso · Whisper Base</option><option value="tiny">Mais rápido · Whisper Tiny</option></select><button class="primary" id="asrClip">Transcrever só este corte</button><button id="asr">Transcrever e selecionar cortes</button><button data-close>Cancelar</button>')
  $('#asrClip').onclick=()=>{const precise=$('#speechModel').value==='base';dialog.close();transcribe(precise,true)}
  $('#asr').onclick=()=>{const precise=$('#speechModel').value==='base';dialog.close();transcribe(precise)}
}
$('#loadMap').onclick=()=>$('#mapFile').click()
$('#mapFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f||src.demo)return
  try{
    if(f.size>2_000_000)throw Error('Use um CSV de até 2 MB.')
    const {cuts:rows,rejected}=parseMap(await f.text(),src.duration)
    if(rows.length>500)throw Error('Divida o mapa em arquivos de até 500 cortes.')
    confirmStep('Importar mapa de cortes',rows.length+' cortes de até 90 s. Confira se o vídeo tem o mesmo início do original. Isso substitui os cortes e ajustes atuais.'+(rejected?' Intervalos inválidos ou fora do vídeo ignorados — '+rejected+'.':''),'Usar mapa',()=>{
      currentLimit='90';$('#limit').value='90';tab='clip';reset(rows)
      $('#choices').scrollTop=0
    })
  }catch(error){warn(error.message)}
}
$('#loadCaps').onclick=()=>$('#capsFile').click()
$('#capsFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return
  const cues=subtitles(await f.text()).filter(q=>q.s<src.duration)
  if(!cues.length)return warn('Não encontrei legendas dentro da duração deste vídeo.')
  if(src.mapped){
    confirmStep('Aplicar ao mapa','As legendas serão substituídas. Seus horários e cortes serão mantidos.','Aplicar legendas',()=>{
      src.cues=cues
      for(const cut of cuts)if(!cut.custom&&cut.tone!=='off')cut.effects=autoFX(src,cut,cut.tone==='fun')
      panel();timeline();scheduleTracking()
    })
    return
  }
  confirmStep('Usar legendas','Os cortes serão recalculados com '+cues.length+' trechos de fala. Os ajustes atuais serão substituídos.','Aplicar legendas',()=>{src.cues=cues;reset()})
}
let currentLimit,limitChosen=false
$('#limit').onchange=e=>{
  const val=e.target.value;e.target.value=currentLimit
  const apply=()=>{limitChosen=true;currentLimit=val;$('#limit').value=val;reset()}
  if(!src.mapped&&!undo.length&&!cuts.some(q=>q.name==='Corte manual'))apply()
  else confirmStep('Recalcular cortes','A nova duração de até '+val+' segundos substituirá os ajustes atuais.','Recalcular',apply)
}
const preset=fromLink(location.hash)
function importFile(file){
  if(!file||job)return
  const run=()=>task('Identificando os destaques',async signal=>{
    report('Lendo o arquivo local…')
    const m=await media()
    const source=await m.inspect(file,report,signal)
    const url=URL.createObjectURL(file),test=document.createElement('video');test.muted=true;test.preload='auto'
    try{
      await new Promise((res,rej)=>{
        const timer=setTimeout(()=>rej(Error('Não foi possível abrir o vídeo.')),20000)
        test.onloadeddata=()=>{clearTimeout(timer);res()}
        test.onerror=()=>{clearTimeout(timer);rej(Error('O navegador não reproduz este formato. Use MP4 H.264.'))}
        test.src=url
      })
      signal.throwIfAborted()
      return {...source,url,wide:test.videoWidth>test.videoHeight}
    }catch(e){source.input.dispose();URL.revokeObjectURL(url);throw e}
    finally{test.removeAttribute('src');test.load()}
  },s=>{
    src.input?.dispose();if(src.url)URL.revokeObjectURL(src.url)
    const first=src.demo
    src=s;if(first&&currentLimit==='30'&&!limitChosen){currentLimit='90';$('#limit').value=currentLimit}
    video.src=s.url;video.preload='auto'
    video.onloadedmetadata=()=>{if(c)jump(c.s)}
    tab='clip'
    if(preset&&preset.cuts.every(q=>q.e<=s.duration)){
      currentLimit='90';$('#limit').value='90';reset(preset.cuts,preset.index)
      toast('Mapa aplicado. Confira a posição das falas antes de exportar.')
    }else{
      reset()
      toast(first&&preset?'O vídeo é curto demais para o mapa. Mostrando sugestões automáticas.':'Cortes selecionados. Para considerar o conteúdo falado, use Analisar falas.')
    }
    $('#drop b').textContent='Importar vídeo'
    $('#drop small').textContent='ou arraste um arquivo aqui'
  })
  if(src.demo)run()
  else confirmStep('Substituir o vídeo?','Os cortes atuais serão descartados quando o novo arquivo estiver pronto.','Importar vídeo',run)
}
$('#drop').onclick=()=>$('#file').click()
$('#file').onchange=e=>{importFile(e.target.files[0]);e.target.value=''}
window.ondragover=e=>{e.preventDefault();if(!dialog.open)$('#drag').hidden=false}
window.ondragleave=e=>{if(!e.relatedTarget)$('#drag').hidden=true}
window.ondrop=e=>{e.preventDefault();$('#drag').hidden=true;if(!dialog.open)importFile(e.dataTransfer.files[0])}
$('#export').onclick=()=>{
  pause()
  if(c.fit==='auto'&&!tracked()){trackFaces();return}
  open('<h2>Exportar corte '+(cuts.indexOf(c)+1)+'</h2><p>Vertical 9:16 · '+clock(c.e-c.s,true)+' · 30 fps<br>O vídeo será processado neste dispositivo.</p><label for="quality">Resolução</label><select id="quality"><option value="1080">1080 × 1920 · Full HD</option><option value="720">720 × 1280 · HD</option></select><p id="codec"></p><button id="make" class="primary" disabled>Preparando…</button><button data-close>Cancelar</button>')
  let version=0
  const prepare=async()=>{
    const request=++version,btn=$('#make'),label=$('#codec'),width=+$('#quality').value
    btn.disabled=true
    try{
      const m=await media(),config=await m.encoding(width)
      if(version!==request)return
      label.textContent=config.ext==='mp4'?'MP4 · H.264 + AAC':'WebM · '+config.codec.toUpperCase()+' + Opus. Este navegador não oferece MP4 com AAC.'
      btn.textContent='Gerar '+config.ext.toUpperCase();btn.disabled=false
      btn.onclick=()=>task('Exportando o corte',signal=>m.render(src,c,config,report,signal),({blob,duration})=>{
        const name=src.name.replace(/\.[^.]+$/,'').replace(/[^A-Za-zÀ-ÿ0-9-]+/g,'-').slice(0,52)+'-corte-'+(cuts.indexOf(c)+1)+'.'+config.ext
        const href=URL.createObjectURL(blob)
        open('<h2>Corte pronto</h2><video controls playsinline src="'+href+'"></video><p>'+width+' × '+config.height+' · '+duration.toFixed(2).replace('.',',')+' s · '+(blob.size/1e6).toFixed(1)+' MB</p><a class="primary" download="'+esc(name)+'" href="'+href+'">'+icon('download')+'Baixar '+config.ext.toUpperCase()+'</a><button data-close>Voltar ao editor</button>')
        outputUrl=href
      })
    }catch(e){label.textContent=e.message;btn.textContent='Exportação indisponível'}
  }
  $('#quality').onchange=prepare;prepare()
}
src=sample();currentLimit='30';$('#limit').value=currentLimit;reset()
if(preset){
  const sel=preset.cuts[preset.index]
  $('#drop b').textContent='Importar vídeo · '+preset.cuts.length+' cortes'
  $('#drop small').textContent='Escolha a gravação completa'
  $('#mode').textContent='Aguardando vídeo para aplicar o mapa'
  $('#badge').textContent='Exemplo'
  open('<h2>Mapa com '+preset.cuts.length+' cortes</h2><p>Selecione a gravação completa neste computador. O editor vai abrir no corte '+String(preset.index+1).padStart(2,'0')+' de '+clock(sel.s)+' a '+clock(sel.e)+'. Se o arquivo estiver no OneDrive, aguarde a sincronização.</p><button id="startMap" class="primary">Importar vídeo</button><button data-close>Ver demonstração</button>')
  $('#startMap').onclick=()=>{dialog.close();$('#file').click()}
}

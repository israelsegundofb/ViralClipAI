import {CanvasSink} from 'mediabunny'
import {planFrames,distinctFaces} from './focus.js'

let pending
async function detector(){
  const base='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14'
  const {FaceDetector,FilesetResolver}=await import(/* @vite-ignore */ base+'/vision_bundle.mjs')
  const vision=await FilesetResolver.forVisionTasks(base+'/wasm')
  const modelAssetPath='https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite'
  return FaceDetector.createFromOptions(vision,{baseOptions:{modelAssetPath,delegate:'CPU'},runningMode:'IMAGE',minDetectionConfidence:.50})
}
const surface=(w,h)=>{
  const c=document.createElement('canvas');c.width=w;c.height=h
  return c.getContext('2d',{willReadFrequently:true})
}
export async function follow(src,s,e,signal,report){
  report('Carregando o detector de rostos neste dispositivo…')
  let detect
  try{detect=await (pending??=detector())}catch{pending=null;throw Error('Não foi possível carregar o detector. Verifique a conexão e tente novamente ou use Ajustar.')}
  signal.throwIfAborted()
  const n=Math.max(2,Math.ceil((e-s)*4)),times=Array.from({length:n},(_,i)=>s+(e-s)*(i+.42)/n)
  const sink=new CanvasSink(src.video,{width:640,poolSize:2}),samples=[]
  const tiny=surface(24,14)
  let prev,g,tile,ratio
  for await(const image of sink.canvasesAtTimestamps(times)){
    signal.throwIfAborted()
    const t=times[samples.length]
    if(!image){samples.push({t,faces:[]});continue}
    const {canvas}=image,{width:w,height:h}=canvas
    if(!g){ratio=w/h;g=surface(w,h);tile=surface(Math.round(w*.57),h)}
    g.drawImage(canvas,0,0)
    tiny.drawImage(canvas,0,0,24,14)
    const pixels=tiny.getImageData(0,0,24,14).data
    let diff=0
    if(prev)for(let j=0;j<pixels.length;j+=4)diff+=Math.abs(pixels[j+1]-prev[j+1])
    prev=pixels
    const raw=[]
    function scan(view,offset){
      for(const d of detect.detect(view).detections){
        const b=d.boundingBox
        if(!b)continue
        const cx=b.originX+b.width/2
        if(view!==g.canvas&&((offset>0&&cx<b.width*.45)||(!offset&&cx>view.width-b.width*.45)))continue
        raw.push({x:(offset+cx)/w,y:(b.originY+b.height/2)/h,w:b.width/w,h:b.height/h,score:d.categories[0].score})
      }
    }
    scan(g.canvas,0)
    // A full wide shot often makes a guest too small for the short-range model.
    if(ratio>1.24&&raw.length<2){
      for(const left of [0,w-tile.canvas.width]){
        tile.drawImage(canvas,-left,0);scan(tile.canvas,left)
      }
    }
    samples.push({t,cut:diff/(24*14)>36,faces:distinctFaces(raw)})
    report('Reenquadrando o corte · '+Math.round(samples.length/n*100)+'%',samples.length/n)
    if(samples.length%4===0)await new Promise(resolve=>setTimeout(resolve,0))
  }
  if(!g)throw Error('Não foi possível ler as imagens deste corte.')
  const frames=planFrames(samples,ratio)
  return {s,e,frames,split:frames.some(f=>f.kind==='split'),seen:samples.some(v=>v.faces.length)}
}

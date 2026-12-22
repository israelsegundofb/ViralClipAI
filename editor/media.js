import {Input,BlobSource,ALL_FORMATS,AudioBufferSink,CanvasSink,Output,BufferTarget,Mp4OutputFormat,WebMOutputFormat,CanvasSource,AudioBufferSource,canEncodeVideo,canEncodeAudio} from 'mediabunny'
import {mix} from './audio.js'
import {frame} from './paint.js'
import {clamp} from './core.js'

function check(signal){signal?.throwIfAborted()}
export async function inspect(file,report,signal){
  const input=new Input({formats:ALL_FORMATS,source:new BlobSource(file)})
  try{
    const video=await input.getPrimaryVideoTrack(), audio=await input.getPrimaryAudioTrack()
    if(!video||!await video.canDecode())throw Error('Vídeo incompatível. Use MP4 com vídeo H.264 ou WebM no Chrome atualizado.')
    if(audio&&!await audio.canDecode())throw Error('Não foi possível ler a faixa de áudio. Converta o áudio para AAC ou Opus e tente novamente.')
    const duration=await video.computeDuration()
    if(!Number.isFinite(duration)||duration<.1)throw Error('O vídeo não tem uma duração válida.')
    const src={input,video,audio,duration,name:file.name,cues:[],scenes:[],levels:new Float32Array(Math.ceil(duration*4))}
    if(audio){
      const counts=new Uint32Array(src.levels.length)
      for await(const {buffer,timestamp} of new AudioBufferSink(audio).buffers()){
        check(signal)
        const ch=buffer.getChannelData(0)
        for(let i=0;i<ch.length;i+=5){
          const n=Math.floor((timestamp+i/buffer.sampleRate)*4)
          if(n>=0&&n<counts.length){src.levels[n]+=ch[i]*ch[i];counts[n]++}
        }
        report('Analisando áudio e pausas',.48*clamp(timestamp/duration,0,1))
      }
      src.levels.forEach((v,i)=>src.levels[i]=Math.sqrt(v/Math.max(1,counts[i])))
    }
    const n=Math.max(2,Math.min(160,Math.ceil(duration*1.25)))
    const times=Array.from({length:n},(_,i)=>duration*(i+.3)/n)
    const sink=new CanvasSink(video,{width:144,height:90,fit:'contain',poolSize:2})
    const small=document.createElement('canvas');small.width=144;small.height=90
    const g=small.getContext('2d',{willReadFrequently:true})
    let prev,k=0
    for await(const image of sink.canvasesAtTimestamps(times)){
      check(signal)
      if(image){
        g.drawImage(image.canvas,0,0)
        const pixels=g.getImageData(0,0,144,90).data
        let diff=0
        if(prev)for(let i=0;i<pixels.length;i+=48)diff+=Math.abs(pixels[i]-prev[i])+Math.abs(pixels[i+1]-prev[i+1])+Math.abs(pixels[i+2]-prev[i+2])
        src.scenes.push({t:times[k],change:diff/(pixels.length/48*3*255),thumb:small.toDataURL('image/jpeg',.76)})
        prev=pixels
      }
      report('Comparando cenas e movimentos',.48+.52*(++k/n))
    }
    if(!src.scenes.length)throw Error('Não encontrei quadros legíveis neste vídeo.')
    return src
  }catch(e){input.dispose();throw e}
}
// Decode only the requested span, including streams too long to fit into a single AudioBuffer.
export async function readAudio(src,start,end,rate,mono,signal){
  if(!src.audio)return null
  const b=new AudioBuffer({sampleRate:rate,numberOfChannels:mono?1:2,length:Math.max(1,Math.ceil((end-start)*rate))})
  const out=Array.from({length:b.numberOfChannels},(_,i)=>b.getChannelData(i))
  const sink=new AudioBufferSink(src.audio)
  for await(const {buffer,timestamp,duration} of sink.buffers(Math.max(0,start-.5),end)){
    check(signal)
    const x=(timestamp-start)*rate,ratio=buffer.sampleRate/rate
    const l=buffer.getChannelData(0),r=buffer.numberOfChannels>1?buffer.getChannelData(1):l
    const from=Math.max(0,Math.ceil(x)),to=Math.min(b.length,Math.ceil(x+duration*rate))
    for(let i=from;i<to;i++){
      const p=(i-x)*ratio,j=clamp(Math.floor(p),0,l.length-1),k=Math.min(j+1,l.length-1),f=p-j
      const a=l[j]+(l[k]-l[j])*f,z=r[j]+(r[k]-r[j])*f
      out[0][i]=mono?(a+z)/2:a
      if(!mono)out[1][i]=z
    }
  }
  return b
}
export async function encoding(width){
  const opts={width,height:width*16/9,bitrate:width===1080?7_500_000:4_100_000}
  for(const [codec,audio,ext] of [['avc','aac','mp4'],['vp9','opus','webm'],['vp8','opus','webm']]){
    if(await canEncodeVideo(codec,opts)&&await canEncodeAudio(audio,{numberOfChannels:2,sampleRate:48000,bitrate:160000}))return {...opts,codec,audio,ext}
  }
  throw Error('Este navegador não tem codificador compatível. Tente o Chrome ou Edge atualizado no computador.')
}
export async function render(src,c,config,report,signal){
  const {width,height,bitrate,codec,audio,ext}=config, fps=30
  // AAC encoders can add up to several packets at flush (over two frames on macOS).
  // Use an integer number of frames and check the muxed container before offering it.
  const count=Math.max(1,Math.min(90*fps-4,Math.floor((c.e-c.s)*fps+.00001))),du=count/fps
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height
  const g=canvas.getContext('2d',{alpha:false})
  report('Preparando o áudio',0)
  let orig=null
  if(src.demo){
    orig=new AudioBuffer({sampleRate:src.bed.sampleRate,numberOfChannels:1,length:Math.ceil(du*src.bed.sampleRate)})
    orig.copyToChannel(src.bed.getChannelData(0).subarray(Math.floor(c.s*src.bed.sampleRate),Math.ceil(c.e*src.bed.sampleRate)),0)
  }else if(c.original)orig=await readAudio(src,c.s,c.s+du,48000,false,signal)
  check(signal)
  const sound=await mix(c,orig,du)
  const target=new BufferTarget()
  const out=new Output({format:ext==='mp4'?new Mp4OutputFormat({fastStart:'in-memory'}):new WebMOutputFormat(),target})
  const vs=new CanvasSource(canvas,{codec,bitrate,keyFrameInterval:2}),as=new AudioBufferSource({codec:audio,bitrate:160000})
  out.addVideoTrack(vs,{frameRate:fps});out.addAudioTrack(as)
  await out.start()
  try{
    const stamps=Array.from({length:count},(_,i)=>c.s+i/fps)
    const images=src.demo?stamps:new CanvasSink(src.video,{poolSize:3}).canvasesAtTimestamps(stamps)
    let i=0,last=null
    // Interleave audio and video to bound the muxer's queue.
    for await(const img of images){
      check(signal)
      if(img?.canvas)last=img.canvas
      if(!src.demo&&!last)last=(await new CanvasSink(src.video).getCanvas(Math.min(c.e,c.s+.12)))?.canvas
      if(!src.demo&&!last)throw Error('O primeiro quadro não pôde ser decodificado. Ajuste o início do corte.')
      frame(g,src,c,stamps[i],last)
      await vs.add(i/fps,1/fps)
      if(i%15===0){
        const offset=i*1600,length=Math.min(15*1600,sound.length-offset)
        const part=new AudioBuffer({length,numberOfChannels:2,sampleRate:48000})
        for(let n=0;n<2;n++)part.copyToChannel(sound.getChannelData(n).subarray(offset,offset+length),n)
        await as.add(part)
      }
      report('Exportando em '+ext.toUpperCase(),++i/count)
      if(i%10===0)await new Promise(resolve=>setTimeout(resolve,0))
    }
    if(i!==count)throw Error('A leitura terminou antes do fim do corte.')
    vs.close();as.close();await out.finalize()
    const blob=new Blob([target.buffer],{type:'video/'+ext})
    const probe=new Input({formats:ALL_FORMATS,source:new BlobSource(blob)})
    try{
      const track=await probe.getPrimaryVideoTrack(),audioTrack=await probe.getPrimaryAudioTrack()
      const duration=await probe.computeDuration()
      if(!track||!audioTrack)throw Error('Faltou uma faixa de vídeo ou áudio na exportação.')
      if(!Number.isFinite(duration)||duration>90.0001||Math.abs(duration-du)>.15)throw Error('Duração inválida após a exportação ('+duration.toFixed(3)+' s). Reduza o fim em 0,2 s e tente de novo.')
      return {blob,duration}
    }finally{probe.dispose()}
  }catch(e){if(out.state==='started')await out.cancel().catch(()=>{});throw e}
}

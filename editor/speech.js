// Runs in a dedicated worker. Model files are downloaded only on request.
let recognizer
self.onmessage=async ({data})=>{
  try{
    if(data.action==='voice'){
      const url='https://cdn.jsdelivr.net/npm/@diffusionstudio/vits-web@1.0.3/+esm'
      const tts=await import(/* @vite-ignore */ url)
      const wav=await tts.predict({voiceId:data.voice,text:data.text},p=>{
        if(p.total>0)postMessage({progress:p.loaded/p.total})
      })
      postMessage({wav})
    }else{
      if(!recognizer){
        const url='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js'
        const {pipeline,env}=await import(/* @vite-ignore */ url)
        env.allowLocalModels=false
        env.backends.onnx.wasm.numThreads=1
        recognizer=await pipeline('automatic-speech-recognition',data.precise?'Xenova/whisper-base':'Xenova/whisper-tiny',{
          device:'wasm',dtype:'q8',progress_callback:p=>{
            if(p.status==='progress')postMessage({progress:p.progress/100})
          }
        })
      }
      postMessage({working:true})
      const result=await recognizer(data.pcm,{language:'portuguese',task:'transcribe',return_timestamps:true,chunk_length_s:28,stride_length_s:4})
      postMessage({chunks:result.chunks||[]})
    }
  }catch(err){postMessage({error:err.message||'Modelo indisponível'})}
}

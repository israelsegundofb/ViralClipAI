import {clamp} from './core.js'

// All coordinates are relative to the uncropped frame. No identity descriptors are stored.
export function distinctFaces(raw){
  const found=[]
  for(const f of raw.filter(f=>f.w>.025&&f.h>.045&&f.x>=0&&f.x<=1&&f.y>=0&&f.y<=1).sort((a,b)=>b.score-a.score)){
    if(!found.some(a=>Math.hypot((a.x-f.x)/Math.max(a.w,f.w),(a.y-f.y)/Math.max(a.h,f.h))<.59))found.push(f)
  }
  return found.sort((a,b)=>a.x-b.x)
}
const lerp=(a,b,f)=>a+(b-a)*f
const blend=(a,b,f)=>({x:lerp(a.x,b.x,f),y:lerp(a.y,b.y,f),w:lerp(a.w,b.w,f),h:lerp(a.h,b.h,f)})
function layout(faces,ratio){
  if(!faces.length||faces.length>2)return {kind:'wide',boxes:[]}
  const [a,b]=faces,view=9/16/ratio
  if(!b)return a.w*1.18>view?{kind:'wide',boxes:[]}:{kind:'one',boxes:[a]}
  const left=Math.min(a.x-.64*a.w,b.x-.64*b.w),right=Math.max(a.x+.64*a.w,b.x+.64*b.w)
  if(right-left<=view)return {kind:'pair',boxes:[{x:(left+right)/2,y:(a.y+b.y)/2,w:right-left,h:Math.max(a.h,b.h)}]}
  if(b.x-a.x<.20||Math.max(a.h,b.h)>.57||ratio<1)return {kind:'wide',boxes:[]}
  return {kind:'split',boxes:faces}
}
export function planFrames(samples,ratio){
  const frames=[]
  let last
  for(let i=0;i<samples.length;i++){
    const q=samples[i],prev=samples[i-1],next=samples[i+1]
    let faces=q.faces
    // Bridge a lost detection and reject a single extra box within one shot.
    if(prev&&next&&!q.cut&&!next.cut&&prev.faces.length===next.faces.length&&faces.length!==prev.faces.length){
      faces=prev.faces.map((a,j)=>blend(a,next.faces[j],.5))
    }
    const pick=layout(faces,ratio)
    const jump=!!q.cut||!last||last.kind!==pick.kind||pick.boxes.some((box,j)=>Math.abs(box.x-last.boxes[j].x)>.19)
    if(!jump)pick.boxes=pick.boxes.map((b,j)=>blend(last.boxes[j],b,Math.abs(last.boxes[j].x-b.x)>.05?.8:.52))
    last={t:q.t,...pick,jump}
    frames.push(last)
  }
  return frames
}
export function framingAt(frames,t){
  if(!frames?.length)return null
  let lo=0,hi=frames.length
  while(lo<hi){const mid=(lo+hi)>>1;if(frames[mid].t<=t)lo=mid+1;else hi=mid}
  const a=frames[lo-1],b=frames[lo]
  if(!a||!b)return a||b
  const f=(t-a.t)/(b.t-a.t)
  if(b.jump)return f<.5?a:b
  return {...a,boxes:a.boxes.map((box,i)=>blend(box,b.boxes[i],f))}
}

// Pixel rectangles shared by the preview and the final encoder.
export function rectangles(pick,w,h,W,H,reverse=false){
  if(pick.kind==='wide')return []
  const split=pick.kind==='split',height=split?H/2:H
  const boxes=reverse?[...pick.boxes].reverse():pick.boxes
  return boxes.map((b,i)=>{
    const other=boxes[1-i]
    const mid=split?w*(b.x+other.x)/2:0
    const width=split?Math.min(w*.5,h*W/height,b.x<other.x?mid:w-mid):Math.min(w,h*W/height)
    const dh=width*height/W
    // Keep the other face out of this panel without clipping at the image edge.
    let x=clamp(w*b.x-width/2,0,w-width)
    if(split&&other){
      x=b.x<other.x?Math.min(x,Math.max(0,mid-width)):Math.max(x,Math.min(w-width,mid))
    }
    const y=clamp(h*b.y-dh*.41,0,h-dh)
    return {x,y,width,dh,top:height*i,height}
  })
}

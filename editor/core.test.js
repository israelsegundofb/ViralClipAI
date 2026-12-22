import test from 'node:test'
import assert from 'node:assert/strict'
import {autoFX,captionAt,highlights,subtitles} from './core.js'

const cues=subtitles('1\n00:01:04,000 --> 00:01:07,200\nOpa, errei!\n\n2\n00:01:08.050 --> 00:01:09.000\nO prefeito anunciou 500 escolas.')
test('Respeita os limites, incluso em fontes curtas e longas',()=>{
  for(const duration of [.1,.3,2,8,15.1,30,45,75,90,90.1,105,320,905,3600,7199.99]){
    for(const limit of [15,30,60,90]){
      const levels=Float32Array.from({length:Math.ceil(duration*4)},(_,i)=>i>270&&i<315?.8:.01)
      const cuts=highlights({duration,levels,scenes:[{t:65,change:.8}],cues},limit)
      assert.ok(cuts.length)
      for(const q of cuts)assert.ok(q.s>=0&&q.e<=duration&&q.e-q.s<=limit+.0001&&q.e>q.s)
      if(duration>90)assert.ok(cuts.some(q=>q.s<68&&q.e>=65))
    }
  }
})
test('Reconhece SRT e VTT, sincroniza a reação após a fala',()=>{
  assert.equal(cues.length,2)
  assert.equal(captionAt(cues,65).words[0],'Opa,')
  const fx=autoFX({levels:[],cues,scenes:[]},{s:53,e:78,pivot:68},true)
  assert.equal(fx[1].id,'fail')
  assert.ok(fx[1].t+53>=cues[0].e && fx[1].t+53<cues[1].s)
})

test('Sugere também um momento curto caso o arquivo já esteja dentro do limite',()=>{
  const cuts=highlights({duration:80,levels:[],scenes:[{t:50,change:.9}],cues:[]},90)
  assert.equal(cuts.length,2)
  assert.ok(cuts[0].s<=50&&cuts[0].e>=50&&cuts[0].e-cuts[0].s<80)
  assert.equal(cuts[1].e,80)
})

import {distinctFaces,planFrames,framingAt,rectangles} from './focus.js'
import {parseMap,fromLink} from './cutmap.js'
const face=x=>({x,y:.36,w:.10,h:.18,score:.8})
const layout=(...faces)=>planFrames([{t:10,faces}],16/9)[0]
test('Rostos juntos, separados e cenas de grupo em 1920 × 1080',()=>{
  const duo=layout(face(.2),face(.78))
  assert.equal(duo.kind,'split')
  for(const reverse of [true,false]){
    const rects=rectangles(duo,1920,1080,1080,1920,reverse)
    for(const [i,r] of rects.entries()){
      const x=duo.boxes[reverse?1-i:i].x*1920
      assert.ok(x>r.x&&x<r.x+r.width)
      assert.ok(r.x>=0&&r.y>=0&&r.x+r.width<=1920&&r.y+r.dh<=1080)
      assert.equal(r.top,i*960)
      assert.equal(r.width/r.dh,1080/960)
    }
  }
  assert.equal(layout(face(.49),face(.61)).kind,'pair')
  assert.equal(layout(face(.2),face(.42),face(.8)).kind,'wide')
  assert.equal(layout().kind,'wide')
  assert.equal(distinctFaces([face(.2),face(.21),face(.8)]).length,2)
})
test('Acompanha movimento, evita uma perda isolada e não desliza na troca de câmera',()=>{
  const moves=planFrames([.15,null,.26,.84].map((x,i)=>({t:i/4,faces:x?[face(x)]:[],cut:i===3})),16/9)
  assert.ok(moves.every(f=>f.kind==='one'))
  assert.ok(framingAt(moves,.31).boxes[0].x>.15)
  assert.equal(framingAt(moves,.7).boxes[0].x,.84)
  const rect=rectangles(framingAt(moves,.72),1920,1080,1080,1920)[0]
  assert.equal(rect.width,607.5)
  assert.ok(Math.abs(rect.x+rect.width/2-1920*.84)<1)
})
test('CSV e links de edição mantêm horários absolutos e rejeitam intervalos inválidos',()=>{
  const {cuts,rejected}=parseMap('\uFEFFNº,Entrada,Saída,Tema\r\n1,00:06:36,00:08:06,"Um, dois"\r\n2,0,91,Longo\r\n3,2000,2080,Fora',900)
  assert.equal(cuts.length,1);assert.equal(rejected,2)
  assert.equal(cuts[0].title,'Um, dois');assert.equal(cuts[0].s,396);assert.equal(cuts[0].e,486)
  assert.equal(parseMap('Início;Fim;Título\n1;3;Oi',6).cuts[0].title,'Oi')
  assert.equal(fromLink('#cortes=1&duracao=91'),null)
  const p=fromLink('#cortes=102,217,303,396&selecionar=4')
  assert.equal(p.cuts[p.index].s,396)
  assert.equal(p.cuts[p.index].e,486)
})

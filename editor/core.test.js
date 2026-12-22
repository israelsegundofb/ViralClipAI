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

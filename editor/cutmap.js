import {seconds} from './core.js'

function parseRows(text,sep){
  const rows=[]
  let row=[],cell='',quoted=false
  for(let i=0;i<text.length;i++){
    const ch=text[i]
    if(ch==='"'){
      if(quoted&&text[i+1]==='"'){cell+='"';i++}
      else quoted=!quoted
    }else if(!quoted&&(ch===sep||ch==='\n')){
      row.push(cell.trim());cell=''
      if(ch==='\n'){rows.push(row);row=[]}
    }else if(ch!=='\r')cell+=ch
  }
  if(quoted)throw Error('Há aspas abertas no CSV.')
  if(row.length||cell)rows.push([...row,cell.trim()])
  return rows
}
export function parseMap(text,duration){
  const first=text.split(/\r?\n/,1)[0]
  const sep=[',',';','\t'].sort((a,b)=>first.split(b).length-first.split(a).length)[0]
  const [headers,...rows]=parseRows(text.replace(/^\uFEFF/,''),sep)
  const cols=headers?.map(s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''))||[]
  const column=names=>cols.findIndex(v=>names.includes(v))
  const start=column(['inicio','entrada','start']),end=column(['fim','saida','end']),title=column(['tema','titulo','title']),note=column(['orientacao','nota'])
  if(start<0||end<0)throw Error('O CSV precisa das colunas Entrada e Saída. Use 00:06:36 ou 06:36.')
  const cuts=[]
  let rejected=0
  for(const row of rows){
    if(!row.some(Boolean))continue
    const s=seconds(row[start]||''),e=seconds(row[end]||'')
    if(!(s>=0&&e>s&&e<=duration+.05&&e-s<=90.0001)){rejected++;continue}
    cuts.push({s,e:Math.min(e,duration),pivot:(s+e)/2,title:row[title]?.slice(0,180)||'Corte do mapa',note:row[note]?.slice(0,450)||'',reason:'Mapa CSV'})
  }
  if(!cuts.length)throw Error('Nenhum intervalo válido de até 90 s neste vídeo. Importe o arquivo original com a mesma minutagem do mapa.')
  return {cuts,rejected}
}

export function fromLink(hash){
  const args=new URLSearchParams(hash.replace(/^#/,''))
  const starts=args.get('cortes')?.split(',')||[]
  const span=Number(args.get('duracao')??90)
  if(!starts.length||starts.length>500||!(span>=.35&&span<=90)||!starts.every(s=>/^\d{1,6}(\.\d{1,3})?$/.test(s)))return null
  const cuts=starts.map((s,i)=>({s:+s,e:+s+span,pivot:+s+span/2,title:'Trecho '+String(i+1).padStart(2,'0'),reason:'Mapa do link'}))
  const pick=Number(args.get('selecionar'))-1
  return {cuts,index:Number.isInteger(pick)&&pick>=0&&pick<cuts.length?pick:0}
}

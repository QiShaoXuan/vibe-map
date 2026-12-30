import test from 'node:test'
import assert from 'node:assert/strict'
import {crc32,inflateSync,inflateRawSync} from 'node:zlib'
import {exportPlate} from '../../src/render/plate.ts'

const map=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 750" width="960" height="750" stroke-linejoin="round"><rect width="100%" height="100%" fill="#fafafa"/>
<g opacity=".42"><path d="M0 0 L10 12 L21 0Z" fill="rgba(255,0,0,.5)" stroke="#22222280" stroke-width="0.5" stroke-dasharray="none"/></g>
<path d="M0 0 Q30 60 90 0" fill="none" stroke="#444444" stroke-width="1" stroke-dasharray="3 4"/>
<rect x="1" y="2" width="100" height="14" rx="3" fill="#fafafaf5" stroke="#2222222b" stroke-width=".6"/>
<text x="4" y="8" fill="#333333" text-anchor="start" dominant-baseline="central" style="font:700 10px system-ui, sans-serif;paint-order:stroke;stroke:#fafafa;stroke-width:4">&lt;lib&amp;&gt; · 18L</text></svg>`

async function extract(archive){
  assert.equal(archive.type,'application/zip')
  const data=Buffer.from(await archive.arrayBuffer())
  const end=data.length-22
  assert.equal(data.readUInt32LE(end),0x06054b50)
  assert.equal(data.readUInt16LE(end+10),2)
  let pos=data.readUInt32LE(end+16)
  const files={}
  while(pos<end){
    assert.equal(data.readUInt32LE(pos),0x02014b50)
    const start=data.readUInt32LE(pos+42)
    assert.equal(data.readUInt32LE(start),0x04034b50)
    const nameLength=data.readUInt16LE(pos+28)
    const name=data.toString('utf8',pos+46,pos+46+nameLength)
    const offset=start+30+nameLength
    const payload=data.subarray(offset,offset+data.readUInt32LE(pos+20))
    files[name]=data.readUInt16LE(pos+10)===8?inflateRawSync(payload):payload
    assert.equal(files[name].length,data.readUInt32LE(pos+24))
    assert.equal(crc32(files[name]),data.readUInt32LE(pos+16))
    pos+=46+nameLength
  }
  return files
}

function parsePDF(file){
  const src=file.toString('latin1')
  assert.match(src,/^%PDF-1.7/)
  const xref=+src.match(/startxref\n(\d+)\n%%EOF\n$/)[1]
  const lines=src.slice(xref).split('\n')
  assert.equal(lines[0],'xref')
  const count=Number(lines[1].split(' ')[1])
  for(let i=1;i<count;i++){
    const offset=Number(lines[2+i].split(' ')[0])
    assert.ok(src.slice(offset).startsWith(i+' 0 obj\n'))
  }
  assert.match(src,/\/Count 1\b/)
  const [,w,h]=src.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/)
  assert.ok(Math.abs(w*25.4/72-841)<.001&&Math.abs(h*25.4/72-594)<.001)
  const start=src.indexOf('stream\n')+7
  const data=file.subarray(start,start+Number(src.match(/\/Length (\d+)/)[1]))
  const commands=(src.includes('/FlateDecode')?inflateSync(data):data).toString('latin1')
  assert.doesNotMatch(commands,/NaN|undefined|Infinity/)
  return {commands,src}
}

test('A1 ZIP 包含实体尺寸 SVG、独立 PDF，保留矢量、裁剪、透明度与图签',async()=>{
  const files=await extract(await exportPlate(map,{repo:'中文 <&>',rev:'HEAD'}))
  assert.deepEqual(Object.keys(files),['vibemap-A1.svg','vibemap-A1.pdf'])
  const svg=files['vibemap-A1.svg'].toString()
  assert.match(svg,/width="841mm" height="594mm" viewBox="0 0 841 594"/)
  assert.match(svg,/中文 &lt;&amp;&gt;/)
  assert.match(svg,/100 mm/)
  assert.match(svg,/viewBox="0 0 960 750" overflow="hidden"/)
  assert.match(svg,/M0 0 Q30 60 90 0/)
  const {commands,src}=parsePDF(files['vibemap-A1.pdf'])
  assert.match(src,/\/ca 0.21 \/CA 0.210824/)
  assert.match(commands,/0 0 960 750 re W n/)
  assert.match(commands,/0 0 m 10 12 l 21 0 l h/)
  assert.match(commands,/0 0 m 20 40 50 40 90 0 c/)
  assert.match(commands,/\[3 4\] 0 d/)
  assert.match(commands,/4e2d6587/)
  assert.match(commands,/3c6c6962263e20b72031384c/)
})

test('浏览器内嵌中文字形，无压缩降级仍可解包并读取 PDF',async t=>{
  const old=globalThis.CompressionStream
  t.after(()=>{globalThis.CompressionStream=old;delete globalThis.document})
  globalThis.CompressionStream=undefined
  const ctx={measureText:()=>({width:96}),fillText(){},getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4).fill(255)})}
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  const files=await extract(await exportPlate(map,{repo:'中'}))
  const {commands,src}=parsePDF(files['vibemap-A1.pdf'])
  assert.match(commands,/\/ActualText <FEFF4e2d>/)
  assert.match(commands,/\/IM true .*ID\nf+>\nEI/)
  assert.doesNotMatch(src,/STSong-Light/)
})

test('空视口提示尺寸错误',async()=>{
  await assert.rejects(exportPlate('<svg viewBox="0 0 1 0"></svg>'),/地图尺寸无效/)
})

test('真实地图导出后建筑表面、连线和选中分组保留为绘图指令',async t=>{
  const {city}=await import('../../src/render/view.ts')
  const {model}=await import('../../src/scoring/model.ts')
  const globals={devicePixelRatio:1,requestAnimationFrame:()=>1,ResizeObserver:class{observe(){}}}
  for(const [key,value] of Object.entries(globals)){
    const old=globalThis[key]
    t.after(()=>{if(old===undefined)delete globalThis[key];else globalThis[key]=old})
    globalThis[key]=value
  }
  const canvas={clientWidth:1280,clientHeight:800,getContext:()=>({scale(){}}),addEventListener(){}}
  const view=city(canvas,{name:()=>'repo'})
  const files=['TypeScript','JavaScript','Go','Rust','Java','C++','Swift','Python','C','Ruby','JSON','Shell']
    .map((language,i)=>({language,loc:110,path:(i?language:'公共组件')+'/f.ts'}))
  view.set(model({files,edges:[{from:files[0].path,to:files[1].path,line:1,type:false}]}),'公共组件')
  const svg=view.vector()
  const filesOut=await extract(await exportPlate(svg,{repo:'示例项目',rev:'HEAD'}))
  const {commands}=parsePDF(filesOut['vibemap-A1.pdf'])
  const body=commands.split('1280 800 re W n\n')[1].split('\nQ\n')[0]
  assert.ok(body.split('\n').length>100)
  assert.equal(body.match(/ m\b/g).length,svg.match(/<path |<rect [^>]*rx=|<circle /g).length)
  assert.match(body,/516c51717ec44ef6/)
  assert.match(body,/ c\n/)
})

test('A1 PDF 正确绘制 SVG circle 图元，支持深色主题、AAI 指标栏与风格图例',async()=>{
  const withCircle=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600"><rect width="100%" height="100%" fill="#0b121d"/><circle cx="120" cy="140" r="12" fill="none" stroke="#c84336" stroke-width="1.2"/></svg>`
  const files=await extract(await exportPlate(withCircle,{
    repo:'demo',rev:'abc1234',theme:'dark',
    score:{grade:'A',aai:84,ind:86,inf:81},
    stats:{buildings:12,files:64,cycles:1},
    legend:[{language:'TypeScript',count:8,color:'#6e97bf'},{language:'Python',count:4,color:'#66b8d4'}]
  }))
  const svg=files['vibemap-A1.svg'].toString()
  assert.match(svg,/DEEP CYANOTYPE/)
  assert.match(svg,/TYPOLOGY/)
  assert.match(svg,/A 84/)
  assert.match(svg,/TypeScript \(8\)/)
  const {commands}=parsePDF(files['vibemap-A1.pdf'])
  const body=commands.split('800 600 re W n\n')[1].split('\nQ\n')[0]
  assert.equal((body.match(/ c\b/g)||[]).length,4)
  assert.match(body,/132 140 m/)
})

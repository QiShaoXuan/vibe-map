import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp,readFile,rm,symlink,writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createActivityParser,normalizeActivity} from '../../src/server/activity.ts'

async function relay(root, port, lines, args=[]) {
  const child=spawn(process.execPath,[fileURLToPath(new URL('../../src/server/activity.ts',import.meta.url)),root,...args],
    {env:{...process.env,PORT:String(port)},stdio:['pipe','pipe','pipe']})
  let diagnostics=''
  const output=[]
  child.stdout.on('data',buf=>output.push(buf))
  child.stderr.setEncoding('utf8').on('data',part=>diagnostics+=part)
  child.stdin.end(lines.map(x=>typeof x==='string'?x:JSON.stringify(x)).join('\n'))
  const [status]=await once(child,'close')
  return {status,diagnostics,output:Buffer.concat(output)}
}

// Use a deterministic local process, never a real Agent or its configuration.
const fixture=['--',process.execPath,'-e',String.raw`
  const fs = require('node:fs')
  if (process.cwd() !== fs.realpathSync(process.argv[1]) || process.argv[2] !== 'literal $NO_SHELL') process.exit(2)
  process.stderr.write('fixture stderr')
  const data=fs.readFileSync(0)
  const index=data.indexOf('例')+1
  process.stdout.write(data.subarray(0,index))
  setImmediate(()=>process.stdout.write(data.subarray(index)))
  process.exitCode=7
`]

test('隔离本机接口并验证分析、工具事件、工作区刷新', {timeout:20000},async t=>{
  const root=await mkdtemp(join(tmpdir(),'vibemap-server-'))
  const file=join(root,'index.ts')
  await writeFile(file,'export const a=1')
  await symlink(tmpdir(),join(root,'linked'))
  const exportDir=await mkdtemp(join(tmpdir(),'vibemap-export-'))
  const server=spawn(process.execPath,[fileURLToPath(new URL('../../src/server/server.ts',import.meta.url)),root],
    {env:{...process.env,PORT:'0',VIBEMAP_EXPORT_DIR:exportDir},stdio:['ignore','pipe','inherit']})
  t.after(async()=>{
    if(server.exitCode==null&&server.signalCode==null){
      const exited=once(server,'exit')
      server.kill()
      await exited
    }
    await rm(root,{recursive:true,force:true})
    await rm(exportDir,{recursive:true,force:true})
  })
  const [chunk]=await once(server.stdout,'data')
  const base=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  const headers={'X-VibeMap':'local'}
  assert.equal((await fetch(base+'/api/snapshot')).status,403)
  assert.equal((await fetch(base+'/api/snapshot',{headers:{...headers,Origin:'https://example.com'}})).status,403)
  const frame=async()=>await (await fetch(base+'/api/snapshot',{headers})).json()
  assert.equal((await frame()).files[0].loc,1)
  const events=await fetch(base+'/api/events',{signal:AbortSignal.timeout(8000)})
  const stream=events.body.pipeThrough(new TextDecoderStream()).getReader()
  let pending=''
  async function event(action){
    for(;;){
      while(!pending.includes('\n\n')){
        const {done,value}=await stream.read()
        assert.ok(!done)
        pending+=value
      }
      const idx=pending.indexOf('\n\n')
      const data=JSON.parse(pending.slice(6,idx))
      pending=pending.slice(idx+2)
      if(data.action===action)return data
    }
  }
  assert.equal((await event('ready')).watching,true)
  const send=path=>fetch(base+'/api/activity',{method:'POST',headers:{'X-VibeMap-Event':'1','Content-Type':'application/json'},
    body:JSON.stringify({action:'read',path})})
  assert.equal((await send('../outside.ts')).status,400)
  assert.equal((await send('linked/external.ts')).status,400)
  assert.equal((await send('.env.local')).status,400)
  assert.equal((await send('credentials.json')).status,400)
  assert.equal((await send('index.ts')).status,200)
  assert.equal((await event('read')).path,'index.ts')
  const result=await relay(root,new URL(base).port,[
    {tool_name:'MultiEdit',tool_input:{file_path:file,new_string:'PRIVATE'}},
    {method:'tools/call',params:{name:'Grep',arguments:{path:'index.ts',pattern:'PRIVATE'}}},
    {type:'function_call',name:'exec_command',arguments:JSON.stringify({cmd:'PRIVATE',workdir:root})},
    {type:'tool_use',name:'Task',input:{prompt:'PRIVATE'}},
    {name:'Write',input:{file_path:'目录/新文件.ts',content:'PRIVATE'}},
    {name:'Read',input:{file_path:'../outside.ts'}},
    {name:'Read',input:{file_path:'linked/secret.ts'}},
    {name:'Read',input:{file_path:'credentials.json'}},
    {name:'Read',input:{file_path:join(tmpdir(),'sibling.ts')}},
    'oversize'+'X'.repeat(270000),'PRIVATE'
  ])
  assert.equal(result.status,0)
  assert.match(result.diagnostics,/已发送 5，跳过 6，失败 0/)
  assert.doesNotMatch(result.diagnostics,/PRIVATE/)
  assert.deepEqual(await event('write'),{action:'write',kind:'edit',path:'index.ts'})
  assert.deepEqual(await event('search'),{action:'search',path:'index.ts'})
  assert.deepEqual(await event('command'),{action:'command',path:'.'})
  assert.deepEqual(await event('command'),{action:'command',kind:'agent',path:'.'})
  assert.deepEqual(await event('write'),{action:'write',path:'目录/新文件.ts'})
  const lines=[
    JSON.stringify({type:'item.started',item:{id:'cmd',type:'command_execution',command:'PRIVATE'}}),
    JSON.stringify({type:'item.completed',item:{id:'cmd',type:'command_execution',aggregated_output:'PRIVATE'}}),
    '例'.repeat(270000),
    JSON.stringify({type:'assistant',message:{content:[
      {type:'text',text:'PRIVATE'},{type:'tool_use',id:'read',name:'Read',input:{file_path:'例.ts'}}
    ]}})
  ]
  const wrapped=await relay(root,new URL(base).port,lines,[...fixture,root,'literal $NO_SHELL'])
  assert.equal(wrapped.status,7)
  assert.equal(wrapped.diagnostics,'fixture stderr')
  assert.deepEqual(wrapped.output,Buffer.from(lines.join('\n')))
  assert.deepEqual(await event('command'),{action:'command',path:'.'})
  assert.deepEqual(await event('read'),{action:'read',path:'例.ts'})
  await writeFile(file,'export const a=2\nexport const b=3')
  await event('change')
  assert.equal((await frame()).files[0].loc,2)
  // 验证独立双文件直接落盘导出接口（POST /api/export-plates）。
  const exportRes=await fetch(base+'/api/export-plates',{
    method:'POST',
    headers:{...headers,'Content-Type':'application/json'},
    body:JSON.stringify({
      prefix:'demo-live',
      svg:'<svg xmlns="http://www.w3.org/2000/svg"></svg>',
      pdfBase64:Buffer.from('%PDF-1.7\n%%EOF\n').toString('base64'),
    })
  })
  assert.equal(exportRes.status,200)
  const exported=await exportRes.json()
  assert.equal(exported.ok,true)
  assert.equal(exported.files.length,2)
  assert.match(await readFile(exported.files[0],'utf8'),/<svg/)
  assert.match((await readFile(exported.files[1])).toString('latin1'),/^%PDF-1\.7/)
  assert.equal((await fetch(base+'/api/export-plates',{
    method:'POST',headers:{...headers,'Content-Type':'application/json'},
    body:JSON.stringify({prefix:'bad',svg:'<svg/>',pdfBase64:Buffer.from('not-pdf').toString('base64')})
  })).status,400)
  await stream.cancel()
})

test('转发器只发送允许字段，不跟随重定向，不复述输入与响应',async t=>{
  const requests=[]
  const sink=createServer(async(req,res)=>{
    let body=''
    for await (const b of req) body+=b
    requests.push({url:req.url,body})
    if(req.url==='/api/activity')res.writeHead(307,{Location:'/other'})
    res.end('PRIVATE')
  })
  sink.listen(0,'127.0.0.1')
  await once(sink,'listening')
  t.after(()=>sink.close())
  const {status,diagnostics}=await relay(tmpdir(),sink.address().port,[
    {name:'read_file',arguments:{path:'file.ts',prompt:'PRIVATE',command:'PRIVATE'},output:'PRIVATE'}
  ])
  assert.equal(status,1)
  assert.doesNotMatch(diagnostics,/PRIVATE/)
  assert.deepEqual(requests,[{url:'/api/activity',body:JSON.stringify({action:'read',path:'file.ts'})}])
  const wrapped=await relay(tmpdir(),sink.address().port,[
    {type:'item.completed',item:{type:'file_change',id:'1',changes:[{kind:'update',path:'例.ts',diff:'PRIVATE'}]}},
    {type:'assistant',message:{content:[{type:'text',text:'PRIVATE'}]}},
  ],[...fixture,tmpdir(),'literal $NO_SHELL'])
  assert.equal(wrapped.status,7)
  assert.match(wrapped.diagnostics,/地图未收到 1 条/)
  assert.doesNotMatch(wrapped.diagnostics,/PRIVATE/)
  assert.equal(requests.length,2)
  assert.deepEqual(JSON.parse(requests[1].body),{action:'write',path:'例.ts',kind:'edit'})
})

test('Codex 工具开始与结束去重，识别批量文件变动和结构化命令',()=>{
  const parse=createActivityParser(tmpdir())
  const item={type:'command_execution',id:'a',command:'PRIVATE',parsed_command:[
    {type:'read',path:'a.ts'},{type:'search',path:'src',query:'PRIVATE'},
    {type:'list_files',path:'src'},{type:'read',path:'../ignored.ts'}
  ]}
  assert.deepEqual(parse({type:'item.started',item}),[{action:'read',path:'a.ts'},{action:'search',path:'src'}])
  assert.deepEqual(parse({type:'item.completed',item}),[])
  parse({type:'thread.started'})
  assert.deepEqual(parse({type:'item.completed',item:{...item,parsed_command:[{type:'unknown'}]}}),
    [{action:'command',path:'.'}])
  const done=item=>parse({type:'item.completed',item})
  assert.deepEqual(done({type:'file_change',id:'b',changes:[
    {kind:'add',path:'new.ts'},{kind:'delete',path:'old.ts'},{kind:'update',path:'same.ts'},
    {kind:'add',path:'.env.local'}
  ]}),[{action:'write',path:'new.ts'},{action:'write',path:'old.ts',kind:'edit'},
       {action:'write',path:'same.ts',kind:'edit'}])
  assert.deepEqual(done({type:'collab_tool_call',id:'c',prompt:'PRIVATE'}),[{action:'command',path:'.',kind:'agent'}])
  assert.deepEqual(done({type:'mcp_tool_call',id:'d',tool:'read_file',arguments:{path:'a.ts'}}),[{action:'read',path:'a.ts'}])
  assert.deepEqual(done({type:'agent_message',text:'PRIVATE'}),[])
  assert.deepEqual(done({type:'file_change',status:'failed',changes:[{path:'bad.ts'}]}),[])
})

test('Claude 分块工具参数按索引合并，与完整工具调用去重，跳过用户和文本消息',()=>{
  const parse=createActivityParser(tmpdir())
  const block={type:'tool_use',id:'use-1',name:'Edit',input:{}}
  const part=(type,extra={})=>parse({type:'stream_event',event:{index:0,type,...extra}})
  const delta=partial_json=>part('content_block_delta',{delta:{type:'input_json_delta',partial_json}})
  assert.deepEqual(part('content_block_start',{content_block:block}),[])
  assert.deepEqual(delta('{"file_path":"src/'),[])
  assert.deepEqual(delta('foo.ts","new_string":"PRIVATE"}'),[])
  assert.deepEqual(part('content_block_stop'),[{action:'write',kind:'edit',path:'src/foo.ts'}])
  const message={content:[
    {...block,input:{file_path:'src/foo.ts'}},{type:'text',text:'PRIVATE'},
    {type:'tool_use',name:'Agent',id:'use-2',input:{prompt:'PRIVATE'}}
  ]}
  assert.deepEqual(parse({type:'user',message}),[])
  assert.deepEqual(parse({type:'assistant',message}),[{action:'command',kind:'agent',path:'.'}])
  assert.deepEqual(parse({type:'assistant',message}),[])
  part('content_block_start',{content_block:{...block,id:'use-3'}})
  delta('x'.repeat(262145))
  delta('{"path":"skip.ts"}')
  assert.deepEqual(part('content_block_stop'),[])
})

test('工具名大小写、优先级、相对目录和无路径工具',()=>{
  const root=tmpdir()
  assert.deepEqual(normalizeActivity({name:'WritePatch',input:{path:'file.ts'}},root),
    {action:'write',path:'file.ts',kind:'edit'})
  assert.deepEqual(normalizeActivity({tool_name:'VIEW',cwd:'dir',tool_input:{path:'file.ts'}},root),
    {action:'read',path:'dir/file.ts'})
  assert.equal(normalizeActivity({name:'apply_patch',input:'PRIVATE'},root),undefined)
  assert.equal(normalizeActivity({name:'unknown',input:{path:'file.ts'}},root),undefined)
  assert.equal(normalizeActivity({action:['read'],path:'evil.ts'},root,true),undefined)
})

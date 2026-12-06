import {it,expect} from 'vitest'
import {createServer} from 'node:http'
import type {AddressInfo} from 'node:net'
import {DatabaseSync} from 'node:sqlite'
import {randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {launch} from '../helpers/service.ts'
import {openState} from '../../apps/api/src/private-state.ts'

it('keeps the provider credential out of real MCP children/API/trace and seals continuation state',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'hl-privacy-')),key='fixture-credential-'+randomUUID(),privateText='fixture-reason-'+randomUUID()
  const proof=join(dir,'child-proof.ndjson'),probe=join(dir,'probe.cjs'),preload=join(dir,'observer.cjs')
  // Opt-in instrumentation in this test's API process inserts a read-only observer into
  // the normal SDK-spawned server. Neither the server entry point nor its env is changed.
  writeFileSync(probe,`require('node:fs').appendFileSync(${JSON.stringify(proof)},JSON.stringify({pid:process.pid,hasKey:Object.hasOwn(process.env,'DEEPSEEK_API_KEY'),hasMarker:Object.hasOwn(process.env,'HL_PRIVATE_CANARY')})+'\\n')`)
  writeFileSync(preload,`
    const cp=require('node:child_process')
    const original=cp.ChildProcess.prototype.spawn
    cp.ChildProcess.prototype.spawn=function(options){
      if(options.args?.some(arg=>String(arg).replaceAll('\\\\','/').endsWith('/services/mcp-workspace/server.ts'))){
        options={...options,args:[options.args[0],'--require',${JSON.stringify(probe)},...options.args.slice(1)]}
      }
      return original.call(this,options)
    }
  `)
  let requests=0,credentialReceived=true,continuationReceived=false
  const provider=createServer(async(req,res)=>{
    const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(Buffer.from(chunk))
    const body=JSON.parse(Buffer.concat(chunks).toString())
    credentialReceived&&=req.headers.authorization==='Bearer '+key
    requests++
    continuationReceived||=body.messages.some((m:{reasoning_content?:string})=>m.reasoning_content===privateText)
    const delta=requests===1?{role:'assistant',reasoning_content:privateText,tool_calls:[{index:0,id:'read-1',type:'function',function:{name:'mcp__workspace__list_inputs',arguments:'{}'}}]}:{role:'assistant',content:'Synthetic public output '+key}
    res.writeHead(200,{'Content-Type':'text/event-stream'})
    res.write('data: '+JSON.stringify({id:'fixture',model:'fixture',choices:[{index:0,delta,finish_reason:null}]})+'\n\n')
    res.write('data: '+JSON.stringify({id:'fixture',choices:[{index:0,delta:{},finish_reason:requests===1?'tool_calls':'stop'}],usage:{prompt_tokens:20,completion_tokens:8,total_tokens:28}})+'\n\n')
    res.end('data: [DONE]\n\n')
  })
  await new Promise<void>(done=>provider.listen(0,'127.0.0.1',done))
  let service:Awaited<ReturnType<typeof launch>>|undefined
  try{
    service=await launch(dir,undefined,{DEEPSEEK_API_KEY:key,DEEPSEEK_BASE_URL:'http://127.0.0.1:'+(provider.address() as AddressInfo).port,HL_PRIVATE_CANARY:'present-only-in-parent',NODE_OPTIONS:'--require '+JSON.stringify(preload)})
    const {call,url}=service
    expect((await call('/health')).providerConfigured).toBe(true)
    const profile=await call('/profiles',{id:'privacy-fixture',config:{provider:'deepseek',model:'fixture',thinking:true,maxRepairs:0}})
    const task=await call('/tasks',{caseId:'sales-basic'})
    const run=await call('/tasks/'+task.id+'/runs',{profileId:profile.id})
    expect((await service.status(run.id,['FAILED','SUCCEEDED'])).status).toBe('FAILED')
    expect(requests).toBe(2);expect(credentialReceived).toBe(true);expect(continuationReceived).toBe(true)
    const childProof=readFileSync(proof,'utf8').trim().split('\n').map(line=>JSON.parse(line))
    expect(new Set(childProof.map(p=>p.pid)).size).toBeGreaterThanOrEqual(2)
    expect(childProof.every(p=>p.hasKey===false&&p.hasMarker===false)).toBe(true)
    const p='/runs/'+run.id
    const pages=['/health','/profiles','/mcp/servers','/mcp/servers/workspace/tools',p,p+'/events',p+'/checkpoints',p+'/export',p+'/export?format=summary']
    for(const path of pages){
      const response=await fetch(url+path)
      expect(response.status).toBe(200)
      const text=await response.text()
      expect(text.includes(key)).toBe(false);expect(text.includes(privateText)).toBe(false)
      expect(text.includes('sealed-v1.')).toBe(false)
      if(path===p+'/export'){
        expect(text).toContain('[redacted]')
        expect(text).toContain('tool.end')
      }
    }
    const sse=await fetch(url+p+'/stream',{signal:AbortSignal.timeout(8000)})
    const reader=sse.body!.getReader();let replay=''
    try{while(!replay.includes('run.state')||!replay.includes('FAILED')){const part=await reader.read();if(part.done)break;replay+=new TextDecoder().decode(part.value)}}finally{await reader.cancel()}
    expect(replay).toContain('model.response');expect(replay.includes(key)).toBe(false);expect(replay.includes(privateText)).toBe(false)

    const db=new DatabaseSync(join(dir,'harness.sqlite'),{readOnly:true})
    try{
      const checkpoints=db.prepare('SELECT state FROM checkpoints WHERE runId=? ORDER BY id').all(run.id)
      expect(checkpoints.length).toBeGreaterThanOrEqual(2)
      expect(checkpoints.every(c=>String(c.state).startsWith('sealed-v1.')&&!String(c.state).includes(privateText))).toBe(true)
      expect(checkpoints.some(c=>JSON.stringify(openState(dir,String(c.state))).includes(privateText))).toBe(true)
      const events=JSON.stringify(db.prepare('SELECT payload FROM events WHERE runId=?').all(run.id))
      expect(events.includes(privateText)||events.includes(key)).toBe(false)
    }finally{db.close()}
  }finally{
    await service?.stop()
    provider.closeAllConnections()
    await new Promise<void>(done=>provider.close(()=>done()))
    rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:100})
  }
},60000)

import {createServer,type IncomingMessage,type ServerResponse} from 'node:http'
import type {AddressInfo} from 'node:net'
import {afterEach,expect,it,vi} from 'vitest'
import {runRuntime,type RuntimeRequest} from '../../packages/runtime/index.ts'

const req:RuntimeRequest={provider:'deepseek',goal:'measure',tools:[{name:'measure',description:'length',inputSchema:{type:'object',properties:{},additionalProperties:false}}],limits:{maxSeconds:8,retries:1,maxTurns:5}}
type Handler=(request:Record<string,any>,response:ServerResponse)=>void
async function local(handler:Handler){
  vi.stubEnv('DEEPSEEK_API_KEY','local-protocol-fixture-only')
  const server=createServer(async(req:IncomingMessage,res:ServerResponse)=>{
    const chunks=[];for await(const part of req)chunks.push(part)
    handler(JSON.parse(Buffer.concat(chunks).toString()),res)
  })
  await new Promise<void>(ok=>server.listen(0,'127.0.0.1',ok))
  return {url:'http://127.0.0.1:'+(server.address() as AddressInfo).port,close:()=>{server.closeAllConnections();return new Promise<void>(ok=>server.close(()=>ok()))}}
}
afterEach(()=>vi.unstubAllEnvs())
function respond(res:ServerResponse,delta:object,finish:string,usage?:object){
  res.writeHead(200,{'Content-Type':'text/event-stream'})
  res.write('data: '+JSON.stringify({id:'synthetic',object:'chat.completion.chunk',model:'local',choices:[{index:0,delta,finish_reason:null}]})+'\n\n')
  res.write('data: '+JSON.stringify({id:'synthetic',choices:[{index:0,delta:{},finish_reason:finish}],usage})+'\n\n')
  res.end('data: [DONE]\n\n')
}
it('serializes actual HTTP tool calls and pairs results; usage comes from SSE',async()=>{
  const seen:Record<string,any>[]=[],events:Record<string,unknown>[]=[]
  const fake=await local((body,res)=>{
    seen.push(body)
    if(seen.length===1)respond(res,{role:'assistant',tool_calls:[{index:0,id:'probe_a',type:'function',function:{name:'measure',arguments:'{}'}}]},'tool_calls',{prompt_tokens:20,completion_tokens:7,total_tokens:27})
    else respond(res,{role:'assistant',content:'verified'},'stop',{prompt_tokens:30,completion_tokens:3,total_tokens:33})
  })
  try{
    const out=await runRuntime({...req,baseUrl:fake.url},{event(_t,p){events.push(p)},invoke:async()=>17},new AbortController().signal)
    expect(out.text).toBe('verified')
    expect(seen[0].thinking).toEqual({type:'disabled'})
    expect(seen[1].messages.at(-1)).toMatchObject({role:'tool',content:'17',tool_call_id:'probe_a'})
    expect(out.usage.input).toBe(50);expect(out.usage.output).toBe(10)
    expect(JSON.stringify(events)).not.toContain('local-protocol-fixture-only')
  }finally{await fake.close()}
})
it('sends thinking continuation only to provider and elides it from events',async()=>{
  const bodies:Record<string,any>[]=[],events:unknown[]=[]
  const fake=await local((body,res)=>{
    bodies.push(body)
    if(bodies.length===1)respond(res,{role:'assistant',reasoning_content:'internal-continuation-canary',tool_calls:[{index:0,id:'x',type:'function',function:{name:'measure',arguments:'{}'}}]},'tool_calls')
    else respond(res,{role:'assistant',content:'done'},'stop')
  })
  try{
    await runRuntime({...req,baseUrl:fake.url,thinking:true},{event(t,p){events.push([t,p])},invoke:async()=>1},new AbortController().signal)
    expect(bodies[0].thinking).toEqual({type:'enabled'})
    expect(bodies[1].messages.find((m:{role:string})=>m.role==='assistant').reasoning_content).toBe('internal-continuation-canary')
    expect(JSON.stringify(events)).not.toContain('internal-continuation-canary')
  }finally{await fake.close()}
})
it.each([[401,'AUTHENTICATION',1],[429,'RATE_LIMIT',2],[503,'MODEL_NETWORK',2]] as const)('bounds retry attempts on HTTP %s',async(status,code,calls)=>{
  let n=0;const events:string[]=[]
  const fake=await local((_body,res)=>{n++;res.writeHead(status,{'Content-Type':'application/json','Retry-After':'0'});res.end(JSON.stringify({error:{message:'synthetic error'}}))})
  try{
    await expect(runRuntime({...req,baseUrl:fake.url},{event(t){events.push(t)},invoke:async()=>null},new AbortController().signal)).rejects.toThrow(code)
    expect(n).toBe(calls);expect(events.filter(t=>t==='retry.scheduled')).toHaveLength(calls-1)
  }finally{await fake.close()}
})
it('aborts an unresponsive real HTTP transport',async()=>{
  const fake=await local(()=>{})
  try{
    await expect(runRuntime({...req,baseUrl:fake.url,limits:{maxSeconds:1,retries:0}},{event(){},invoke:async()=>null},new AbortController().signal)).rejects.toThrow('BUDGET_EXCEEDED')
  }finally{await fake.close()}
})

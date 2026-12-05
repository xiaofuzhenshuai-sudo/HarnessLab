import {describe,it,expect} from 'vitest'
import {runRuntime,type RuntimeRequest,type Message,type RuntimeUsage} from '../../packages/runtime/index.ts'
const req:RuntimeRequest={provider:'offline',goal:'count',tools:[{name:'count',description:'Length',inputSchema:{type:'object',properties:{text:{type:'string'}},required:['text']}}],script:[{tool:'count',args:{text:'abc'}},{text:'done'}]}
const signal=new AbortController().signal
describe.each(['pi','reference'] as const)('%s',adapter=>{
  it('uses the gateway and saves complete tool transactions',async()=>{
    const events:string[]=[],snapshots:Message[][]=[]
    const out=await runRuntime({...req,adapter},{event:t=>events.push(t),invoke:async c=>String(c.args.text).length,checkpoint:m=>{snapshots.push(m)}},signal)
    expect(out.text).toBe('done')
    expect(snapshots[0].at(-1)?.role).toBe('toolResult')
    expect(JSON.stringify(snapshots[0].at(-1))).toContain('"3"')
    expect(out.usage.turns).toBe(2)
    expect(out.usage.input).toBe(0)
    expect(out.usage.estimatedInput).toBeGreaterThan(0)
    expect(events.includes('pi.agent_start')).toBe(adapter==='pi')
  })
  it('resumes original call id from persisted intent',async()=>{
    let saved:Message[]|undefined,meter:RuntimeUsage|undefined
    await expect(runRuntime({...req,adapter},{event(){},invoke:async()=>{throw Error('must not run')},intent(m,u){saved=m;meter=u;throw Error('crash')}},signal)).rejects.toThrow('crash')
    const ids:string[]=[]
    const out=await runRuntime({...req,adapter,messages:saved,usage:meter},{event(){},invoke:async c=>{ids.push(c.id);return 3}},signal)
    expect(ids).toEqual(['offline-1']);expect(out.usage.turns).toBe(2)
  })
  it('enforces model turns before the second request',async()=>{
    await expect(runRuntime({...req,adapter,limits:{maxTurns:1}},{event(){},invoke:async()=>3},signal)).rejects.toThrow('BUDGET_EXCEEDED')
  })
  it('rejects oversized inputs before provider transport',async()=>{
    await expect(runRuntime({...req,adapter,limits:{contextWindow:5}},{event(){},invoke:async()=>3},signal)).rejects.toThrow('CONTEXT_LIMIT')
  })
})

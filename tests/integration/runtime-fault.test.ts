import {it,expect,vi} from 'vitest'
import {runRuntime} from '../../packages/runtime/index.ts'
it('accounts for a single injected timeout through the real retry path',async()=>{
  vi.stubEnv('HARNESS_TEST_MODE','1');vi.stubEnv('HARNESS_TEST_MODEL_TIMEOUT_ONCE','1')
  const events:string[]=[]
  try{
    const r=await runRuntime({goal:'finish',provider:'offline',tools:[],script:[{text:'end'}],limits:{maxTurns:2,retries:1}},
      {event(t){events.push(t)},invoke:async()=>{throw Error('unexpected call')}},new AbortController().signal)
    expect(r.usage.turns).toBe(2);expect(r.usage.retries).toBe(1);expect(r.text).toBe('end')
    expect(events.filter(t=>t==='fault.injected')).toHaveLength(1)
    expect(events.filter(t=>t==='model.request')).toHaveLength(2)
  }finally{vi.unstubAllEnvs()}
})
it('ignores the timeout switch outside test mode',async()=>{
  vi.stubEnv('HARNESS_TEST_MODE','0');vi.stubEnv('HARNESS_TEST_MODEL_TIMEOUT_ONCE','1')
  try{
    const r=await runRuntime({goal:'finish',provider:'offline',tools:[],script:[{text:'end'}]},
      {event(){},invoke:async()=>null},new AbortController().signal)
    expect(r.usage.turns).toBe(1);expect(r.usage.retries).toBe(0)
  }finally{vi.unstubAllEnvs()}
})

it('persists cumulative totals on model and tool budget exits',async()=>{
  for(const limits of [{maxTurns:1},{maxToolCalls:1}]){
    const meters:{turns:number;toolCalls:number;estimatedInput:number}[]=[]
    const tool={name:'measure',description:'measure',inputSchema:{type:'object'}}
    await expect(runRuntime({goal:'measure two values',provider:'offline',tools:[tool],limits,
      script:[{tool:'measure',args:{}},{tool:'measure',args:{}},{text:'end'}]},
      {event(){},usage:u=>meters.push(u),invoke:async()=>2},new AbortController().signal)).rejects.toThrow('BUDGET_EXCEEDED')
    const last=meters.at(-1)!
    expect(last.turns).toBe(limits.maxTurns?1:2)
    expect(last.toolCalls).toBe(1)
    expect(last.estimatedInput).toBeGreaterThan(0)
    expect(meters[0].toolCalls).toBe(0)
  }
})
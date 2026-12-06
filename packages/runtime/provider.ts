import {normalizeContext,createAssistantMessageEventStream, type Message, type AssistantMessage, type Model, type JsonObject} from '@earendil-works/pi-ai'
import {stream as streamOnline} from '@earendil-works/pi-ai/api/openai-completions'
import {fauxAssistantMessage, fauxToolCall} from '@earendil-works/pi-ai/providers/faux'
import {setTimeout as delay} from 'node:timers/promises'
import {estimate, manageContext,contextParts} from '../context/index.ts'
import {RuntimeError,type RuntimeRequest,type RuntimeHooks,type RuntimeUsage,type Limits} from './types.ts'

export const modelOf=(r:RuntimeRequest,limits:Limits):Model<'openai-completions'>=>({
  provider:r.provider==='offline'?'offline':'deepseek',api:'openai-completions',id:r.provider==='offline'?'scripted-v1':r.model??'deepseek-flash',
  name:r.provider,reasoning:r.thinking??false,baseUrl:r.baseUrl??'https://api.deepseek.com',
  input:['text'],cost:{input:0,output:0,cacheRead:0,cacheWrite:0},contextWindow:limits.contextWindow,maxTokens:limits.maxOutputTokens
})
export function classify(status:number|undefined,message:string){
  if(status===401||status===403) return 'AUTHENTICATION'
  if(status===429) return 'RATE_LIMIT'
  if(status===408||/time.?out/i.test(message))return 'MODEL_TIMEOUT'
  if(/context.{0,30}(length|window)|maximum context/i.test(message))return 'CONTEXT_LIMIT'
  if(status && status>=500 || /connection|network|socket/i.test(message))return 'MODEL_NETWORK'
  return 'MODEL_INVALID_RESPONSE'
}
function retryDelay(value:string|undefined, attempt:number){
  if(value){
    const seconds=Number(value)
    const requested=Number.isFinite(seconds)?seconds*1000:Date.parse(value)-Date.now()
    if(Number.isFinite(requested))return Math.max(0,requested)
  }
  return Math.min(4000,200*2**attempt)
}
export function asStream(message:AssistantMessage){
  const output=createAssistantMessageEventStream()
  if(message.stopReason==='error'||message.stopReason==='aborted')output.push({type:'error',reason:message.stopReason,error:message})
  else output.push({type:'done',reason:message.stopReason==='toolUse'?'toolUse':message.stopReason==='length'?'length':'stop',message})
  return output
}
/** Both adapters use this single request boundary, including retries. Unknown use stays in estimated counters. */
export async function requestModel(req:RuntimeRequest,hooks:RuntimeHooks,history:Message[],usage:RuntimeUsage,limits:Limits,signal:AbortSignal){
  const compact=manageContext(history,req.contextPolicy??'managed',limits.contextWindow,limits.threshold)
  const {messages,after}=compact
  if(compact.removed){usage.compactions++;hooks.event('context.compaction',{before:compact.before,after,removed:compact.removed})}
  if(after>=limits.contextWindow)throw new RuntimeError('CONTEXT_LIMIT')
  const model=modelOf(req,limits)
  for(let attempt=0;;attempt++){
    signal.throwIfAborted()
    const available=limits.maxInputTokens-usage.input-usage.cacheRead-usage.cacheWrite-usage.estimatedInput
    const outputLimit=Math.min(4096,limits.contextWindow-after,limits.maxOutputTokens-usage.output-usage.estimatedOutput)
    if(usage.turns>=limits.maxTurns || after>available || outputLimit<1)throw new RuntimeError('BUDGET_EXCEEDED')
    if(req.provider==='deepseek'&&!process.env.DEEPSEEK_API_KEY)throw new RuntimeError('AUTHENTICATION')
    hooks.event('model.request',{provider:req.provider,model:model.id,adapter:req.adapter??'pi',turn:++usage.turns,context:contextParts(messages),estimateAlgorithm:'utf8-bytes/3',outputLimit})
    let status:number|undefined, retryAfter:string|undefined
    let answer:AssistantMessage
    const started=performance.now()
    const injectTimeout=req.provider==='offline' && process.env.HARNESS_TEST_MODE==='1' && process.env.HARNESS_TEST_MODEL_TIMEOUT_ONCE==='1' && usage.turns===1
    if(injectTimeout){
      hooks.event('fault.injected',{kind:'model_timeout',turn:usage.turns,mode:'offline'})
      answer=fauxAssistantMessage([],{stopReason:'error',errorMessage:'synthetic model timeout'})
    }else if(req.provider==='offline'){
      const lastUser=history.findLastIndex(m=>m.role==='user')
      const index=history.slice(lastUser+1).filter(m=>m.role==='assistant').length
      const step=typeof req.script==='function'?req.script(history,index):req.script?.[index]
      if(!step)throw new RuntimeError('OFFLINE_SCRIPT_EXHAUSTED')
      answer='tool' in step?fauxAssistantMessage(fauxToolCall(step.tool,step.args as JsonObject,{id:'offline-'+usage.turns})):fauxAssistantMessage(step.text)
      answer.provider=model.provider;answer.model=model.id;answer.api=model.api
    }else{
      // SDK retries disabled: each real attempt passes through Harness accounting.
      answer=await streamOnline(model,normalizeContext({messages}),{apiKey:process.env.DEEPSEEK_API_KEY!,signal,maxRetries:0,maxTokens:outputLimit,
        onPayload:payload=>({...payload as object,thinking:{type:req.thinking?'enabled':'disabled'}}),
        onResponse:response=>{status=response.status;retryAfter=response.headers['retry-after']}
      }).result()
    }
    const actual=req.provider==='deepseek'&&answer.usage.totalTokens>0
    if(actual){
      usage.input+=answer.usage.input;usage.output+=answer.usage.output
      usage.cacheRead+=answer.usage.cacheRead;usage.cacheWrite+=answer.usage.cacheWrite
    }else{
      usage.estimatedInput+=after;usage.estimatedOutput+=estimate(answer.content)
    }
    const problem=answer.stopReason==='error'||answer.stopReason==='aborted'?classify(status,answer.errorMessage??''):undefined
    const {input,output,cacheRead,cacheWrite}=answer.usage
    hooks.event('model.response',{turn:usage.turns,durationMs:Math.round(performance.now()-started),reason:answer.stopReason,error:problem,
      usage:actual?{input,output,cacheRead,cacheWrite}:null,estimate:actual?null:{input:after,output:estimate(answer.content)},
      text:answer.content.filter(b=>b.type==='text').map(b=>b.text).join('').slice(0,4096)})
    hooks.usage?.({...usage})
    signal.throwIfAborted()
    if(!problem){
      if(usage.input+usage.cacheRead+usage.cacheWrite+usage.estimatedInput>limits.maxInputTokens||usage.output+usage.estimatedOutput>limits.maxOutputTokens||answer.stopReason==='length')throw new RuntimeError('BUDGET_EXCEEDED')
      if(!answer.content.length || !['stop','toolUse'].includes(answer.stopReason))throw new RuntimeError('MODEL_INVALID_RESPONSE')
      return answer
    }
    if(attempt>=limits.retries || !['RATE_LIMIT','MODEL_TIMEOUT','MODEL_NETWORK'].includes(problem))throw new RuntimeError(problem)
    const wait=retryDelay(retryAfter,attempt)
    if(wait>=limits.maxSeconds*1000)throw new RuntimeError(problem)
    usage.retries++
    hooks.event('retry.scheduled',{attempt:attempt+1,error:problem,delayMs:wait})
    await delay(wait,undefined,{signal})
  }
}

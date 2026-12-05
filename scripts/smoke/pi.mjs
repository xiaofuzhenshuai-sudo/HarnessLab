import assert from 'node:assert/strict'
import {runAgentLoopContinue} from '@earendil-works/pi-agent-core'
import {createFauxCore, fauxAssistantMessage, fauxToolCall} from '@earendil-works/pi-ai/providers/faux'
import {createInitialSystemMessage} from '@earendil-works/pi-ai/utils/transcript'

const provider = createFauxCore({tokensPerSecond: Infinity})
const gatewayCalls = []
const tool = {name:'measure', label:'Measure', description:'Read the UTF-8 byte length of text',
  parameters:{type:'object', properties:{text:{type:'string'}}, required:['text'], additionalProperties:false},
  async execute(id, {text}) {
    gatewayCalls.push(id)
    return {content:[{type:'text',text:String(Buffer.byteLength(text))}], details:null}
  }}
provider.setResponses([
  fauxAssistantMessage(fauxToolCall('measure',{text:'数据'},{id:'first'})),
  ctx => {
    assert.equal(ctx.messages.at(-1).content[0].text,'6')
    return fauxAssistantMessage(fauxToolCall('measure',{text:'run'},{id:'second'}))
  },
  ctx => {
    assert.equal(ctx.messages.at(-1).toolCallId,'second')
    assert.equal(ctx.messages.at(-1).content[0].text,'3')
    return fauxAssistantMessage('finished')
  }
])
const messages = [createInitialSystemMessage('Use measure', [tool]),{role:'user',content:'Measure 数据 and run', timestamp:Date.now()}]
const config = {model:provider.getModel(),toolExecution:'sequential', convertToLlm: m=>m}
const events = []
const controller = new AbortController()
const results = await runAgentLoopContinue({messages,tools:[tool]},config,e=>events.push(e.type),controller.signal,provider.streamSimple)
assert.deepEqual(gatewayCalls,['first','second'])
assert.equal(provider.state.callCount,3)
assert.equal(events.filter(v=>v==='tool_execution_end').length,2)
const history = JSON.parse(JSON.stringify(messages.slice(0,-1)))
provider.setResponses([fauxAssistantMessage('continued from result')])
const resumed = await runAgentLoopContinue({messages:[...history], tools:[tool]},config,()=>{},controller.signal,provider.streamSimple)
assert.equal(resumed.at(-1).content[0].text,'continued from result')
controller.abort()
provider.setResponses([fauxAssistantMessage('should abort')])
const stopped = await runAgentLoopContinue({messages:[...history], tools:[tool]},config,()=>{},controller.signal,provider.streamSimple)
assert.equal(stopped.at(-1).stopReason,'aborted')
console.log(JSON.stringify({mode:'offline scripted transport',gatewayCalls,events,usage:results.at(-1).usage,restored:resumed.at(-1).stopReason,aborted:stopped.at(-1).stopReason}))


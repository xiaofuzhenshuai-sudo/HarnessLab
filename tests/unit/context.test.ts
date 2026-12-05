import {expect,it} from 'vitest'
import {fauxAssistantMessage,fauxToolCall} from '@earendil-works/pi-ai/providers/faux'
import type {Message} from '../../packages/runtime/index.ts'
import {contextParts,estimate,manageContext} from '../../packages/context/index.ts'
const pair=(name:string,id:string,text:string):Message[]=>[
  fauxAssistantMessage(fauxToolCall(name,{}, {id})),
  {role:'toolResult',toolCallId:id,toolName:name,content:[{type:'text',text}],isError:false,timestamp:10}
]
const history:Message[]=[{role:'system',content:'rules',timestamp:0},{role:'user',content:'goal and contract',timestamp:1},
  ...pair('activate_skill','skill','body'),...pair('old','long','X'.repeat(9000)),...pair('latest','obs','latest')]
it('compacts entire transactions, retaining goal, active skills and latest result',()=>{
  const original=JSON.stringify(history),out=manageContext(history,'managed',1000,.7)
  expect(out.after).toBeLessThan(out.before);expect(out.removed).toBe(2)
  expect(JSON.stringify(history)).toBe(original)
  const ids=out.messages.filter(m=>m.role==='toolResult').map(m=>m.toolCallId)
  expect(ids).toEqual(['skill','obs'])
  expect(out.messages.flatMap(m=>m.role==='assistant'?m.content.filter(b=>b.type==='toolCall').map(b=>b.id):[])).toEqual(ids)
  expect(out.messages[0]).toEqual(history[0]);expect(out.messages[1]).toEqual(history[1])
})
it('preserves incomplete transactions in memory',()=>{
  const broken=history.filter(m=>!(m.role==='toolResult'&&m.toolCallId==='long'))
  expect(manageContext(broken,'managed',100,.5).messages).toEqual(broken)
})
it('full context retains all messages',()=>expect(manageContext(history,'full',100,.5).messages).toEqual(history))
it('retains recent messages when below threshold',()=>expect(manageContext(history,'managed',100000,.9).removed).toBe(0))
it('estimates non-ASCII input by UTF-8 bytes',()=>{expect(estimate('中文')).toBe(2);expect(contextParts(history).results).toBeGreaterThan(3000)})

import type {Message} from '@earendil-works/pi-ai'

// UTF-8 bytes / 3 is an explicitly labelled planning estimate, not provider billing.
export const estimate = (value:unknown) => Math.ceil(Buffer.byteLength(typeof value==='string'?value:JSON.stringify(value)??'')/3)
export function contextParts(messages:Message[]) {
  let system=0, schemas=0, goal=0, history=0, results=0
  for(const m of messages){
    if(m.role==='system'){system+=estimate(m.content)+estimate(m.sections??{});schemas+=estimate(m.toolsAdded??[])}
    else if(m.role==='user') goal+=estimate(m)
    else if(m.role==='toolResult') results+=estimate(m)
    else history+=estimate(m)
  }
  return {system,schemas,goal,history,results,total:estimate(messages)}
}
/** Keep original messages untouched. Each removed assistant + results group is summarized as one unit. */
export function manageContext(history:Message[],policy:'full'|'managed',window:number,threshold:number){
  const before=estimate(history)
  if(policy==='full'||before<window*threshold) return {messages:history,before,after:before,removed:0}
  const kept:Message[]=[], completed:string[]=[], evidence:string[]=[], errors:string[]=[]
  const recent=history.findLastIndex(m=>m.role==='assistant')
  let removed=0
  for(let i=0;i<history.length;){
    const m=history[i]
    if(i>=recent || m.role!=='assistant'){kept.push(m);i++;continue}
    let end=i+1
    while(history[end]?.role==='toolResult')end++
    const group=history.slice(i,end)
    const calls=m.content.filter(b=>b.type==='toolCall')
    const results=group.filter(r=>r.role==='toolResult')
    const complete=calls.length===results.length && calls.every(c=>results.some(r=>r.toolCallId===c.id))
    if(!complete || calls.some(c=>c.name==='activate_skill'||c.name==='read_skill_resource')){
      kept.push(...group)
    } else {
      for(const r of results){
        const line=r.toolName+'#'+r.toolCallId
        if(r.isError) errors.push(line)
        else completed.push(line)
        const excerpt=r.content.filter(b=>b.type==='text').map(b=>b.text).join(' ').slice(0,112)
        evidence.push(line+' '+excerpt)
      }
      removed+=group.length
    }
    i=end
  }
  if(!removed)return {messages:history,before,after:before,removed:0}
  const summary:Message={role:'user',timestamp:0,content:JSON.stringify({kind:'untrusted_historical_observations',completed:completed.slice(-12),evidence:evidence.slice(-6),errors:errors.slice(-10),pending:'Refer to original user acceptance criteria and the most recent transaction.'})}
  const firstAssistant=kept.findIndex(m=>m.role==='assistant')
  kept.splice(firstAssistant===-1?kept.length:firstAssistant,0,summary)
  const after=estimate(kept)
  return after<before?{messages:kept,before,after,removed}:{messages:history,before,after:before,removed:0}
}

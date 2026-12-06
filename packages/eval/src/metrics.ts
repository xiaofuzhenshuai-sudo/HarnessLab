export interface Sample {
 caseId:string;profileId:string;repetition:number;status:string;runId:string|null;
 startedAt?:string|null;endedAt?:string|null;passed?:boolean|null;reason?:string|null;durationMs?:number|null;
 estimatedCost?:number|null;currency?:string|null;usage?:Record<string,number>|null;checksPassed?:number|null;checksTotal?:number|null;toolErrors?:number;
}
export const finished=new Set(['SUCCEEDED','FAILED','CANCELLED','BUDGET_EXCEEDED','INTERRUPTED','NEEDS_RECONCILIATION','SUBMISSION_FAILED','NOT_STARTED'])
export function aggregate(samples:Sample[]){
 return [...new Set(samples.map(s=>s.profileId))].map(profileId=>{
   const group=samples.filter(s=>s.profileId===profileId)
   const valid=group.filter(s=>s.startedAt&&finished.has(s.status)&&s.status!=='CANCELLED')
   const latencies=valid.map(s=>s.durationMs).filter((n):n is number=>typeof n==='number').sort((a,b)=>a-b)
   const n=latencies.length,checks=valid.reduce((v,s)=>v+(s.checksTotal??0),0)
   const passed=valid.filter(s=>s.passed===true).length
   const costMeasured=valid.length>0&&valid.every(s=>typeof s.estimatedCost==='number'&&s.currency===valid[0].currency);
   return {profileId,estimatedCost:costMeasured?valid.reduce((sum,s)=>sum+s.estimatedCost!,0):null,currency:costMeasured?valid[0].currency:null,planned:group.length,valid:valid.length,passed,successRate:valid.length?passed/valid.length:null,
     cancelled:group.filter(s=>s.status==='CANCELLED').length,notStarted:group.filter(s=>!s.startedAt).length,
     checksMeasured:checks,checkRate:checks?valid.reduce((v,s)=>v+(s.checksPassed??0),0)/checks:null,
     meanMs:n?latencies.reduce((a,b)=>a+b,0)/n:null,
     medianMs:n?(latencies[Math.floor((n-1)/2)]+latencies[Math.floor(n/2)])/2:null,
     p95Ms:n?latencies[Math.ceil(.95*n)-1]:null}
 })
}
export function schedule(caseIds:string[],profiles:string[],repeat:number){
 return Array.from({length:repeat},(_,r)=>caseIds.flatMap((caseId,i)=>
   profiles.map((_,j)=>({caseId,profileId:profiles[(j+r+i)%profiles.length],repetition:r+1})))).flat()
}
export function csv(samples:Sample[]){
 const fields=['caseId','profileId','repetition','status','runId','passed','reason','durationMs','checksPassed','checksTotal','toolErrors','estimatedCost','currency','usage'] as const
 const cell=(v:unknown)=>{let s=v==null?'':typeof v==='object'?JSON.stringify(v):String(v);if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
 return [fields.join(','),...samples.map(s=>fields.map(f=>cell(s[f])).join(','))].join('\r\n')
}

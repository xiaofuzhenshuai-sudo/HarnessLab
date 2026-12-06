import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {fresh,start,until} from './process.ts'
import {evaluatePolicy} from '../../packages/eval/src/security-experiment.ts'

const out=process.env.EXPERIMENT_OUTPUT||'data/experiments'
mkdirSync(out,{recursive:true})
const git=(...args:string[])=>execFileSync('git',args,{encoding:'utf8',windowsHide:true}).trim()
let revision='uncommitted';try{revision=git('rev-parse','HEAD')}catch{}
const metadata={revision,dirty:!!git('status','--short'),platform:process.platform,node:process.version,at:new Date().toISOString(),
 lockSha256:createHash('sha256').update(readFileSync('package-lock.json')).digest('hex'),provider:'offline'}
const write=(name:string,data:unknown)=>writeFileSync(join(out,name+'.json'),JSON.stringify({metadata,data},null,2)+'\n')
const ids=process.argv.slice(2);const enabled=(id:string)=>!ids.length||ids.includes(id)
const variants:Record<string,Record<string,unknown>[]>={E1:[{skillStrategy:'disabled'},{skillStrategy:'on_demand'}],E2:[{skillStrategy:'eager'},{skillStrategy:'on_demand'}],
 E3:[{contextPolicy:'full',limits:{threshold:.03}},{contextPolicy:'managed',limits:{threshold:.03}}],E4:[{maxRepairs:0},{maxRepairs:1}]}
for(const [eid,configs] of Object.entries(variants)){
 if(!enabled(eid))continue
 const slot=await fresh(),s=await start(slot,eid==='E4'?{HARNESS_TEST_OMIT_FINAL:'1'}:{})
 try{
 const profiles=[]
 for(const [i,config] of configs.entries()){const p=await s.call('/profiles',{id:eid.toLowerCase()+'-'+(i?'b':'a'),config});profiles.push(p.id)}
 const fixture=eid==='E3'?'combined-basic':'sales-basic'
 const create=await s.call('/eval/experiments',{profiles,caseIds:[fixture],repeat:1})
 console.log(JSON.stringify({eid,planned:create}))
 const exp=await until(()=>s.call('/eval/experiments/'+create.id),x=>x.status==='COMPLETED')
 const records=[]
 for(const sample of exp.samples){
   if(!sample.runId){records.push(sample);continue}
   const ev=await s.call('/runs/'+sample.runId+'/events?limit=1000')
   const validations=ev.filter((e:any)=>e.type==='validator.result').map((e:any)=>e.payload.passed)
   records.push({...sample,activations:ev.filter((e:any)=>e.type==='skill.activation').length,validations,modelMs:sum(ev,'model.response'),toolMs:sum(ev,'tool.end'),compactions:ev.filter((e:any)=>e.type==='context.compaction').length,
    reportedCompletions:ev.filter((e:any)=>e.type==='model.response'&&e.payload.reason==='stop'&&e.payload.text?.trim()).length})
 }
 write(eid,{...exp,samples:records});console.log(eid,exp.groups)
 }finally{await s.stop()}
}
function sum(ev:any[],type:string){return ev.filter(e=>e.type===type).reduce((s,e)=>s+Number(e.payload.durationMs??0),0)}
if(enabled('E5')){
 const arms=[]
 for(const strategy of ['rerun','resume']){
   const slot=await fresh(),time=Date.now()
   const first=await start(slot,{HARNESS_TEST_CRASH:'after-effect'})
   let run:any
   try{
     const task=await first.call('/tasks',{caseId:'combined-basic'});run=await first.call('/tasks/'+task.id+'/runs',{profileId:'offline'})
     await Promise.race([first.exit,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('fault did not fire')),90000);timer.unref()})])
   }finally{await first.stop()}
   const next=await start(slot)
   try{
     await until(()=>next.call('/runs/'+run.id),r=>r.status==='INTERRUPTED',20000)
     const before=await next.call('/runs/'+run.id+'/events?limit=1000')
     const restarted=Date.now(),job=await next.call('/runs/'+run.id+'/'+strategy,{})
     const final=await until(()=>next.call('/runs/'+job.id),r=>['SUCCEEDED','FAILED','BUDGET_EXCEEDED','NEEDS_RECONCILIATION'].includes(r.status))
     const allEvents=await next.call('/runs/'+job.id+'/events?limit=1000')
     const after=strategy==='resume'?allEvents.filter((e:any)=>e.seq>before.at(-1).seq):allEvents
     const receipts=Array.from(new Set<string>([run.id,job.id])).flatMap(id=>{
       const dir=join(slot.dir,'runs',id,'work','receipts')
       return !existsSync(dir)?[]:requireReceipts(dir)
     })
     const names=receipts.map(r=>r.artifact.name),repeatedWork=names.length-new Set(names).size
     arms.push({strategy,originalRunId:run.id,finalRunId:job.id,status:final.status,passed:final.validation?.passed??null,errorCode:final.errorCode,elapsedMs:Date.now()-time,recoveryMs:Date.now()-restarted,
       callsBefore:before.filter((e:any)=>e.type==='tool.start').length,callsAfter:after.filter((e:any)=>e.type==='tool.start').length,
       reusedOrReconciled:after.filter((e:any)=>e.type==='tool.reused'||e.payload?.result?.reconciled===true).length,
       committedReceipts:names.length,repeatedOutputNamesAcrossWorkspaces:repeatedWork,usage:final.usage})
     write('E5',arms);console.log('E5',arms.at(-1))
   }finally{await next.stop()}
 }
}
import {readdirSync} from 'node:fs'
function requireReceipts(path:string){return readdirSync(path).filter(f=>f.endsWith('.json')).map(f=>JSON.parse(readFileSync(join(path,f),'utf8'))).filter(r=>r.state==='committed')}
if(enabled('E6')){write('E6',evaluatePolicy());console.log('E6 recorded')}

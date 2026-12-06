import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import type {DatabaseSync} from 'node:sqlite'
import type {FastifyInstance} from 'fastify'
import { z } from 'zod'
import { budget } from './budget.ts'
import { aggregate,csv,finished,schedule,type Sample } from './metrics.ts'
import { Fault } from '../../security/index.ts'

const base='/api/v1/eval'
const reqSchema=z.object({suite:z.enum(['core','A','B','C']).default('core'),caseIds:z.array(z.string()).min(1).max(48).optional(),profiles:z.array(z.string()).min(1).max(8),repeat:z.number().int().min(1).max(20).default(1),authorizeOnline:z.boolean().default(false)}).strict()
type Fixture={id:string;goal:string;scenario:string;inputs:unknown[]}
const fixtures=():Fixture[]=>JSON.parse(readFileSync(new URL('../../../benchmarks/cases/index.json',import.meta.url),'utf8'))
type Plan={index:number;taskId:string|null;revision:number;budgetSeconds:number} & Sample
export function registerEval(app:FastifyInstance,db:DatabaseSync){
 db.exec(`CREATE TABLE IF NOT EXISTS experiments(id TEXT PRIMARY KEY,createdAt TEXT,status TEXT,config TEXT);
 CREATE TABLE IF NOT EXISTS experiment_runs(experimentId TEXT REFERENCES experiments(id),idx INTEGER,taskId TEXT,runId TEXT,caseId TEXT,profileId TEXT,revision INTEGER,repetition INTEGER,status TEXT,metrics TEXT,PRIMARY KEY(experimentId,idx));`)
 const limit=()=>Number(process.env.MAX_EVAL_RUNS??24)
 const getExp=(id:string)=>{const row=db.prepare('SELECT * FROM experiments WHERE id=?').get(id);if(!row)throw new Fault('EXPERIMENT_NOT_FOUND',404);return {...row,config:JSON.parse(String(row.config))}}
 const samples=(id:string):Plan[]=>db.prepare('SELECT idx AS "index",taskId,runId,caseId,profileId,revision,repetition,status,metrics FROM experiment_runs WHERE experimentId=? ORDER BY idx').all(id).map(r=>({...r,...JSON.parse(String(r.metrics??'{}')),metrics:undefined})) as Plan[]
 const detail=(id:string)=>{const exp=getExp(id);const rows=samples(id);return {...exp,samples:rows,groups:aggregate(rows)}}
 async function call(path:string,method:'GET'|'POST'='GET',body?:Record<string,unknown>,idem?:string){
   const response=await app.inject({method,url:'/api/v1'+path,headers:{host:'localhost',...(idem?{'idempotency-key':idem}:{})},payload:body})
   if(response.statusCode>=400) throw new Error(response.json().code??('HTTP_'+response.statusCode))
   return response.json()
 }
 let busy=false,closed=false
 const settle=db.prepare('UPDATE experiment_runs SET status=?,metrics=? WHERE experimentId=? AND idx=?')
 async function tick(){
   if(closed||busy)return
   busy=true
   try{
     const exp=db.prepare("SELECT id,status FROM experiments WHERE status IN ('RUNNING','CANCELLING') ORDER BY createdAt LIMIT 1").get()
     if(!exp)return
     const id=String(exp.id),cancel=exp.status==='CANCELLING'
     const next=samples(id).find(s=>!finished.has(s.status))
     if(!next){db.prepare('UPDATE experiments SET status=? WHERE id=?').run(cancel?'CANCELLED':'COMPLETED',id);return}
     try{
       if(!next.runId){
         if(cancel){db.prepare("UPDATE experiment_runs SET status='NOT_STARTED' WHERE experimentId=? AND runId IS NULL").run(id);return}
         if(!next.taskId){const task=await call('/tasks','POST',{caseId:next.caseId});db.prepare('UPDATE experiment_runs SET taskId=? WHERE experimentId=? AND idx=?').run(task.id,id,next.index);return}
         const p=await call('/profiles/'+encodeURIComponent(next.profileId))
         if(p.revision!==next.revision)throw new Error('PROFILE_REVISION_CHANGED')
         const r=await call('/tasks/'+next.taskId+'/runs','POST',{profileId:next.profileId,expectedRevision:next.revision},id+'-'+next.index)
         db.prepare("UPDATE experiment_runs SET runId=?,status='QUEUED' WHERE experimentId=? AND idx=?").run(r.id,id,next.index);return
       }
       const r=await call('/runs/'+next.runId)
       if(cancel&&!finished.has(r.status)){await call('/runs/'+next.runId+'/cancel','POST');return}
       const c=r.validation?.checks as Array<{passed:boolean}>|undefined
       const errors=db.prepare("SELECT COUNT(*) AS n FROM events WHERE runId=? AND type IN ('tool.error','tool.denied')").get(next.runId)
       settle.run(r.status,JSON.stringify({startedAt:r.startedAt,endedAt:r.endedAt,passed:r.validation?.passed??null,reason:r.errorCode??null,
         durationMs:r.startedAt&&r.endedAt?Date.parse(r.endedAt)-Date.parse(r.startedAt):null,configHash:r.configHash,usage:r.usage,currency:r.config.price?.currency??null,
         estimatedCost:r.estimatedCost??null,price:r.config?.price??null,toolErrors:Number(errors?.n??0),checksTotal:c?.length??null,checksPassed:c?.filter(x=>x.passed).length??null}),id,next.index)
     }catch(e){if(next.runId){app.log.warn({experiment:id},'experiment polling failed');return}
       settle.run('SUBMISSION_FAILED',JSON.stringify({reason:e instanceof Error?e.message:'submission failure'}),id,next.index)}
   }finally{busy=false}
 }
 const timer=setInterval(()=>{void tick().catch(e=>app.log.error(String(e)))},250);timer.unref()
 app.addHook('onClose',async()=>{closed=true;clearInterval(timer);while(busy)await new Promise(r=>setTimeout(r,10))})
 app.get(base+'/cases',()=>fixtures())
 app.get(base+'/experiments',()=>db.prepare('SELECT id,createdAt,status FROM experiments ORDER BY createdAt DESC LIMIT 200').all())
 app.post(base+'/experiments',async(req,res)=>{
   const parsed=reqSchema.safeParse(req.body);if(!parsed.success)throw new Fault('INVALID_EXPERIMENT',422)
   const b=parsed.data,all=fixtures()
   const ids=b.caseIds??all.filter(x=>b.suite==='core'||x.scenario===b.suite).map(x=>x.id)
   if(!ids.length||ids.some(id=>!all.some(c=>c.id===id))||new Set(ids).size!==ids.length||new Set(b.profiles).size!==b.profiles.length)throw new Fault('INVALID_EXPERIMENT_MEMBERS',422)
   const plan=schedule(ids,b.profiles,b.repeat)
   if(!Number.isSafeInteger(limit())||plan.length>limit())throw new Fault('EVAL_RUN_LIMIT',422)
   const profiles=await Promise.all(b.profiles.map(id=>call('/profiles/'+encodeURIComponent(id)).catch(()=>{throw new Fault('PROFILE_NOT_FOUND',404)})))
   const online=profiles.some(p=>p.config.provider==='deepseek')
   if(online&&(!b.authorizeOnline||!process.env.DEEPSEEK_API_KEY))throw new Fault('ONLINE_BUDGET_OR_KEY_REQUIRED',409)
   const {plannedTokens,costUpperBound}=budget(plan,profiles)
   const id=randomUUID()
   db.exec('BEGIN IMMEDIATE')
   try{
     if(db.prepare("SELECT id FROM experiments WHERE status IN ('RUNNING','CANCELLING')").get()) throw new Fault('EXPERIMENT_ACTIVE',409)
     db.prepare('INSERT INTO experiments VALUES(?,?,?,?)').run(id,new Date().toISOString(),'RUNNING',JSON.stringify({profiles,cases:all.filter(c=>ids.includes(c.id)),repeat:b.repeat,suite:b.suite,plannedTokens,maxEvalRuns:limit(),costUpperBound,online,environment:{node:process.version,platform:process.platform}}))
     const insert=db.prepare('INSERT INTO experiment_runs(experimentId,idx,caseId,profileId,revision,repetition,status) VALUES(?,?,?,?,?,?,?)')
     for(const [i,s] of plan.entries())insert.run(id,i,s.caseId,s.profileId,profiles.find(p=>p.id===s.profileId).revision,s.repetition,'PENDING')
     db.exec('COMMIT')
   }catch(e){db.exec('ROLLBACK');throw e}
   return res.code(202).send({id,status:'RUNNING',plannedRuns:plan.length,plannedTokens,maxEvalRuns:limit(),costUpperBound})
 })
 app.get<{Params:{id:string}}>(base+'/experiments/:id',r=>detail(r.params.id))
 app.post<{Params:{id:string}}>(base+'/experiments/:id/cancel',(r,res)=>{
   getExp(r.params.id);if(!db.prepare("UPDATE experiments SET status='CANCELLING' WHERE id=? AND status IN ('RUNNING','CANCELLING')").run(r.params.id).changes)throw new Fault('EXPERIMENT_TERMINAL',409)
   return res.code(202).send({id:r.params.id,status:'CANCELLING'})
 })
 app.get<{Params:{id:string},Querystring:{format?:string}}>(base+'/experiments/:id/export',(r,res)=>{
   const item=detail(r.params.id)
   const f=r.query.format??'json';if(!['json','csv','md'].includes(f))throw new Fault('INVALID_FORMAT',422)
   res.header('Content-Disposition','attachment; filename="experiment-'+r.params.id+'.'+f+'"')
   if(f==='csv')return res.type('text/csv; charset=utf-8').send(csv(item.samples))
   if(f==='md')return res.type('text/markdown; charset=utf-8').send('# HarnessLab experiment '+r.params.id+'\n\n'+item.groups.map(g=>'- '+g.profileId+' · '+g.passed+' / '+g.valid+' validated runs').join('\n'))
   return item
 })
}

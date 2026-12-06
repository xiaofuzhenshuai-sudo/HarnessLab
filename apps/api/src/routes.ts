import type {FastifyInstance,FastifyRequest} from 'fastify';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join} from 'node:path';
import {z} from 'zod';
import {Catalog} from './catalog.ts';
import {profile} from './config.ts';
import {id,now,json,parse} from './db.ts';
import {Fault,scrub,safeFile,sha} from '../../../packages/security/index.ts';
import {Scheduler} from './worker.ts';
const exec=promisify(execFile),P='/api/v1';
const key=(r:FastifyRequest)=>(r.params as Record<string,string>).id;
const query=(r:FastifyRequest)=>r.query as Record<string,string>;
const page=(s:string|undefined,def:number,max=100000000)=>z.coerce.number().int().min(0).max(max).parse(s??def);
const idem=(r:FastifyRequest)=>z.string().min(1).max(128).nullable().parse(r.headers['idempotency-key']??null);
export function routes(app:FastifyInstance,catalog:Catalog,worker:Scheduler){
 const db=catalog.store;
 let checked=0,runner='unknown';
 const paths:{method:string|string[],url:string}[]=[];
 app.addHook('onRoute',o=>{if(o.url.startsWith(P)&&o.method!=='HEAD')paths.push({method:o.method,url:o.url})});
 const detail=(key:string)=>{
   const r=db.run(key),cfg=parse(r.config),v=db.one('SELECT result FROM validations WHERE runId=? ORDER BY id DESC LIMIT 1',key);
   delete r.owner;delete r.lease;delete r.idem;
   const validation=v?parse(v.result):null;
   if(validation?.passed){
     for(const a of db.all('SELECT * FROM artifacts WHERE runId=?',key)){
       try{if(sha(safeFile(join(db.dir,'runs',key,'artifacts'),a.name))===a.sha256)continue}catch{}
       validation.passed=false;validation.invalidated=true;validation.errors=['ARTIFACT_CHANGED'];break;
     }
   }
   const usage=parse(r.usage);
   return scrub({...r,usage,config:{...cfg,skills:cfg.skills.map((s:any)=>({name:s.name,hash:s.hash}))},validation,estimatedCost:estimateCost(usage,cfg.price),billingSource:cfg.price?.source??null});
 };
 app.get(P+'/openapi.json',()=>({openapi:'3.1.0',info:{title:'HarnessLab Local API',version:'1.0'},paths:Object.fromEntries([...new Set(paths.map(p=>p.url))].map(url=>[url.replace(/:(\w+)/g,'{$1}'),Object.fromEntries(paths.filter(p=>p.url===url).map(p=>[String(p.method).toLowerCase(),{responses:{default:{description:'JSON result or structured error'}}}]))]))}));
 app.get(P+'/health',async()=>{if(Date.now()-checked>15000){checked=Date.now();try{await exec('docker',['image','inspect',process.env.RUNNER_IMAGE??'harnesslab-runner:local','--format','{{.Id}}'],{timeout:3500,windowsHide:true});runner='ready'}catch{runner='unavailable'}}
   return {db:db.one('PRAGMA journal_mode').journal_mode,runner,providerConfigured:!!process.env.DEEPSEEK_API_KEY,model:process.env.MODEL_ID??'deepseek-flash',mcp:catalog.registryHash?'ready':'unavailable',node:process.version}});
 const profileRow=(k:string)=>{const p=db.one('SELECT * FROM profiles WHERE id=?',k);if(!p)throw new Fault('PROFILE_NOT_FOUND',404);return {...p,config:parse(p.config)}};
 app.get(P+'/profiles',()=>db.all('SELECT id FROM profiles ORDER BY name').map(r=>profileRow(r.id)));
 app.get(P+'/profiles/:id',r=>profileRow(key(r)));
 for(const mutation of ['post','put'] as const)app[mutation](P+'/profiles'+(mutation==='put'?'/:id':''),(r,reply)=>{
   const b=z.object({id:z.string().regex(/^[a-z0-9_-]{1,72}$/i).optional(),name:z.string().min(1).max(120).optional(),config:profile}).strict().parse(r.body);
   const pid=mutation==='put'?key(r):b.id??id();
   if(mutation==='put'){profileRow(pid);db.set('UPDATE profiles SET name=?,revision=revision+1,config=? WHERE id=?',b.name??pid,json(b.config),pid)}
   else{if(db.one('SELECT id FROM profiles WHERE id=?',pid))throw new Fault('PROFILE_EXISTS',409);db.set('INSERT INTO profiles VALUES(?,?,1,?)',pid,b.name??pid,json(b.config));reply.code(201)}
   return profileRow(pid)
 });
 app.get(P+'/tasks',()=>db.all('SELECT * FROM tasks ORDER BY created DESC LIMIT 200').map(r=>({...r,manifest:parse(r.manifest)})));
 app.post(P+'/tasks',(r,reply)=>{const b=z.object({caseId:z.string().max(120).optional(),goal:z.string().trim().min(1).max(8000).optional(),validatorId:z.enum(['sales','review','combined']).optional()}).strict().parse(r.body);return reply.code(201).send(catalog.createTask(b.caseId,b.goal,b.validatorId))});
 app.post(P+'/tasks/:id/inputs',async(r,reply)=>{const f=await r.file();if(!f||f.fieldname!=='file')throw new Fault('FILE_REQUIRED',422);const buf=await f.toBuffer();if(f.file.truncated)throw new Fault('INPUT_TOO_LARGE',413);return reply.code(201).send(catalog.addInput(key(r),f.filename,buf))});
 app.post(P+'/tasks/:id/runs',async(r,reply)=>{const b=z.object({profileId:z.string().max(128).default('offline'),expectedRevision:z.number().int().positive().optional()}).strict().parse(r.body??{});return reply.code(202).send(await catalog.start(key(r),b.profileId,idem(r),null,b.expectedRevision))});
 app.get(P+'/runs',r=>{const q=query(r);return db.all('SELECT id,taskId,profileId,status,createdAt,startedAt,endedAt,errorCode FROM runs WHERE (? IS NULL OR status=?) ORDER BY createdAt DESC LIMIT ? OFFSET ?',q.status||null,q.status||null,page(q.limit,50,200),page(q.offset,0))});
 app.get(P+'/runs/:id',r=>detail(key(r)));
 app.get(P+'/runs/:id/events',r=>{db.run(key(r));return db.events(key(r),page(query(r).afterSeq,0),page(query(r).limit,200,1000))});
 app.get(P+'/runs/:id/stream',(r,reply)=>{
   const run=key(r);db.run(run);let seq=Math.max(page(query(r).afterSeq,0),page(String(r.headers['last-event-id']??0),0));
   reply.hijack();const res=reply.raw;res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache','x-accel-buffering':'no'});res.write(': connected\n\n');
   let last=Date.now();const pump=()=>{if(res.destroyed||res.writableNeedDrain)return;for(const e of db.events(run,seq,100)){seq=e.seq;last=Date.now();if(!res.write('id: '+seq+'\ndata: '+json(e)+'\n\n'))break}if(Date.now()-last>10000){res.write(': heartbeat\n\n');last=Date.now()}};
   const t=setInterval(pump,200);res.on('close',()=>clearInterval(t));pump();
 });
 app.get(P+'/runs/:id/checkpoints',r=>{db.run(key(r));return db.all('SELECT id,seq,hash,kind,createdAt FROM checkpoints WHERE runId=? ORDER BY id',key(r))});
 app.get(P+'/runs/:id/approvals',r=>{db.run(key(r));return db.all('SELECT a.*,t.name,t.callId FROM approvals a JOIN tool_invocations t ON t.id=a.invocationId WHERE a.runId=? ORDER BY a.rowid',key(r))});
 app.post(P+'/approvals/:id/decision',r=>{
   const b=z.object({argsHash:z.string().regex(/^[a-f0-9]{64}$/),decision:z.enum(['approve','deny'])}).strict().parse(r.body);
   return db.tx(()=>{const a=db.one('SELECT * FROM approvals WHERE id=?',key(r));if(!a)throw new Fault('APPROVAL_NOT_FOUND',404);
     if(db.run(a.runId).status!=='WAITING_APPROVAL'||!db.set("UPDATE approvals SET state=?,decidedAt=? WHERE id=? AND argsHash=? AND state='pending' AND expiresAt>?",b.decision,now(),a.id,b.argsHash,Date.now()).changes)throw new Fault('APPROVAL_CONFLICT',409);
     db.event(a.runId,'approval.resolved',{id:a.id,decision:b.decision,argsHash:b.argsHash});return {id:a.id,state:b.decision}});
 });
 app.post(P+'/runs/:id/cancel',r=>worker.cancel(key(r)));
 app.post(P+'/runs/:id/resume',r=>worker.resume(key(r)));
 app.post(P+'/runs/:id/rerun',async(r,reply)=>{const previous=db.run(key(r));return reply.code(202).send(await catalog.start(previous.taskId,previous.profileId,idem(r),previous.id))});
 app.get(P+'/runs/:id/artifacts',r=>{db.run(key(r));return db.all('SELECT * FROM artifacts WHERE runId=? ORDER BY name',key(r))});
 app.get(P+'/artifacts/:id/download',(r,reply)=>{const a=db.one('SELECT * FROM artifacts WHERE id=?',key(r));if(!a)throw new Fault('ARTIFACT_NOT_FOUND',404);
   const b=safeFile(join(db.dir,'runs',a.runId,'artifacts'),a.name);if(sha(b)!==a.sha256)throw new Fault('ARTIFACT_CHANGED',409);
   return reply.type('application/octet-stream').header('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(a.name)).send(b)});
 app.get(P+'/runs/:id/export',(r,reply)=>{const k=key(r);db.run(k);if(query(r).format==='summary')return detail(k);
   return reply.type('application/x-ndjson').header('Content-Disposition','attachment; filename="trace-'+k+'.jsonl"').send(db.events(k,0,1000000).map(e=>json(e)).join('\n')+'\n')});
 const skill=(r:FastifyRequest)=>{const s=catalog.skillList().find(s=>s.name===key(r));if(!s)throw new Fault('SKILL_NOT_FOUND',404);return s};
 app.get(P+'/skills',()=>catalog.skillList().map(({resources,body,raw,...s})=>s));
 app.get(P+'/skills/:id',skill);
 app.patch(P+'/skills/:id',r=>{const s=skill(r),b=z.object({enabled:z.boolean()}).strict().parse(r.body);db.set('UPDATE skill_versions SET enabled=? WHERE name=?',Number(b.enabled),s.name);return skill(r)});
 app.post(P+'/skills/rescan',()=>catalog.rescan());
 const server=()=>db.all('SELECT meta FROM mcp_servers').map(s=>parse(s.meta));
 const workspace=(r:FastifyRequest)=>{if(key(r)!=='workspace')throw new Fault('SERVER_NOT_FOUND',404)};
 app.get(P+'/mcp/servers',server);
 app.get(P+'/mcp/servers/:id/tools',r=>{workspace(r);return catalog.registry});
 app.post(P+'/mcp/servers/:id/connect',async r=>{workspace(r);await catalog.discover();return server()[0]});
}
function estimateCost(u:any,p:any){if(!p||!u.turns||u.estimatedInput||u.estimatedOutput)return null;return (u.input*p.input+u.output*p.output+u.cacheRead*p.cacheRead+u.cacheWrite*p.cacheWrite)/1000000}


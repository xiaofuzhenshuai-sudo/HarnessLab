import {afterAll,beforeAll,it,expect} from 'vitest';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createApp} from '../../apps/api/src/main.ts';
const dir=mkdtempSync(join(tmpdir(),'hl-api-'));
let service:Awaited<ReturnType<typeof createApp>>;
let base:string;
beforeAll(async()=>{service=await createApp(dir);base=await service.app.listen({host:'127.0.0.1',port:0})});
afterAll(async()=>{await service.app.close();service.db.db.close();rmSync(dir,{recursive:true,force:true,maxRetries:5})});
async function req(path:string,method:'GET'|'POST'|'PUT'|'PATCH'='GET',body?:any,headers:Record<string,string>={}){
 return service.app.inject({url:'/api/v1'+path,method,payload:body,headers:{host:'localhost',...headers}})
}
async function post(path:string,payload:any){const r=await req(path,'POST',payload);expect(r.statusCode,r.body).toBeLessThan(300);return r.json()}
async function waitFor(run:string,state:string[]){for(let i=0;i<400;i++){
 const r=service.db.run(run);if(state.includes(r.status))return r;await delay(80)
}throw Error('State timeout '+service.db.run(run).status)}
it('checks Host, Origin, profile validation and missing resources',async()=>{
 expect((await req('/tasks','POST',{}, {origin:'https://canary.invalid'})).statusCode).toBe(403);
 expect((await req('/health','GET',undefined,{host:'public.test'})).statusCode).toBe(403);
 expect((await req('/profiles','POST',{config:{allowlist:['shell']}})).statusCode).toBe(422);
 expect((await req('/artifacts/other/download')).statusCode).toBe(404);
});
it('locks profiles and inputs per run, binds approvals, downloads real artifacts and resumes SSE',async()=>{
 const p=await post('/profiles',{name:'approve all',config:{approveWrites:true,maxRepairs:0}});
 const t=await post('/tasks',{caseId:'review-conflict'});const path='/tasks/'+t.id+'/runs';
 const start=await req(path,'POST',{profileId:p.id},{'idempotency-key':'first'});
 expect(start.statusCode).toBe(202);const run=start.json().id;
 expect((await req(path,'POST',{profileId:p.id},{'idempotency-key':'first'})).json().id).toBe(run);
 expect((await req(path,'POST',{profileId:'offline'},{'idempotency-key':'first'})).statusCode).toBe(409);
 await req('/profiles/'+p.id,'PUT',{config:{approveWrites:false}});
 for(let i=0;i<2;i++){
   await waitFor(run,['WAITING_APPROVAL']);
   let a:any;
   for(let n=0;n<160;n++){a=(await req('/runs/'+run+'/approvals')).json().find((v:any)=>v.state==='pending');if(a)break;await delay(80)}
   expect(a).toBeTruthy();const decision='/approvals/'+a.id+'/decision';
   expect((await req(decision,'POST',{decision:'approve',argsHash:'0'.repeat(64)})).statusCode).toBe(409);
   await post(decision,{decision:'approve',argsHash:a.argsHash});
   expect((await req(decision,'POST',{decision:'approve',argsHash:a.argsHash})).statusCode).toBe(409);
 }
 await waitFor(run,['SUCCEEDED','FAILED']);
 const detail=(await req('/runs/'+run)).json();expect(detail.validation.passed).toBe(true);expect(detail.config.profileRevision).toBe(1);
 const all=(await req('/runs/'+run+'/events?limit=1000')).json();
 expect(all.map((e:any)=>e.seq)).toEqual(all.map((_:any,i:number)=>i+1));
 const ctl=new AbortController();try{
   const stream=await fetch(base+'/api/v1/runs/'+run+'/stream?afterSeq=3',{headers:{'Last-Event-ID':'6'},signal:ctl.signal});
   const reader=stream.body!.getReader();let s='';
   while(!s.includes('id: 7')){const {value}=await reader.read();s+=new TextDecoder().decode(value)}
   expect(s).not.toContain('id: 6\n');
 }finally{ctl.abort()}
 const a=(await req('/runs/'+run+'/artifacts')).json()[0];
 const target=join(dir,'runs',run,'artifacts',a.name);
 expect((await req('/artifacts/'+a.id+'/download')).rawPayload).toEqual(readFileSync(target));
 // The container owns the inode on Linux. The host owns the directory and can replace the file.
 const replacement=target+'.tampered';
 writeFileSync(replacement,'changed',{flag:'wx'});
 renameSync(replacement,target);
 expect((await req('/artifacts/'+a.id+'/download')).statusCode).toBe(409);
 expect((await req('/runs/'+run)).json().validation.passed).toBe(false);
 expect((await req('/runs/'+run+'/resume','POST',{})).statusCode).toBe(409);
});
it.each(['deny','expire','cancel'])('%s prevents a pending write',async mode=>{
 const p=await post('/profiles',{name:mode,config:{approveWrites:true,maxRepairs:0,limits:{maxSeconds:40}}});
 const t=await post('/tasks',{caseId:'review-basic'}),r=await post('/tasks/'+t.id+'/runs',{profileId:p.id});
 await waitFor(r.id,['WAITING_APPROVAL']);const [a]=(await req('/runs/'+r.id+'/approvals')).json();
 if(mode==='expire')service.db.set('UPDATE approvals SET expiresAt=0 WHERE id=?',a.id);
 if(mode==='cancel')await post('/runs/'+r.id+'/cancel',{});
 expect((await req('/approvals/'+a.id+'/decision','POST',{decision:'deny',argsHash:a.argsHash})).statusCode).toBe(mode==='deny'?200:409);
 if(mode!=='cancel'){
  // Explicitly deny the next distinct write if the scripted transport proposes one.
  for(let i=0;i<200;i++){const pending=(await req('/runs/'+r.id+'/approvals')).json().filter((v:any)=>v.id!==a.id&&v.state==='pending');for(const v of pending)await req('/approvals/'+v.id+'/decision','POST',{decision:'deny',argsHash:v.argsHash});if(service.db.run(r.id).status==='FAILED')break;await delay(80)}
 }
 await waitFor(r.id,['FAILED','CANCELLED']);expect((await req('/runs/'+r.id+'/artifacts')).json()).toEqual([]);
});


import {execFileSync} from 'node:child_process';
import {writeFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';

const base='http://127.0.0.1:'+(process.env.PORT??4317)+'/api/v1';
async function request(path:string,body?:unknown){
 const res=await fetch(base+path,{method:body?'POST':'GET',headers:body?{'content-type':'application/json','idempotency-key':randomUUID()}:undefined,body:body?JSON.stringify(body):undefined});
 assert(res.ok,'HTTP '+res.status+' '+path);return res.json();
}
const profile=await request('/profiles/offline');assert.equal(profile.config.provider,'offline');
const output=process.argv[2]??'data/verification/cases.json';
const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const cases=await request('/eval/cases'), health=await request('/health');
const evidence:{timestamp:string;commit:string;provider:string;samples:unknown[]}={timestamp:new Date().toISOString(),commit,provider:'offline',samples:[]};
mkdirSync(dirname(output),{recursive:true});
for(const fixture of cases){
 const t=await request('/tasks',{caseId:fixture.id});
 const job=await request('/tasks/'+t.id+'/runs',{profileId:'offline'});
 let run;
 for(let i=0;i<900;i++){run=await request('/runs/'+job.id);if(['FAILED','SUCCEEDED','CANCELLED','BUDGET_EXCEEDED','NEEDS_RECONCILIATION','INTERRUPTED','WAITING_APPROVAL'].includes(run.status))break;await wait(500)}
 const artifacts=await request('/runs/'+job.id+'/artifacts');
 for(const a of artifacts){const res=await fetch(base+'/artifacts/'+a.id+'/download');assert(res.ok);assert.equal(createHash('sha256').update(Buffer.from(await res.arrayBuffer())).digest('hex'),a.sha256)}
 const checks=run.validation?.checks??[];
 const sample={caseId:fixture.id,runId:job.id,startedAt:run.startedAt,endedAt:run.endedAt,status:run.status,reason:run.errorCode,passed:run.validation?.passed??false,checks:checks.length,failedChecks:checks.filter((c:{passed:boolean})=>!c.passed),turns:run.usage.turns,toolCalls:run.usage.toolCalls,configHash:run.configHash,runnerImageId:run.config.runnerImageId,artifacts:artifacts.map((a:any)=>({name:a.name,size:a.size,sha256:a.sha256}))};
 evidence.samples.push(sample);
 writeFileSync(output,JSON.stringify({...evidence,health:{node:health.node,db:health.db,mcp:health.mcp,runner:health.runner}},null,2)+'\n');
 console.log(fixture.id,run.status,checks.length,artifacts.length);
 if(!sample.passed||sample.status!=='SUCCEEDED')process.exitCode=1;
}


import {parseArgs} from 'node:util';
import {setTimeout as wait} from 'node:timers/promises';
import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
if(existsSync('.env'))process.loadEnvFile('.env');
const {values}=parseArgs({options:{execute:{type:'boolean'},repeat:{type:'string',default:'3'},out:{type:'string',default:'data/online-evaluation'}}});
const api='http://127.0.0.1:'+(process.env.PORT??4317)+'/api/v1';
async function call(path:string,body?:unknown){
 const res=await fetch(api+path,{method:body?'POST':'GET',headers:body?{'content-type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});
 if(!res.ok)throw Error('HTTP '+res.status+' '+(await res.json()).code);return res.json();
}
const repeat=Number(values.repeat);if(!Number.isInteger(repeat)||repeat<1||repeat>20)throw Error('INVALID_REPEAT');
const cases:string[]=(await call('/eval/cases')).filter((c:any)=>c.scenario==='A').map((c:any)=>c.id);
if(cases.length<4)throw Error('NEED_FOUR_CASES');
const source=await call('/profiles/deepseek');const base=source.config;if(base.provider!=='deepseek')throw Error('DEEPSEEK_PROFILE_REQUIRED');
const settings={E1:[{skillStrategy:'disabled'},{skillStrategy:'on_demand'}],E2:[{skillStrategy:'eager'},{skillStrategy:'on_demand'}],E4:[{maxRepairs:0},{maxRepairs:2}]};
const runs=cases.length*repeat*2*3,cap=Number(process.env.MAX_EVAL_RUNS??24);
const tokens=runs*(base.limits.maxInputTokens+base.limits.maxOutputTokens);
const price=base.price,estimatedCostCeiling=price?runs*(base.limits.maxInputTokens*Math.max(price.input,price.cacheRead,price.cacheWrite)+base.limits.maxOutputTokens*price.output)/1e6:null;
console.log(JSON.stringify({model:base.model,cases,repeat,runs,maxEvalRuns:cap,requestLimit:runs*base.limits.maxTurns,plannedTokenLimit:tokens,estimatedCostCeiling,currency:price?.currency??null,priceDate:price?.effectiveDate??null},null,2));
if(!values.execute)process.exit(0);
if(!Number.isSafeInteger(cap)||runs>cap)throw Error('MAX_EVAL_RUNS_TOO_LOW');
if(!(await call('/health')).providerConfigured)throw Error('MISSING_DEEPSEEK_KEY');
const dir=join(values.out!,new Date().toISOString().replaceAll(':','-'));mkdirSync(dir,{recursive:true});
for(const [name,arms] of Object.entries(settings)){
 const profiles=[];for(const [i,overrides] of arms.entries()){const p=await call('/profiles',{name:name+' online '+i,config:{...base,...overrides}});profiles.push(p.id)}
 const exp=await call('/eval/experiments',{caseIds:cases,profiles,repeat,authorizeOnline:true});
 console.log(name,exp.id);
 for(;;){const e=await call('/eval/experiments/'+exp.id);if(e.status==='COMPLETED'||e.status==='CANCELLED'){writeFileSync(join(dir,name+'.json'),JSON.stringify(e,null,2));if(e.status==='CANCELLED')process.exit(1);break}await wait(1500)}
}


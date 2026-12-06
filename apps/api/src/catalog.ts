import {mkdirSync,readFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {type Case,casesFile,profile} from './config.ts';
import {Store,id,now,parse,json} from './db.ts';
import {checkName,safeFile,safeDir,sha,digest,Fault} from '../../../packages/security/index.ts';
import {scanSkills} from '../../../packages/skills/index.ts';
import {resolveRunnerImage} from '../../../packages/runner/index.ts';
import {connectWorkspace} from '../../../packages/mcp-gateway/index.ts';

export function cases():Case[]{return existsSync(casesFile)?parse(readFileSync(casesFile,'utf8')):[]}
export function workspace(path:string){for(const name of ['inputs','work','artifacts'])mkdirSync(join(path,name),{recursive:true});return safeDir(path)}
export class Catalog{
  skills:ReturnType<typeof scanSkills>=[];
  registry:Awaited<ReturnType<typeof connectWorkspace>>['tools']=[];
  registryHash='';
  constructor(public store:Store){
    for(const [key,settings] of Object.entries({offline:{},managed:{provider:process.env.MODEL_PROVIDER??'offline'},baseline:{provider:process.env.MODEL_PROVIDER??'offline',contextPolicy:'full'},deepseek:{provider:'deepseek'}})){
      store.set('INSERT OR IGNORE INTO profiles VALUES(?,?,1,?)',key,key,json(profile.parse(settings)));
    }
    this.rescan();
  }
  rescan(){this.skills=existsSync('skills')?scanSkills('skills'):[];for(const s of this.skills)this.store.set('INSERT INTO skill_versions VALUES(?,1,?) ON CONFLICT(name) DO UPDATE SET hash=excluded.hash',s.name,s.hash);return this.skillList()}
  skillList(){return this.skills.map(s=>({...s,enabled:!!this.store.one('SELECT enabled FROM skill_versions WHERE name=?',s.name)?.enabled,valid:true}))}
  async discover(){
    let client:Awaited<ReturnType<typeof connectWorkspace>>|undefined;
    try{client=await connectWorkspace(workspace(join(this.store.dir,'registry')));this.registry=client.tools;this.registryHash=client.schemaHash;
      this.store.set('INSERT OR REPLACE INTO mcp_servers VALUES(?,?)','workspace',json({id:'workspace',status:'connected',checkedAt:now(),schemaHash:this.registryHash}));
    }catch(e){this.registry=[];this.registryHash='';this.store.set('INSERT OR REPLACE INTO mcp_servers VALUES(?,?)','workspace',json({id:'workspace',status:'error',error:'MCP_CONNECT_FAILED'}));throw e}
    finally{await client?.close()}
  }
  createTask(caseId:string|undefined,goal?:string,validatorId?:string){
    const seed=cases().find(c=>c.id===caseId);
    if(caseId&&!seed)throw new Fault('CASE_NOT_FOUND',404);
    const validator=seed?.validator??validatorId;
    if(!validator||!['sales','review','combined'].includes(validator))throw new Fault('UNKNOWN_VALIDATOR',422);
    const contract=seed?.expectedArtifacts??({sales:['cleaned.csv','summary.json','report.docx'],review:['action_items.json','report.md'],combined:['cleaned.csv','summary.json','report.docx','action_items.json','report.md','manifest.json','overview.md']}[validator]);
    const key=id(),dir=join(this.store.dir,'tasks',key);
    mkdirSync(dir,{recursive:true});
    for(const input of seed?.inputs??[]){
      const buf=safeFile(join('benchmarks/fixtures',seed!.id),input.name);if(sha(buf)!==input.sha256)throw new Fault('FIXTURE_HASH_MISMATCH',409);
      writeFileSync(join(dir,input.name),buf,{flag:'wx'});
    }
    const target=goal??seed?.goal;if(!target)throw new Fault('GOAL_REQUIRED',422);
    const manifest={caseId,validator,expectedArtifacts:contract};
    this.store.set('INSERT INTO tasks VALUES(?,?,?,?)',key,target,json(manifest),now());return {id:key,goal:target,...manifest}
  }
  getTask(key:string){const t=this.store.one('SELECT * FROM tasks WHERE id=?',key);if(!t)throw new Fault('TASK_NOT_FOUND',404);return t}
  addInput(key:string,name:string,data:Buffer){
    this.getTask(key);checkName(name);const dir=safeDir(join(this.store.dir,'tasks',key));
    if(data.length>8*1024*1024||readdirSync(dir).length>=16)throw new Fault('INPUT_LIMIT',413);
    if(existsSync(join(dir,name)))throw new Fault('INPUT_EXISTS',409);
    writeFileSync(join(dir,name),data,{flag:'wx'});return {name,size:data.length,sha256:sha(data)}
  }
  async start(taskId:string,profileId:string,idem:string|null,parent:string|null=null,expectedRevision?:number){
    const runnerImageId=await resolveRunnerImage().catch(()=>null);
    const t=this.getTask(taskId),p=this.store.one('SELECT * FROM profiles WHERE id=?',profileId);
    if(!p)throw new Fault('PROFILE_NOT_FOUND',404);
    if(idem){const existing=this.store.one('SELECT * FROM runs WHERE taskId=? AND idem=?',taskId,idem);if(existing){if(existing.profileId!==profileId)throw new Fault('IDEMPOTENCY_CONFLICT',409);return {id:existing.id,status:existing.status}}}
    if(expectedRevision!==undefined&&p.revision!==expectedRevision)throw new Fault('PROFILE_REVISION_CHANGED',409);
    if(!runnerImageId)throw new Fault('RUNNER_UNAVAILABLE',503);
    if(!this.registryHash)throw new Fault('MCP_UNAVAILABLE',503);
    const cfg=profile.parse(parse(p.config));
    if(cfg.provider==='deepseek'&&!process.env.DEEPSEEK_API_KEY)throw new Fault('MISSING_PROVIDER_KEY',409);
    const key=id(),dir=workspace(join(this.store.dir,'runs',key));
    const inputs=readdirSync(safeDir(join(this.store.dir,'tasks',taskId))).sort().map(name=>{
      const b=safeFile(join(this.store.dir,'tasks',taskId),name);writeFileSync(join(dir,'inputs',name),b,{flag:'wx'});return {name,sha256:sha(b),size:b.length};
    });
    const frozen={...cfg,runnerImageId,profileRevision:p.revision,goal:t.goal,...parse(t.manifest),inputs,skills:this.skillList().filter(s=>s.enabled),schemaHash:this.registryHash,dependencyHash:sha(readFileSync('package-lock.json')),model:cfg.provider==='offline'?'scripted-v1':cfg.model,baseUrl:process.env.DEEPSEEK_BASE_URL??'https://api.deepseek.com',runnerImage:process.env.RUNNER_IMAGE??'harnesslab-runner:local'};
    this.store.tx(()=>{
      this.store.set('INSERT INTO runs(id,taskId,profileId,parentRunId,config,configHash,status,createdAt,idem) VALUES(?,?,?,?,?,?,?,?,?)',key,taskId,profileId,parent,json(frozen),digest(frozen),'QUEUED',now(),idem);
      this.store.set('INSERT INTO tool_snapshots VALUES(?,?,?)',key,this.registryHash,json(this.registry));this.store.event(key,'run.state',{status:'QUEUED'});
    });return {id:key,status:'QUEUED'}
  }
}

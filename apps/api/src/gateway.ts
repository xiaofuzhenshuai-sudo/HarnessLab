import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {Store,id,now,json,parse} from './db.ts';
import {digest,scrub,checkTool,Fault} from '../../../packages/security/index.ts';
import {actionOutputs,reconcileEffect} from '../../../packages/runner/index.ts';
import {faultPoint,transition} from './lifecycle.ts';
import type {Call} from '../../../packages/runtime/types.ts';
import type {SkillSession} from '../../../packages/skills/index.ts';
import type {connectWorkspace} from '../../../packages/mcp-gateway/index.ts';
import type {Profile} from './config.ts';

export class Gateway{
  constructor(private db:Store,private key:string,private dir:string,private owner:string,private cfg:Profile,private mcp:Awaited<ReturnType<typeof connectWorkspace>>,private skills:SkillSession,private reconnect:()=>Promise<Awaited<ReturnType<typeof connectWorkspace>>>){}
  fence(){const r=this.db.run(this.key);if(r.owner!==this.owner || r.lease<Date.now())throw new Fault('LEASE_LOST',409)}
  evt(type:string,details:unknown){this.fence();this.db.event(this.key,type,details)}
  async approval(invocation:string,argsHash:string,signal:AbortSignal){
    const db=this.db,key=this.key;
    let entry=db.one('SELECT * FROM approvals WHERE invocationId=? ORDER BY rowid DESC LIMIT 1',invocation);
    if(!entry){const aid=id();db.tx(()=>{this.fence();db.set('INSERT INTO approvals VALUES(?,?,?,?,?,?,?)',aid,key,invocation,argsHash,'pending',Date.now()+120000,null);this.evt('approval.created',{id:aid,argsHash,invocation});transition(db,key,'WAITING_APPROVAL',null,this.owner)});entry={id:aid}}
    for(;;){signal.throwIfAborted();this.fence();const a=db.one('SELECT * FROM approvals WHERE id=?',entry.id);
      if(a.state!=='pending'||a.expiresAt<=Date.now()){
        db.tx(()=>{if(db.run(key).status==='WAITING_APPROVAL')transition(db,key,'RUNNING',null,this.owner);
          if(a.expiresAt<=Date.now())db.set("UPDATE approvals SET state='expired' WHERE id=? AND state IN ('pending','approve')",a.id)});
        if(a.state!=='approve'||a.argsHash!==argsHash||a.expiresAt<=Date.now())throw new Fault('APPROVAL_DENIED',403);
        if(!db.set("UPDATE approvals SET state='consumed' WHERE id=? AND state='approve' AND argsHash=? AND expiresAt>?",a.id,argsHash,Date.now()).changes)throw new Fault('APPROVAL_CONSUMED',409);
        return;
      }
      await wait(100,undefined,{signal});
    }
  }
  async invoke(call:Call,signal:AbortSignal):Promise<unknown>{
    const db=this.db,key=this.key,hash=digest(call.args),started=Date.now(),common={callId:call.id,name:call.name,argsHash:hash,schemaHash:this.mcp.schemaHash};
    this.evt('tool.proposed',{...common,args:call.args});
    try{checkTool(this.cfg.allowlist,call.name,call.args)}catch(e){this.evt('tool.denied',common);throw e}
    const write=call.name==='mcp__workspace__run_report_action';
    const outputs=write?actionOutputs(String(call.args.action)):[];
    let inv=db.one('SELECT * FROM tool_invocations WHERE runId=? AND callId=?',key,call.id);
    if(inv && (inv.argsHash!==hash||inv.name!==call.name))throw new Fault('CALL_ID_CONFLICT',409);
    if(inv?.status==='done'){this.evt('tool.reused',common);return parse(inv.result)}
    if(inv?.status==='error')throw new Fault('PREVIOUS_TOOL_ERROR',422);
    if(!inv){
      const uuid=id();db.tx(()=>{this.fence();db.set('INSERT INTO tool_invocations VALUES(?,?,?,?,?,?,?,?,?)',uuid,key,call.id,call.name,hash,key+'-'+uuid,'intent',null,now());this.evt('tool.allowed',common)});
      inv=db.one('SELECT * FROM tool_invocations WHERE id=?',uuid);
    }
    const finish=(result:unknown)=>{db.tx(()=>{this.fence();db.set("UPDATE tool_invocations SET status='done',result=? WHERE id=?",json(result??null),inv.id);this.evt('tool.end',{...common,durationMs:Date.now()-started,result})});return result};
    if(write&&inv.status==='started'){
      const receipt=await reconcileEffect(this.dir,inv.effect);
      if(!receipt){db.tx(()=>transition(db,key,'NEEDS_RECONCILIATION','EFFECT_UNKNOWN',this.owner));throw new Fault('EFFECT_UNKNOWN',409)}
      return finish({artifacts:receipt,reconciled:true});
    }
    try{
      if(write){faultPoint('after-intent');if(this.cfg.approveWrites||outputs.some(n=>existsSync(join(this.dir,'artifacts',n))))await this.approval(inv.id,hash,signal)}
      this.fence();signal.throwIfAborted();
      db.tx(()=>{db.set("UPDATE tool_invocations SET status='started' WHERE id=?",inv.id);this.evt('tool.start',{...common,serverId:call.name.startsWith('mcp__')?'workspace':null})});
      if(write)faultPoint('unknown-dispatch');
      let result:unknown;
      if(call.name==='read_tool_result'){
        const ref=String(call.args.ref);if(!/^[a-f\d-]{36}$/.test(ref))throw new Fault('INVALID_RESULT_REF');
        const offset=Number(call.args.offset??0);if(!Number.isSafeInteger(offset)||offset<0)throw new Fault('INVALID_OFFSET');
        result={ref,offset,text:readFileSync(join(this.dir,'work','results',ref),'utf8').slice(offset,offset+2048)};
      }else if(call.name==='activate_skill'||call.name==='read_skill_resource'){
        result=this.skills.invoke(call.name,call.args);this.evt(call.name==='activate_skill'?'skill.activation':'skill.resource',{...common,args:call.args,estimatedTokens:Math.ceil(Buffer.byteLength(json(result))/3)});
      }else {
        const inject=process.env.HARNESS_TEST_MODE==='1'&&process.env.HARNESS_TEST_MCP_DROP_ONCE==='1'&&!write&&!db.one("SELECT seq FROM events WHERE runId=? AND type='mcp.fault_injected'",key);
        if(inject){await this.mcp.close();this.evt('mcp.fault_injected',{...common,reason:'closed stdio transport'})}
        try{result=await this.mcp.invoke(call.name,call.args,signal,call.id,inv.effect)}
        catch(e){
          if(write||signal.aborted||this.cfg.limits.retries<1||!/closed|connect|transport/i.test(String(e)))throw e;
          this.evt('mcp.reconnect',common);this.mcp=await this.reconnect();this.fence();signal.throwIfAborted();
          result=await this.mcp.invoke(call.name,call.args,signal,call.id,inv.effect);
        }
      }
      if(write)faultPoint('after-effect');
      const out=scrub(result),body=json(out??null);const resultDir=join(this.dir,'work','results');mkdirSync(resultDir,{recursive:true});writeFileSync(join(resultDir,inv.id),body.slice(0,131072));
      return finish(body.length>12000?{ref:inv.id,preview:body.slice(0,4096),length:body.length}:out);
    }catch(e){
      this.fence();
      // Losing a transport after dispatch does not establish whether a write happened.
      const dispatched=db.one('SELECT status FROM tool_invocations WHERE id=?',inv.id).status==='started';
      if(write && dispatched && (signal.aborted||/closed|disconnect|timeout|timed out|transport|EFFECT_UNKNOWN|RECONCILIATION_REQUIRED/i.test(String(e)))){
        db.tx(()=>transition(db,key,'NEEDS_RECONCILIATION','EFFECT_UNKNOWN',this.owner));throw e;
      }
      db.tx(()=>{db.set("UPDATE tool_invocations SET status='error' WHERE id=?",inv.id);this.evt('tool.error',{...common,error:String(e).slice(0,240),durationMs:Date.now()-started})});throw e;
    }
  }
}


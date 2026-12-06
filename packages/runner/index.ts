import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { mkdir, readFile, writeFile, rename, lstat, chmod } from "node:fs/promises";
import { directory, files, validName, hash } from "./files.ts";

const outputs:Record<string,string> = Object.freeze({
  clean_sales:"cleaned.csv", summarize_sales:"summary.json", write_sales_report:"report.docx",
  merge_items:"action_items.json", write_review:"report.md", assemble_manifest:"manifest.json", write_overview:"overview.md"
});
export const actions = Object.keys(outputs);
export function actionOutputs(action:string):string[] {
  if(!Object.hasOwn(outputs, action)) throw Error("UNREGISTERED_ACTION");
  return [outputs[action]];
}
type Artifact = {name:string;sha256:string;size:number};
export type ValidationResult = {passed:boolean; checks:{name:string;passed:boolean}[]; errors:string[];artifactHashes:{name:string;sha256:string}[]};

async function subdir(base:string, dir:string) {
  const dest = path.join(await directory(base),dir);
  await mkdir(dest,{recursive:true});
  return directory(dest);
}

const dockerEnv = Object.fromEntries(Object.entries(process.env).filter(([key])=>
  ["PATH","HOME","APPDATA","LOCALAPPDATA","USERPROFILE","SYSTEMROOT","WINDIR","SYSTEMDRIVE","TEMP","TMP","DOCKER_CONFIG","DOCKER_CONTEXT"].includes(key.toUpperCase())));
export async function resolveRunnerImage(expected?:string):Promise<string> {
  const tag = process.env.RUNNER_IMAGE || "harnesslab-runner:local";
  if(!/^[a-z0-9][a-z0-9./:@_-]{0,190}$/.test(tag)) throw Error("INVALID_RUNNER_IMAGE");
  let id;
  try {
    const result=await promisify(execFile)("docker",["image","inspect","--format","{{.Id}}",tag],
      {windowsHide:true,timeout:5000,env:dockerEnv});
    id=result.stdout.trim();
  } catch {throw Error("DOCKER_IMAGE_UNAVAILABLE");}
  if(!/^sha256:[0-9a-f]{64}$/.test(id))throw Error("DOCKER_INVALID_IMAGE_ID");
  if(expected && expected!==id)throw Error("DOCKER_IMAGE_CHANGED");
  return id;
}
async function container(dir:string, args:string[], stage?:string, signal?:AbortSignal, expectedImage?:string) {
  signal?.throwIfAborted();
  const root = await directory(dir);
  const inputs = await directory(path.join(root,"inputs"));
  const artifacts = await directory(path.join(root,"artifacts"));
  await Promise.all([files(inputs),files(artifacts)]);
  const image = await resolveRunnerImage(expectedImage ?? process.env.HARNESSLAB_RUNNER_ID);
  const name = "harnesslab-"+randomUUID();
  const argv = ["run","--rm","--pull","never","--name",name,"--label","harnesslab.run="+hash(root).slice(0,24),
    "--network","none","--read-only","--cap-drop","ALL","--user","65534:65534","--security-opt","no-new-privileges",
    "--memory","192m","--memory-swap","192m","--cpus","0.5","--pids-limit","32","--ulimit","fsize=8388608:8388608",
    "--tmpfs","/tmp:rw,nosuid,nodev,noexec,size=16m","--mount","type=bind,src="+inputs+",dst=/inputs,readonly",
    "--mount","type=bind,src="+artifacts+",dst=/artifacts,readonly"];
  if(stage) argv.push("--mount","type=bind,src="+await directory(stage)+",dst=/output");
  argv.push(image,...args);
  const child = spawn("docker",argv,{windowsHide:true,shell:false,env:dockerEnv,stdio:["ignore","pipe","pipe"]});
  const chunks:Buffer[]=[]; let bytes=0;
  let failure:string|undefined;
  const kill = (reason:string)=>{failure??=reason;child.kill();};
  const abort = ()=>kill("RUNNER_CANCELLED");
  const timer = setTimeout(()=>kill("RUNNER_TIMEOUT"),32_000);
  signal?.addEventListener("abort",abort,{once:true});
  if(signal?.aborted)abort();
  child.stdout.on("data",(chunk:Buffer)=>{bytes+=chunk.length;if(bytes>65536)kill("RUNNER_OUTPUT_LIMIT");else chunks.push(chunk);});
  child.stderr.resume();
  try{
    const code = await new Promise<number|null>((resolve,reject)=>{
      child.once("error",()=>reject(Error("DOCKER_UNAVAILABLE")));
      child.once("close",resolve);
    });
    if(failure)throw Error(failure);
    const stdout=Buffer.concat(chunks).toString("utf8");
    if(code!==0) {
      const reason = stdout.match(/^\s*\{"error":\s*"([A-Za-z]+)"\}/)?.[1];
      throw Error(reason ? "ACTION_FAILED_"+reason : "DOCKER_FAILED_"+code);
    }
    return JSON.parse(stdout);
  }finally{
    clearTimeout(timer);
    signal?.removeEventListener("abort",abort);
    if(failure) await promisify(execFile)("docker",["rm","-f",name],{windowsHide:true,timeout:5000,env:dockerEnv}).catch(()=>{});
  }
}

async function maybeRead(file:string) {
  try { const s=await lstat(file); if(!s.isFile() || s.isSymbolicLink() || s.nlink>1 || s.size>8*1024**2) throw Error("UNSAFE_FILE");
    return await readFile(file);
  } catch(error){if((error as NodeJS.ErrnoException).code==="ENOENT")return null;throw error;}
}
type Receipt = {effect:string;state:"staged"|"committed";artifact:Artifact};
async function writeReceipt(target:string, data:Receipt) {
  const temp=target+"."+randomUUID()+".tmp";
  await writeFile(temp, JSON.stringify(data),{flag:"wx",flush:true});
  await rename(temp,target);
}
async function slots(dir:string,effectId:string) {
  if(!effectId || effectId.length>512)throw Error("INVALID_EFFECT_ID");
  const work=await directory(path.join(await directory(dir),"work"));
  await chmod(work,0o700);
  const receipts=await subdir(work,"receipts");
  const id=hash(effectId);
  return {receipt:path.join(receipts,id+".json"),stage:path.join(work,"stage-"+id)};
}

/** A staged receipt predates atomic publish. Only reconcile a file with the exact recorded bytes. */
export async function reconcileEffect(dir:string,effectId:string):Promise<Artifact[]|null> {
  const slot=await slots(dir,effectId);
  const raw=await maybeRead(slot.receipt);
  if(!raw)return null;
  const r:Receipt=JSON.parse(raw.toString());
  const a=r.artifact;
  if(r.effect!==effectId || !Object.values(outputs).includes(a.name) || !/^[0-9a-f]{64}$/.test(a.sha256))throw Error("INVALID_RECEIPT");
  const dest=path.join(await directory(path.join(dir,"artifacts")),a.name);
  const actual=await maybeRead(dest);
  if(!actual || hash(actual)!==a.sha256) {
    if(r.state!=="staged")return null;
    const source=path.join(await directory(slot.stage),a.name);
    const staged=await maybeRead(source);
    if(!staged || hash(staged)!==a.sha256)return null;
    await rename(source,dest);
  }
  if(r.state!=="committed")await writeReceipt(slot.receipt,{...r,state:"committed"});
  return [a];
}

export async function performAction(dir:string,action:string,effectId:string,signal?:AbortSignal) {
  const [name]=actionOutputs(action);
  const slot=await slots(dir,effectId);
  if(await maybeRead(slot.receipt)) {
    const artifacts=await reconcileEffect(dir,effectId);
    if(!artifacts || artifacts[0].name!==name)throw Error("EFFECT_RECONCILIATION_REQUIRED");
    return {action,artifacts,reused:true};
  }
  // This directory is mounted only into this single fixed action. Linux bind mounts retain host uid/gid.
  await mkdir(slot.stage,{recursive:true});
  await directory(slot.stage);
  await chmod(slot.stage,0o777);
  if((await files(slot.stage)).length)throw Error("INCOMPLETE_EFFECT_STAGE");
  await container(dir,[action],slot.stage,signal);
  signal?.throwIfAborted();
  const found=await files(slot.stage,true);
  if(found.length!==1 || found[0].name!==name || !found[0].sha256 || !found[0].size) throw Error("ARTIFACT_CONTRACT");
  const artifact={name,size:found[0].size,sha256:found[0].sha256};
  await writeReceipt(slot.receipt,{state:"staged",effect:effectId,artifact});
  const artifacts=await reconcileEffect(dir,effectId);
  if(!artifacts)throw Error("EFFECT_RECONCILIATION_REQUIRED");
  return {action,artifacts,reused:false};
}

export async function inspect(dir:string,kind:"inspect_table"|"inspect_document",name:string,signal?:AbortSignal) {
  if(!validName(name) || !(await files(path.join(dir,"inputs"))).some(f=>f.name===name))throw Error("UNKNOWN_INPUT");
  if(!["inspect_table","inspect_document"].includes(kind))throw Error("UNKNOWN_INSPECTOR");
  return container(dir,[kind,name],undefined,signal);
}
export async function validateRun(dir:string,validator:string,signal?:AbortSignal,expectedImage?:string):Promise<ValidationResult> {
  if(!["sales","review","combined"].includes(validator))throw Error("UNKNOWN_VALIDATOR");
  return container(dir,["validate",validator],undefined,signal,expectedImage);
}




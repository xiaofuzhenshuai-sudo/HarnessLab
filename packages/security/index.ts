import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,realpathSync,statSync} from 'node:fs';
import {resolve,dirname,basename} from 'node:path';

export class Fault extends Error {
  constructor(public code:string, public statusCode=400, message=code){super(message)}
}
export const sha=(data:string|Buffer)=>createHash('sha256').update(data).digest('hex');
export function canonical(x:unknown):string {
  if(Array.isArray(x)) return '['+x.map(canonical).join(',')+']';
  if(x && typeof x==='object') return '{'+Object.entries(x).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>JSON.stringify(k)+':'+canonical(v)).join(',')+'}';
  return JSON.stringify(x);
}
export const digest=(x:unknown)=>sha(canonical(x));
export function checkName(file:string){
  if(typeof file!=='string'||!/^([\p{L}\p{N}_-][\p{L}\p{N}_. -]{0,89})\.(csv|xlsx|txt|md|docx|json)$/iu.test(file)||file.includes('..')||/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(file)) throw new Fault('INVALID_FILE',422);
  return file;
}
const equalPath=(a:string,b:string)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
export function safeDir(path:string) {
  const p=resolve(path);
  if(!equalPath(realpathSync.native(p),p)||lstatSync(p).isSymbolicLink()||!statSync(p).isDirectory()) throw new Fault('UNSAFE_DIRECTORY',422);
  return p;
}
export function safeFile(dir:string,name:string,max=16*1024*1024){
  const f=resolve(safeDir(dir),checkName(name)),s=lstatSync(f);
  if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||!equalPath(dirname(realpathSync.native(f)),resolve(dir))||basename(f)!==name) throw new Fault('UNSAFE_FILE',422);
  if(s.size>max) throw new Fault('FILE_TOO_LARGE',413);
  return readFileSync(f);
}
export const mcpNames=['list_inputs','inspect_table','inspect_document','run_report_action','list_artifacts'].map(x=>'mcp__workspace__'+x);
export const toolNames=[...mcpNames,'activate_skill','read_skill_resource','read_tool_result'];
export function checkTool(allowed:string[],name:string,args:Record<string,unknown>){
  if(!toolNames.includes(name)||!allowed.includes(name))throw new Fault('TOOL_DENIED',403);
  if(!args||Array.isArray(args)||typeof args!=='object')throw new Fault('INVALID_ARGS',422);
  if('file' in args)checkName(args.file as string);
}
export function scrub(value:unknown):unknown{
  if(typeof value==='string'){
    let str=value;
    const key=process.env.DEEPSEEK_API_KEY;
    if(key)str=str.split(key).join('[redacted]');
    return str.replace(/\bBearer\s+[^\s"']+|\bsk-[\w-]{6,}/gi,'[redacted]');
  }
  if(Array.isArray(value))return value.map(scrub);
  if(value && typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([k])=>!/(authorization|api.?key|reasoning_content|^thinking$|^secret$|^env$|approvalToken)/i.test(k)).map(([k,v])=>[k,scrub(v)]));
  return value;
}
export function localOrigin(host:string|undefined,origin:string|undefined){
  if(!host||!/^((localhost|127\.0\.0\.1)(:\d{1,5})?)$/i.test(host))throw new Fault('INVALID_HOST',403);
  if(origin!==undefined && origin!=='http://'+host)throw new Fault('INVALID_ORIGIN',403);
}

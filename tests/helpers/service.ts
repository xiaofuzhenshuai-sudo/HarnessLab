import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
export async function launch(dir:string,fault?:string,extra:Record<string,string>={}){
 const proc=spawn(process.execPath,['--import','tsx','apps/api/src/main.ts'],{env:{...process.env,PORT:'0',DATA_DIR:dir,HARNESS_TEST_MODE:'1',HARNESS_TEST_CRASH:fault??'',HARNESS_TEST_OMIT_FINAL:'0',...extra},stdio:['ignore','pipe','pipe'],windowsHide:true});
 const exited=once(proc,'exit');let log='';
 proc.stdout.on('data',b=>{log+=b});proc.stderr.on('data',b=>{log+=b});
 for(let i=0;!log.includes('HarnessLab http:');i++){if(i>300||proc.exitCode!==null){proc.kill();throw Error('boot failed '+log.slice(-800))}await wait(100)}
 const url=log.match(/http:\/\/127\.0\.0\.1:\d+/)![0]+'/api/v1';
 async function call(path:string,body?:unknown){
   const res=await fetch(url+path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
   const obj=await res.json();if(!res.ok)throw Error(obj.code??'HTTP '+res.status);return obj;
 }
 const status=async(id:string,states:string[])=>{for(let i=0;i<600;i++){const r=await call('/runs/'+id);if(states.includes(r.status))return r;await wait(200)}throw Error('Run timed out')};
 return {proc,exited,url,call,status,async stop(){if(proc.exitCode===null&&proc.signalCode===null)proc.kill();await exited}};
}


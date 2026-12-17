import {spawn} from 'node:child_process'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createServer,type AddressInfo} from 'node:net'
import {setTimeout as delay} from 'node:timers/promises'
export async function fresh(){
 const socket=createServer()
 await new Promise<void>(r=>socket.listen(0,'127.0.0.1',r))
 const port=(socket.address() as AddressInfo).port
 await new Promise<void>(r=>socket.close(()=>r()))
 return {dir:mkdtempSync(join(tmpdir(),'harness-eval-')),port}
}
export async function start(slot:{port:number,dir:string},extra:Record<string,string>={}){
 const base='http://127.0.0.1:'+slot.port+'/api/v1'
 const child=spawn(process.execPath,['--import','tsx','apps/api/src/main.ts'],{stdio:['ignore','pipe','pipe'],windowsHide:true,
 env:{...process.env,DATA_DIR:slot.dir,PORT:String(slot.port),DEEPSEEK_API_KEY:'',MODEL_PROVIDER:'offline',HARNESS_TEST_MODE:'1',HARNESS_TEST_CRASH:'',HARNESS_TEST_OMIT_FINAL:'',...extra}})
 let stderr='';child.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-4000)});child.stdout.resume()
 const exit=new Promise(r=>child.on('exit',r))
 async function call(path:string,body?:unknown){
   const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)})
   if(!r.ok)throw Error(path+': '+r.status+' '+await r.text());return r.json()
 }
 const stop=async(signal:NodeJS.Signals='SIGTERM')=>{
   if(child.exitCode===null&&child.signalCode===null)child.kill(signal)
   // A browser inspecting the demo can keep a long-lived SSE connection open.
   const force=setTimeout(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL')},5000)
   try{await exit}finally{clearTimeout(force)}
 }
 try{
   for(let i=0;i<120;i++){if(child.exitCode!==null)throw Error('API startup failed '+stderr);try{await call('/health');return {call,stop,exit,base}}catch{}await delay(250)}
   throw Error('API readiness timeout '+stderr)
 }catch(e){await stop();throw e}
}
export async function until<T>(read:()=>Promise<T>,ready:(v:T)=>boolean,max=360000){
 const end=Date.now()+max
 while(Date.now()<end){const v=await read();if(ready(v))return v;await delay(350)}
 throw Error('Experiment timed out')
}

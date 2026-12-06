import { parseArgs } from 'node:util'
import { writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'

if(existsSync('.env'))process.loadEnvFile('.env')
const { values, positionals } = parseArgs({ allowPositionals:true, options:{
  case:{type:'string'}, profile:{type:'string'}, run:{type:'string'}, export:{type:'string'},
  suite:{type:'string'}, profiles:{type:'string'}, repeat:{type:'string'}, experiment:{type:'string'},
  detach:{type:'boolean'}, 'authorize-online':{type:'boolean'}, help:{type:'boolean'}
}})
const base = 'http://127.0.0.1:' + (process.env.PORT || '4317') + '/api/v1'
const command = positionals[0]
async function call(path:string, method='GET', body?:unknown, raw=false) {
  const response=await fetch(base+path,{method, headers:{...(body?{'content-type':'application/json'}:{}),'idempotency-key':crypto.randomUUID()},body:body?JSON.stringify(body):undefined})
  const text=await response.text()
  if(!response.ok) throw new Error(response.status+' '+text)
  return raw ? text : JSON.parse(text)
}
const print=(value:unknown)=>console.log(JSON.stringify(value,null,2))
const terminal = new Set(['SUCCEEDED','CANCELLED','FAILED','BUDGET_EXCEEDED','INTERRUPTED','NEEDS_RECONCILIATION','COMPLETED'])
async function follow(path:string){
  for(;;){
    const item=await call(path)
    if(terminal.has(item.status)){
      print(item)
      if(!['SUCCEEDED','COMPLETED'].includes(item.status) || item.samples?.some((s:{status:string})=>s.status!=='SUCCEEDED')) process.exitCode=1
      return
    }
    await delay(500)
  }
}
async function main(){
  if(values.help || !command){console.log('harness run --case sales-basic --profile offline [--detach]\nstatus|verify|resume|cancel|rerun --run ID\ntrace --run ID --export FILE\neval --suite core --profiles A,B --repeat N [--case ID] [--authorize-online] [--detach]\nexperiment --experiment ID');return}
  if(command==='run'){
    const task=await call('/tasks','POST',{caseId:values.case || 'sales-basic'})
    const run=await call('/tasks/'+task.id+'/runs','POST',{profileId:values.profile || 'offline'})
    print(run); if(!values.detach) await follow('/runs/'+run.id);return
  }
  if(command==='eval'){
    const result=await call('/eval/experiments','POST',{suite:values.suite || 'core',caseIds:values.case?.split(','),profiles:(values.profiles || 'baseline,managed').split(','),repeat:Number(values.repeat || 1),authorizeOnline:!!values['authorize-online']})
    print(result); if(!values.detach) await follow('/eval/experiments/'+result.id);return
  }
  if(command==='experiment' && values.experiment){print(await call('/eval/experiments/'+encodeURIComponent(values.experiment)));return}
  if(!values.run) throw new Error('--run ID required')
  const path='/runs/'+encodeURIComponent(values.run)
  if(command==='status' || command==='verify'){
    const data=await call(path); print(command==='verify'?data.validation:data)
    if(command==='verify'?data.validation?.passed!==true:terminal.has(data.status)&&data.status!=='SUCCEEDED') process.exitCode=1
  }else if(command==='trace'){
    const data=await call(path+'/export','GET',undefined,true)
    if(values.export) await writeFile(values.export,data);else process.stdout.write(data)
  }else if(['resume','cancel','rerun'].includes(command)){
    const data=await call(path+'/'+command,'POST');print(data)
    if(command!=='cancel' && !values.detach) await follow('/runs/'+(data.id || values.run))
  }else throw new Error('Unknown command: '+command)
}
main().catch(error=>{console.error(error.message);process.exitCode=1})

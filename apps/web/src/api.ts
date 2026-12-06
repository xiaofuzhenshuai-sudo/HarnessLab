import {ref,onMounted} from 'vue'
export const base='/api/v1'
export async function api(path:string,method='GET',body?:unknown){
 const form=body instanceof FormData
 const res=await fetch(base+path,{method,headers:{...(body&&!form?{'Content-Type':'application/json'}:{}),...(method==='POST'?{'Idempotency-Key':crypto.randomUUID()}:{})},body:form?body:body?JSON.stringify(body):undefined})
 if(!res.ok){const text=await res.text();let msg=text;try{const e=JSON.parse(text);msg=e.message||e.code}catch{}throw Error(res.status+' · '+msg)}
 return res.status===204?null:res.json()
}
export function useLoad(fn:()=>Promise<void>){
 const loading=ref(true),error=ref('')
 async function run(){error.value='';loading.value=true;try{await fn()}catch(e){error.value=String(e)}finally{loading.value=false}}
 onMounted(run)
 return {loading,error,refresh:run}
}
export const date=(s?:string)=>s?new Date(s).toLocaleString('zh-CN',{hour12:false}):'—'
export const go=(view:string,id='')=>{location.hash='/'+view+(id?'/'+encodeURIComponent(id):'')}
export const format=(v:unknown)=>JSON.stringify(v,null,2)
export const statuses=['QUEUED','RUNNING','VERIFYING','RETRY_WAIT','WAITING_APPROVAL','SUCCEEDED','FAILED','CANCELLED','INTERRUPTED','NEEDS_RECONCILIATION','BUDGET_EXCEEDED']
export const terminal=['SUCCEEDED','FAILED','CANCELLED','INTERRUPTED','NEEDS_RECONCILIATION','BUDGET_EXCEEDED']

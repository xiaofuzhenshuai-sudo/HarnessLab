import {z} from 'zod'
import {profile} from './config.ts'

type Schema = Record<string,unknown>
type Parameter = {name:string;in:'header'|'query'|'path';required?:boolean;schema:Schema;description?:string}
type Content = Record<string,{schema:Schema}>
interface Operation {
  summary:string
  response:Schema
  status?:number
  parameters?:Parameter[]
  request?:Schema
  requestMedia?:string
  optionalBody?:boolean
  content?:Content
  errors?:number[]
}

const string={type:'string'},number={type:'number'},integer={type:'integer'},bool={type:'boolean'}
const nullableString={type:['string','null']},nullableNumber={type:['number','null']}
const timestamp={type:'string',format:'date-time'},hash={type:'string',pattern:'^[a-f0-9]{64}$'}
const ref=(key:string)=>({$ref:'#/components/schemas/'+key})
const array=(items:Schema)=>({type:'array',items})
const enumeration=(...values:string[])=>({type:'string',enum:values})
const object=(properties:Record<string,Schema>,required=Object.keys(properties))=>({type:'object',properties,required})
const strict=(properties:Record<string,Schema>,required=Object.keys(properties))=>({...object(properties,required),additionalProperties:false})
const validator=enumeration('sales','review','combined')
const runState=enumeration('QUEUED','RUNNING','VERIFYING','SUCCEEDED','FAILED','WAITING_APPROVAL','RETRY_WAIT','INTERRUPTED','NEEDS_RECONCILIATION','CANCELLED','BUDGET_EXCEEDED')
const checkpointKind=enumeration('safe','intent','repair')
const sampleState={type:'string',description:'Run state or PENDING, NOT_STARTED, SUBMISSION_FAILED'}
const media=(name:string,schema:Schema):Content=>({[name]:{schema}})
const json=(schema:Schema)=>media('application/json',schema)
const binary={type:'string',format:'binary'}
const anyObject={type:'object'}
const outputProfile=z.toJSONSchema(profile,{io:'output'})
const inputProfile=z.toJSONSchema(profile,{io:'input'})
const inputDigest=object({name:string,sha256:hash})
const artifact=object({id:string,runId:string,name:string,size:integer,sha256:hash,verifiedAt:timestamp})
const configBody=strict({id:{type:'string',pattern:'^[a-zA-Z0-9_-]{1,72}$'},name:{type:'string',minLength:1,maxLength:120},config:inputProfile},['config'])
const state=object({id:string,status:runState})
const caseSchema=object({id:string,scenario:enumeration('A','B','C'),goal:string,inputs:array(inputDigest),expectedArtifacts:array(string),validator})
const approval=object({id:string,runId:string,invocationId:string,argsHash:hash,state:enumeration('pending','approve','deny','consumed','expired','cancelled'),expiresAt:{type:'integer',description:'Unix epoch milliseconds'},decidedAt:nullableString,name:string,callId:string,action:nullableString,target:nullableString})
const skill=object({name:string,description:string,hash,enabled:bool,valid:bool})
const skillDetail={allOf:[skill,object({body:string,raw:string,resources:{type:'object',additionalProperties:string}})]}
const server=object({id:{const:'workspace'},status:enumeration('connected','error'),schemaHash:hash,checkedAt:timestamp,error:string},['id','status'])
const tool=object({name:string,description:string,inputSchema:anyObject,risk:enumeration('read','write')})
const summary=object({id:string,taskId:string,profileId:string,status:runState,createdAt:timestamp,startedAt:nullableString,endedAt:nullableString,errorCode:nullableString})
const attempt=object({caseId:string,profileId:string,repetition:integer,revision:integer,status:sampleState,runId:nullableString,reason:nullableString,passed:{type:['boolean','null']},durationMs:nullableNumber,usage:{type:['object','null']},checksTotal:nullableNumber,checksPassed:nullableNumber},['caseId','profileId','repetition','status','runId'])
const group=object({profileId:string,planned:integer,valid:integer,passed:integer,successRate:nullableNumber,cancelled:integer,notStarted:integer,checksMeasured:integer,checkRate:nullableNumber,meanMs:nullableNumber,medianMs:nullableNumber,p95Ms:nullableNumber})
const experimentState=enumeration('RUNNING','CANCELLING','CANCELLED','COMPLETED')
const experimentSummary=object({id:string,createdAt:timestamp,status:experimentState})
const cost={type:['object','null'],additionalProperties:number,description:'Estimated maximum grouped by currency, null when unavailable'}
const components={
 Error:object({code:string,message:string,requestId:string,details:{}},['code','message','requestId']),
 Profile:object({id:string,name:string,revision:integer,config:outputProfile}),
 RunState:state, RunSummary:summary,
 Validation:object({passed:bool,checks:array(object({name:string,passed:bool})),errors:array(string),artifactHashes:array(inputDigest)}),
 Run:{allOf:[summary,object({config:anyObject,configHash:hash,revision:integer,usage:anyObject,validation:{anyOf:[ref('Validation'),{type:'null'}]},estimatedCost:nullableNumber,billingSource:nullableString})]},
 Event:object({runId:string,seq:integer,timestamp,type:string,payload:{},schemaVersion:integer}),
 Case:caseSchema,Artifact:artifact,Approval:approval,Skill:skill,SkillDetail:skillDetail,McpServer:server,Tool:tool,
 Experiment:{allOf:[experimentSummary,object({config:anyObject,samples:array(attempt),groups:array(group)})]}
}
const parameter=(name:string,place:Parameter['in'],schema:Schema,description:string):Parameter=>({name,in:place,schema,description})
const page=(name:string,def:number,max:number)=>parameter(name,'query',{type:'integer',minimum:0,maximum:max,default:def},'Nonnegative pagination value.')
const after=page('afterSeq',0,100000000)
const idem=parameter('Idempotency-Key','header',{type:'string',minLength:1,maxLength:128},'Reuse on retries of the same task submission.')
const operations:Record<string,Operation>={
 'GET /openapi.json':{summary:'查看已注册 API 契约',response:anyObject},
 'GET /health':{summary:'检查本机数据库、runner、MCP 和 provider 配置',response:object({db:string,runner:enumeration('unknown','ready','unavailable'),providerConfigured:bool,model:string,mcp:enumeration('ready','unavailable'),node:string})},
 'GET /profiles':{summary:'列出运行配置',response:array(ref('Profile'))},
 'GET /profiles/{id}':{summary:'读取当前配置版本',response:ref('Profile')},
 'POST /profiles':{summary:'创建运行配置',request:configBody,response:ref('Profile'),status:201,errors:[409,422]},
 'PUT /profiles/{id}':{summary:'更新配置并递增版本',request:configBody,response:ref('Profile'),errors:[422]},
 'GET /tasks':{summary:'列出最近 200 个任务',response:array(object({id:string,goal:string,manifest:anyObject,created:timestamp}))},
 'POST /tasks':{summary:'从 case 或自定义目标创建任务',request:{...strict({caseId:{type:'string',maxLength:120},goal:{type:'string',minLength:1,maxLength:8000},validatorId:validator},[]),anyOf:[{required:['caseId']},{required:['goal','validatorId']}]},response:object({id:string,goal:string,validator,expectedArtifacts:array(string)}),status:201,errors:[404,409,422]},
 'POST /tasks/{id}/inputs':{summary:'上传一个工作区输入文件，最大 8 MiB',requestMedia:'multipart/form-data',request:strict({file:{...binary,description:'One csv, xlsx, txt, md, docx or json file. Maximum size 8 MiB.'}}),response:object({name:string,size:integer,sha256:hash}),status:201,errors:[409,413,422]},
 'POST /tasks/{id}/runs':{summary:'冻结任务配置并排队运行',request:strict({profileId:{type:'string',maxLength:128,default:'offline'},expectedRevision:{type:'integer',minimum:1}},[]),optionalBody:true,parameters:[idem],response:ref('RunState'),status:202,errors:[409,422,503]},
 'GET /runs':{summary:'按状态和页码范围列出运行',parameters:[parameter('status','query',runState,'Optional exact run state.'),page('limit',50,200),page('offset',0,100000000)],response:array(ref('RunSummary'))},
 'GET /runs/{id}':{summary:'读取运行、预算与独立验证结果',response:ref('Run')},
 'GET /runs/{id}/events':{summary:'读取 seq 之后的持久化事件',parameters:[after,page('limit',200,1000)],response:array(ref('Event'))},
 'GET /runs/{id}/stream':{summary:'订阅 SSE 并从断线序号续传',parameters:[after,parameter('Last-Event-ID','header',{type:'integer',minimum:0},'Resume after the larger of this header and afterSeq.')],response:string,content:media('text/event-stream',{...string,description:'SSE id is seq. Each data field is a JSON Event. Heartbeats are SSE comments.'})},
 'POST /runs/{id}/cancel':{summary:'请求取消运行',response:ref('RunState'),errors:[409]},
 'POST /runs/{id}/resume':{summary:'从安全检查点恢复',response:ref('RunState'),errors:[409]},
 'POST /runs/{id}/rerun':{summary:'使用任务输入创建新运行',parameters:[idem],response:ref('RunState'),status:202,errors:[409,503]},
 'GET /runs/{id}/checkpoints':{summary:'列出检查点概要',response:array(object({id:integer,seq:integer,hash,kind:checkpointKind,createdAt:timestamp}))},
 'GET /runs/{id}/approvals':{summary:'列出操作审批记录',response:array(ref('Approval'))},
 'POST /approvals/{id}/decision':{summary:'对绑定参数哈希的一次性审批作出决定',request:strict({decision:enumeration('approve','deny'),argsHash:hash}),response:object({id:string,state:enumeration('approve','deny')}),errors:[409,422]},
 'GET /runs/{id}/artifacts':{summary:'读取已注册产物清单',response:array(ref('Artifact'))},
 'GET /artifacts/{id}/download':{summary:'按 ID 下载并复核产物哈希',response:binary,content:media('application/octet-stream',binary),errors:[409]},
 'GET /runs/{id}/export':{summary:'导出脱敏 Trace 或运行摘要',parameters:[parameter('format','query',enumeration('trace','summary'),'Default is newline-delimited trace.')],response:string,content:{...media('application/x-ndjson',string),...json(ref('Run'))}},
 'GET /skills':{summary:'列出已校验的 Skill',response:array(ref('Skill'))},
 'GET /skills/{id}':{summary:'预览 Skill 与引用资源',response:ref('SkillDetail')},
 'PATCH /skills/{id}':{summary:'更改后续新运行的 Skill 启用状态',request:strict({enabled:bool}),response:ref('SkillDetail'),errors:[422]},
 'POST /skills/rescan':{summary:'重新扫描管理员登记的 Skill 目录',response:array(ref('SkillDetail'))},
 'GET /mcp/servers':{summary:'查看受信任的 stdio 服务',response:array(ref('McpServer'))},
 'POST /mcp/servers/{id}/connect':{summary:'连接并发现已登记服务的工具',response:ref('McpServer')},
 'GET /mcp/servers/{id}/tools':{summary:'获取工具 schema 与权限等级',response:array(ref('Tool'))},
 'GET /eval/cases':{summary:'列出带哈希的评测任务',response:array(ref('Case'))},
 'GET /eval/experiments':{summary:'列出最近 200 个实验',response:array(experimentSummary)},
 'POST /eval/experiments':{summary:'创建交错顺序的对照实验',request:strict({suite:{...enumeration('core','A','B','C'),default:'core'},profiles:{...array(string),minItems:1,maxItems:8,uniqueItems:true},caseIds:{...array(string),minItems:1,maxItems:48,uniqueItems:true},repeat:{type:'integer',minimum:1,maximum:20,default:1},authorizeOnline:{type:'boolean',default:false}},['profiles']),response:object({id:string,status:{const:'RUNNING'},plannedRuns:integer,plannedTokens:integer,maxEvalRuns:integer,costUpperBound:cost}),status:202,errors:[404,409,422]},
 'GET /eval/experiments/{id}':{summary:'获取实验配置、逐样本与按组统计',response:ref('Experiment')},
 'POST /eval/experiments/{id}/cancel':{summary:'停止后续样本并取消当前运行',response:object({id:string,status:{const:'CANCELLING'}}),status:202,errors:[409]},
 'GET /eval/experiments/{id}/export':{summary:'导出 JSON、CSV 或 Markdown',parameters:[parameter('format','query',{...enumeration('json','csv','md'),default:'json'},'Export format.')],response:ref('Experiment'),content:{...json(ref('Experiment')),...media('text/csv',string),...media('text/markdown',string)},errors:[422]}
}

export function openApiDocument(routes:{method:string|string[];url:string}[]){
 const paths:Record<string,Record<string,unknown>>={}
 for(const route of routes){
   const path=route.url.replace(/:(\w+)/g,'{$1}')
   for(const method of [route.method].flat()){
     if(method==='HEAD')continue
     const op=operations[method+' '+path.slice('/api/v1'.length)]
     if(!op)throw Error('Missing API contract for '+method+' '+path)
     const ids:Parameter[]=[...path.matchAll(/\{(\w+)\}/g)].map(match=>({name:match[1],in:'path',required:true,schema:string}))
     const responses:Record<string,unknown>={[op.status??200]:{description:op.summary,content:op.content??json(op.response)}}
     const errorCodes=new Set([400,403,500,...ids.length?[404]:[],...op.errors??[]])
     for(const code of errorCodes)responses[String(code)]={description:'Structured API error (HTTP '+code+').',content:json(ref('Error'))}
     ;(paths[path]??={})[method.toLowerCase()]={
       operationId:method.toLowerCase()+'_'+path.slice(8).replace(/\{(\w+)\}/g,'by_$1').replace(/\W+/g,'_'),summary:op.summary,
       parameters:[...ids,...op.parameters??[]],responses,
       ...(op.request?{requestBody:{required:!op.optionalBody,content:media(op.requestMedia??'application/json',op.request)}}:{})
     }
   }
 }
 return {openapi:'3.1.0',info:{title:'HarnessLab 本地 API',version:'1.0.0'},paths,components:{schemas:components}}
}

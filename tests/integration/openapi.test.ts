import {afterAll,beforeAll,expect,it} from 'vitest'
import {Ajv2020} from 'ajv/dist/2020.js'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createApp} from '../../apps/api/src/main.ts'

const dir=mkdtempSync(join(tmpdir(),'hl-openapi-'))
let service:Awaited<ReturnType<typeof createApp>>
let doc:any
beforeAll(async()=>{
 service=await createApp(dir)
 const result=await service.app.inject({url:'/api/v1/openapi.json',headers:{host:'localhost'}})
 expect(result.statusCode,result.body).toBe(200)
 doc=result.json()
})
afterAll(async()=>{await service?.app.close();service?.db.db.close();rmSync(dir,{recursive:true,force:true,maxRetries:5})})
const operation=(path:string,method='get')=>doc.paths['/api/v1'+path][method]
it('covers registered core and experiment routes with bound parameters and unique operation ids',()=>{
 expect(doc.openapi).toBe('3.1.0')
 const ids=new Set<string>()
 for(const [path,methods] of Object.entries(doc.paths)){
   for(const op of Object.values(methods as Record<string,any>)){
     expect(ids.has(op.operationId)).toBe(false);ids.add(op.operationId)
     expect(Object.keys(op.responses).some(code=>/^2/.test(code))).toBe(true)
     expect(op.responses[403].content['application/json'].schema.$ref).toBe('#/components/schemas/Error')
     for(const match of path.matchAll(/\{(\w+)\}/g))expect(op.parameters).toContainEqual(expect.objectContaining({name:match[1],in:'path',required:true}))
   }
 }
 expect(operation('/eval/experiments/{id}/export').responses[200].content).toHaveProperty('text/csv')
 expect(operation('/skills/{id}','patch').requestBody.required).toBe(true)
})
it('describes strict approval decisions, task uploads, SSE cursors and pagination',()=>{
 const decision=operation('/approvals/{id}/decision','post')
 const validate=new Ajv2020().compile(decision.requestBody.content['application/json'].schema)
 expect(validate({decision:'approve',argsHash:'a'.repeat(64)})).toBe(true)
 expect(validate({decision:'deny',argsHash:'changed'})).toBe(false)
 expect(validate({decision:'approve',argsHash:'a'.repeat(64),runId:'other'})).toBe(false)
 expect(decision.responses[409]).toBeDefined()
 expect(operation('/tasks/{id}/inputs','post').requestBody.content['multipart/form-data'].schema.required).toEqual(['file'])
 expect(operation('/runs/{id}/stream').parameters).toContainEqual(expect.objectContaining({in:'header',name:'Last-Event-ID'}))
 expect(operation('/runs/{id}/events').parameters.find((p:any)=>p.name==='limit').schema.maximum).toBe(1000)
})
it('publishes the actual profile constraints and matches a real response to its schema',async()=>{
 const schema=operation('/profiles','post').requestBody.content['application/json'].schema
 const ajv=new Ajv2020({strict:false,validateFormats:false})
 const valid=ajv.compile(schema);expect(valid({config:{}})).toBe(true)
 expect(valid({config:{maxRepairs:9}})).toBe(false)
 expect(valid({config:{limits:{maxTurns:-1}}})).toBe(false)
 const response=await service.app.inject({url:'/api/v1/profiles/offline',headers:{host:'localhost'}})
 expect(response.statusCode).toBe(200)
 const verify=ajv.compile(doc.components.schemas.Profile);expect(verify(response.json()),JSON.stringify(verify.errors)).toBe(true)
})

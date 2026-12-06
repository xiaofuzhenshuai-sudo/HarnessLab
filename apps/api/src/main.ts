import Fastify from 'fastify';
import multipart from '@fastify/multipart';
import staticFiles from '@fastify/static';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ZodError} from 'zod';
import {Store} from './db.ts';
import {Scheduler} from './worker.ts';
import {Catalog} from './catalog.ts';
import {routes} from './routes.ts';
import {registerEval} from '../../../packages/eval/src/index.ts';
import {Fault,localOrigin} from '../../../packages/security/index.ts';
if(existsSync('.env'))process.loadEnvFile('.env');
export async function createApp(data=resolve(process.env.DATA_DIR??'data')){
 const app=Fastify({logger:false,bodyLimit:128*1024}),db=new Store(data),catalog=new Catalog(db),worker=new Scheduler(db);
 await catalog.discover().catch(()=>{});
 app.addHook('onRequest',async r=>{localOrigin(r.headers.host,r.headers.origin);if(!['GET','HEAD','OPTIONS'].includes(r.method)&&r.headers['sec-fetch-site']==='cross-site')throw new Fault('CROSS_SITE',403)});
 app.addHook('onSend',async(_r,reply,payload)=>{reply.header('X-Content-Type-Options','nosniff').header('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");return payload});
 app.setErrorHandler((err,r,reply)=>{const e=err as Error&{statusCode?:number,code?:string};const s=e instanceof ZodError?422:e.statusCode??500;
   const code=e instanceof Fault?e.code:e instanceof ZodError?'INVALID_REQUEST':s===413?'PAYLOAD_TOO_LARGE':s>=500?'INTERNAL_ERROR':'BAD_REQUEST';
   reply.code(s).send({code,message:e instanceof Fault?e.message:code,requestId:r.id})});
 app.setNotFoundHandler((r,reply)=>reply.code(404).send({code:'NOT_FOUND',message:'NOT_FOUND',requestId:r.id}));
 await app.register(multipart,{limits:{fileSize:8*1024*1024,files:1,fields:0,parts:2}});
 routes(app,catalog,worker);registerEval(app,db.db);
 if(existsSync('apps/web/dist/index.html'))await app.register(staticFiles,{root:resolve('apps/web/dist')});
 worker.begin();
 app.addHook('onClose',async()=>{await worker.close()});
 return {app,db,catalog,worker};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const {app,db}=await createApp();
 const url=await app.listen({host:'127.0.0.1',port:Number(process.env.PORT??4317)});
 console.log('HarnessLab '+url);
 const stop=async()=>{await app.close();db.db.close();process.exit(0)};
 process.once('SIGINT',stop);process.once('SIGTERM',stop);
}

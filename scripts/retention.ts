import {DatabaseSync} from 'node:sqlite'
import {randomUUID} from 'node:crypto'
import {closeSync,existsSync,fsyncSync,lstatSync,mkdirSync,openSync,readdirSync,realpathSync,renameSync,rmdirSync,unlinkSync,writeSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {parseArgs} from 'node:util'
import {scrub} from '../packages/security/index.ts'

type Mode='list'|'export'|'purge'
type Report={eligible:string[];exported:string[];purged:string[]}
const children=['approvals','tool_invocations','artifacts','validations','usage_records','tool_snapshots','checkpoints','events']
const uuid=/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i

function exactPath(path:string,kind:'directory'|'file'){
  const stat=lstatSync(path,{bigint:true})
  if(stat.isSymbolicLink() || realpathSync.native(path)!==path ||
      (kind==='directory'?!stat.isDirectory():!stat.isFile()||stat.nlink!==1n))throw Error('UNSAFE_RETENTION_PATH')
  return stat
}
function transaction<T>(db:DatabaseSync,fn:()=>T){
  db.exec('BEGIN IMMEDIATE')
  try{const value=fn();db.exec('COMMIT');return value}
  catch(error){db.exec('ROLLBACK');throw error}
}
function hasTable(db:DatabaseSync,name:string){
  return !!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name)
}
function workspace(root:string,id:string){
  if(!uuid.test(id))throw Error('INVALID_RETENTION_RUN_ID')
  const runs=join(root,'runs')
  exactPath(runs,'directory')
  return join(runs,id)
}
/** Build a finite, postorder deletion plan without following links or crossing devices. */
function inspectWorkspace(path:string){
  const stat=exactPath(path,'directory')
  const plan:{path:string,dir:boolean}[]=[]
  function visit(dir:string,depth:number){
    if(depth>16)throw Error('RETENTION_DEPTH_LIMIT')
    for(const entry of readdirSync(dir,{withFileTypes:true})){
      if(!depth&&!['inputs','work','artifacts'].includes(entry.name))throw Error('UNEXPECTED_RUN_LAYOUT')
      if(plan.length>=20000||entry.isSymbolicLink())throw Error('UNSAFE_RETENTION_ENTRY')
      const child=join(dir,entry.name),sub=exactPath(child,entry.isDirectory()?'directory':'file')
      if(stat.dev!==sub.dev)throw Error('RETENTION_VOLUME_CHANGED')
      if(entry.isDirectory())visit(child,depth+1)
      else plan.push({path:child,dir:false})
    }
    plan.push({path:dir,dir:true})
  }
  visit(path,0)
  return {identity:stat.dev+':'+stat.ino,plan}
}
function exportTrace(root:string,db:DatabaseSync,id:string){
  const archives=join(root,'retention-exports')
  if(!existsSync(archives))mkdirSync(archives,{mode:0o700})
  exactPath(archives,'directory')
  const final=join(archives,id+'-'+randomUUID()+'.jsonl'),temp=final+'.part'
  const fd=openSync(temp,'wx',0o600)
  try{
    const summary=db.prepare('SELECT id,profileId,status,createdAt,endedAt,configHash,errorCode,usage FROM runs WHERE id=?').get(id)!
    writeSync(fd,JSON.stringify(scrub({kind:'summary',...summary,usage:JSON.parse(String(summary.usage))}))+'\n')
    for(const event of db.prepare('SELECT seq,type,timestamp,payload FROM events WHERE runId=? ORDER BY seq').iterate(id)){
      writeSync(fd,JSON.stringify(scrub({kind:'event',...event,payload:JSON.parse(String(event.payload))}))+'\n')
    }
    fsyncSync(fd)
  }catch(error){closeSync(fd);unlinkSync(temp);throw error}
  closeSync(fd);renameSync(temp,final)
  return final
}

export function maintain(dataDir:string,days:number,mode:Mode='list',options:{afterJournalCommit?:()=>void}={}):Report{
  if(!['list','export','purge'].includes(mode)||!Number.isSafeInteger(days)||days<1||days>36500)throw Error('INVALID_RETENTION_OPTIONS')
  const root=resolve(dataDir)
  exactPath(root,'directory')
  const dbFile=join(root,'harness.sqlite')
  exactPath(dbFile,'file')
  for(const suffix of ['-wal','-shm','-journal'])if(lstatSync(dbFile+suffix,{throwIfNoEntry:false}))exactPath(dbFile+suffix,'file')
  const db=new DatabaseSync(dbFile,{readOnly:mode!=='purge'})
  const report:Report={eligible:[],exported:[],purged:[]}
  try{
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000')
    if(db.prepare('PRAGMA user_version').get()?.user_version!==1||!hasTable(db,'runs'))throw Error('UNSUPPORTED_RETENTION_DATABASE')
    const experimentCheck=hasTable(db,'experiment_runs')?'AND NOT EXISTS(SELECT 1 FROM experiment_runs e WHERE e.runId=r.id)':''
    const eligible=`SELECT r.id FROM runs r WHERE r.status IN ('SUCCEEDED','FAILED','CANCELLED','BUDGET_EXCEEDED')
      AND r.owner IS NULL AND r.lease IS NULL AND julianday(r.endedAt)<julianday(?)
      AND NOT EXISTS (SELECT 1 FROM runs child WHERE child.parentRunId=r.id) ${experimentCheck}`
    const cutoff=new Date(Date.now()-days*86400000).toISOString()
    const rows=db.prepare(eligible+' ORDER BY r.endedAt LIMIT 100').all(cutoff)
    report.eligible=rows.map(r=>String(r.id))
    for(const id of report.eligible)if(!uuid.test(id))throw Error('INVALID_RETENTION_RUN_ID')
    if(mode==='list')return report
    if(mode==='export'){
      for(const id of report.eligible){
        db.exec('BEGIN')
        try{if(db.prepare(eligible+' AND r.id=?').get(cutoff,id))report.exported.push(exportTrace(root,db,id));db.exec('COMMIT')}
        catch(error){db.exec('ROLLBACK');throw error}
      }
      return report
    }
    // The outbox is committed atomically with deletion of run metadata. A later explicit
    // purge drains interrupted work even when that run is no longer an eligible DB row.
    db.exec('CREATE TABLE IF NOT EXISTS retention_pending(runId TEXT PRIMARY KEY,identity TEXT NOT NULL)')
    function finish(id:string){
      transaction(db,()=>{
        const intent=db.prepare('SELECT identity FROM retention_pending WHERE runId=?').get(id)
        if(!intent)return
        if(db.prepare('SELECT 1 FROM runs WHERE id=?').get(id))throw Error('RETENTION_ID_REUSED')
        const path=workspace(root,id)
        if(lstatSync(path,{throwIfNoEntry:false})){
          const {plan,identity}=inspectWorkspace(path)
          if(identity!==intent.identity)throw Error('RETENTION_DIRECTORY_REPLACED')
          for(const file of plan){
            exactPath(file.path,file.dir?'directory':'file')
            if(file.dir)rmdirSync(file.path);else unlinkSync(file.path)
          }
        }
        db.prepare('DELETE FROM retention_pending WHERE runId=?').run(id)
        report.purged.push(id)
      })
    }
    for(const pending of db.prepare('SELECT runId FROM retention_pending LIMIT 100').all())finish(String(pending.runId))
    for(const id of report.eligible){
      const started=transaction(db,()=>{
        if(!db.prepare(eligible+' AND r.id=?').get(cutoff,id))return false
        const {identity}=inspectWorkspace(workspace(root,id))
        db.prepare('INSERT INTO retention_pending VALUES(?,?)').run(id,identity)
        for(const table of children)db.prepare('DELETE FROM '+table+' WHERE runId=?').run(id)
        db.prepare('DELETE FROM runs WHERE id=?').run(id)
        return true
      })
      if(started){options.afterJournalCommit?.();finish(id)}
    }
    return report
  }finally{db.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const {values}=parseArgs({options:{data:{type:'string'},days:{type:'string'},mode:{type:'string'}}})
  if(existsSync('.env'))process.loadEnvFile('.env')
  const mode=values.mode??'list'
  console.log(JSON.stringify(maintain(values.data??process.env.DATA_DIR??'data',Number(values.days??process.env.RETENTION_DAYS??30),mode as Mode),null,2))
}

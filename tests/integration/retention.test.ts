import {mkdtempSync,mkdirSync,rmSync,writeFileSync,readFileSync,existsSync,symlinkSync,renameSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {expect,it,afterEach} from 'vitest'
import {Store} from '../../apps/api/src/db.ts'
import {maintain} from '../../scripts/retention.ts'
const roots:string[]=[]
function setup(){
  const dir=mkdtempSync(join(tmpdir(),'hl-retention-'));roots.push(dir)
  const store=new Store(dir)
  mkdirSync(join(dir,'runs'))
  store.db.exec('CREATE TABLE experiment_runs(runId TEXT)')
  const add=(status='SUCCEEDED',age=90,parent:string|null=null)=>{
    const id=randomUUID(),endedAt=new Date(Date.now()-age*86400000).toISOString()
    store.set('INSERT INTO runs(id,status,endedAt,parentRunId) VALUES(?,?,?,?)',id,status,endedAt,parent)
    const path=join(dir,'runs',id)
    mkdirSync(join(path,'work'),{recursive:true});writeFileSync(join(path,'work','sentinel'),'payload')
    store.event(id,'probe',{text:'Bearer synthetic-token'})
    return id
  }
  return {dir,store,add}
}
afterEach(()=>{for(const root of roots.splice(0))rmSync(root,{recursive:true,force:true,maxRetries:3})})
it('previews only eligible old unreferenced terminal runs without writes',()=>{
  const {dir,store,add}=setup()
  const old=add();add('SUCCEEDED',1);add('RUNNING');add('NEEDS_RECONCILIATION');add('INTERRUPTED')
  const parent=add();add('RUNNING',3,parent)
  const sample=add();store.set('INSERT INTO experiment_runs VALUES(?)',sample)
  const leased=add();store.set('UPDATE runs SET owner=?,lease=? WHERE id=?','worker',0,leased)
  try{
    expect(maintain(dir,30).eligible).toEqual([old])
    expect(store.run(old).status).toBe('SUCCEEDED')
    expect(store.one("SELECT 1 FROM sqlite_schema WHERE name='retention_pending'")).toBeUndefined()
  }finally{store.db.close()}
})
it('writes redacted events and summary to an isolated export and preserves the original',()=>{
  const {dir,store,add}=setup();const id=add()
  try{
    // Seed an old, unsanitized event from a prior version to exercise export redaction again.
    store.set('UPDATE events SET payload=? WHERE runId=?',JSON.stringify({Authorization:'raw-secret',text:'Bearer fixture-token'}),id)
    const paths=maintain(dir,30,'export').exported
    const body=readFileSync(paths[0],'utf8')
    expect(body).toContain(id);expect(body).toContain('[redacted]');expect(body).not.toMatch(/raw-secret|fixture-token/)
    expect(body.trim().split('\n')).toHaveLength(2)
    expect(store.run(id).status).toBe('SUCCEEDED')
  }finally{store.db.close()}
})
it('purges only the run filesystem and dependent rows',()=>{
  const {dir,store,add}=setup();const id=add(),keep=add('INTERRUPTED')
  try{
    store.set('INSERT INTO usage_records(runId,payload) VALUES(?,?)',id,'{}')
    store.set('INSERT INTO checkpoints(runId,seq,state,hash) VALUES(?,?,?,?)',id,1,'{}','fake')
    expect(maintain(dir,30,'purge').purged).toEqual([id])
    for(const t of ['runs','usage_records','events','checkpoints'])
      expect(store.one('SELECT 1 FROM '+t+' WHERE '+(t==='runs'?'id':'runId')+'=?',id)).toBeUndefined()
    expect(existsSync(join(dir,'runs',id))).toBe(false)
    expect(readFileSync(join(dir,'runs',keep,'work','sentinel'),'utf8')).toBe('payload')
    expect(maintain(dir,30,'purge').purged).toEqual([])
  }finally{store.db.close()}
})
it('recovers a committed DB purge after the process loses the workspace cleanup phase',()=>{
  const {dir,store,add}=setup();const id=add()
  try{
    expect(()=>maintain(dir,30,'purge',{afterJournalCommit(){throw Error('simulated process loss')}})).toThrow('simulated')
    expect(store.one('SELECT 1 FROM runs WHERE id=?',id)).toBeUndefined()
    expect(store.one('SELECT identity FROM retention_pending WHERE runId=?',id)?.identity).toBeTruthy()
    expect(existsSync(join(dir,'runs',id))).toBe(true)
    expect(maintain(dir,30,'purge').purged).toEqual([id])
    expect(existsSync(join(dir,'runs',id))).toBe(false)
  }finally{store.db.close()}
})
it('stops on changed workspace identity after interruption',()=>{
  const {dir,store,add}=setup();const id=add(),path=join(dir,'runs',id)
  try{
    expect(()=>maintain(dir,30,'purge',{afterJournalCommit(){throw Error('stop')}})).toThrow('stop')
    renameSync(path,join(dir,'original'));mkdirSync(path)
    expect(()=>maintain(dir,30,'purge')).toThrow('RETENTION_DIRECTORY_REPLACED')
    expect(existsSync(path)).toBe(true)
  }finally{store.db.close()}
})
it('rejects an escaping junction before any metadata deletion',()=>{
  const {dir,store,add}=setup();const id=add(),external=mkdtempSync(join(tmpdir(),'hl-canary-'));roots.push(external)
  try{
    const canary=join(external,'canary');writeFileSync(canary,'outside')
    symlinkSync(external,join(dir,'runs',id,'work','escape'),process.platform==='win32'?'junction':'dir')
    expect(()=>maintain(dir,30,'purge')).toThrow('UNSAFE')
    expect(store.run(id).status).toBe('SUCCEEDED');expect(readFileSync(canary,'utf8')).toBe('outside')
  }finally{store.db.close()}
})
it('rejects malformed ids and uninitialized data roots without creating a database',()=>{
  const {dir,store,add}=setup();const id=add()
  try{
    store.set('DELETE FROM events WHERE runId=?',id)
    store.set('UPDATE runs SET id=? WHERE id=?','../other',id)
    expect(()=>maintain(dir,30,'purge')).toThrow('INVALID_RETENTION_RUN_ID')
    expect(()=>maintain(join(dir,'runs'),30,'purge')).toThrow();expect(existsSync(join(dir,'runs','harness.sqlite'))).toBe(false)
    expect(()=>maintain(dir,0,'purge')).toThrow('INVALID_RETENTION_OPTIONS')
  }finally{store.db.close()}
})

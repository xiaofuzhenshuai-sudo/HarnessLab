import {DatabaseSync,type SQLInputValue} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {scrub,Fault} from '../../../packages/security/index.ts';

export const id=randomUUID,now=()=>new Date().toISOString();
export const json=JSON.stringify,parse=JSON.parse;
export class Store{
  db:DatabaseSync;
  constructor(public dir:string){
    mkdirSync(dir,{recursive:true});this.db=new DatabaseSync(join(dir,'harness.sqlite'));
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY,goal TEXT NOT NULL,manifest TEXT NOT NULL,created TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY,name TEXT,revision INTEGER,config TEXT);
      CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,taskId TEXT REFERENCES tasks(id),profileId TEXT REFERENCES profiles(id),parentRunId TEXT REFERENCES runs(id),config TEXT,configHash TEXT,status TEXT,revision INTEGER DEFAULT 0,owner TEXT,lease INTEGER,createdAt TEXT,startedAt TEXT,endedAt TEXT,errorCode TEXT,usage TEXT DEFAULT '{}',idem TEXT,UNIQUE(taskId,idem));
      CREATE TABLE IF NOT EXISTS events(runId TEXT REFERENCES runs(id),seq INTEGER,type TEXT,timestamp TEXT,payload TEXT,PRIMARY KEY(runId,seq));
      CREATE TABLE IF NOT EXISTS checkpoints(id INTEGER PRIMARY KEY,runId TEXT REFERENCES runs(id),seq INTEGER,state TEXT,hash TEXT,kind TEXT,createdAt TEXT);
      CREATE TABLE IF NOT EXISTS tool_invocations(id TEXT PRIMARY KEY,runId TEXT REFERENCES runs(id),callId TEXT,name TEXT,argsHash TEXT,effect TEXT,status TEXT,result TEXT,createdAt TEXT,UNIQUE(runId,callId));
      CREATE TABLE IF NOT EXISTS approvals(id TEXT PRIMARY KEY,runId TEXT REFERENCES runs(id),invocationId TEXT REFERENCES tool_invocations(id),argsHash TEXT,state TEXT,expiresAt INTEGER,decidedAt TEXT);
      CREATE TABLE IF NOT EXISTS artifacts(id TEXT PRIMARY KEY,runId TEXT REFERENCES runs(id),name TEXT,size INTEGER,sha256 TEXT,verifiedAt TEXT,UNIQUE(runId,name));
      CREATE TABLE IF NOT EXISTS validations(id INTEGER PRIMARY KEY,runId TEXT REFERENCES runs(id),result TEXT,createdAt TEXT);
      CREATE TABLE IF NOT EXISTS usage_records(id INTEGER PRIMARY KEY,runId TEXT REFERENCES runs(id),payload TEXT);
      CREATE TABLE IF NOT EXISTS skill_versions(name TEXT PRIMARY KEY,enabled INTEGER,hash TEXT);
      CREATE TABLE IF NOT EXISTS tool_snapshots(runId TEXT PRIMARY KEY REFERENCES runs(id),hash TEXT,tools TEXT);
      CREATE TABLE IF NOT EXISTS mcp_servers(id TEXT PRIMARY KEY,meta TEXT);
      CREATE INDEX IF NOT EXISTS ix_run_queue ON runs(status,createdAt);
      CREATE INDEX IF NOT EXISTS ix_checkpoint_run ON checkpoints(runId,id);
      PRAGMA user_version=1; COMMIT;`);
  }
  one(sql:string,...args:SQLInputValue[]):any{return this.db.prepare(sql).get(...args)}
  all(sql:string,...args:SQLInputValue[]):any[]{return this.db.prepare(sql).all(...args)}
  set(sql:string,...args:SQLInputValue[]){return this.db.prepare(sql).run(...args)}
  tx<T>(fn:()=>T):T{this.db.exec('BEGIN IMMEDIATE');try{const val=fn();this.db.exec('COMMIT');return val}catch(e){this.db.exec('ROLLBACK');throw e}}
  run(key:string){const r=this.one('SELECT * FROM runs WHERE id=?',key);if(!r)throw new Fault('RUN_NOT_FOUND',404);return r}
  event(run:string,type:string,payload:unknown={}){
    const body=json(scrub(payload));
    this.set('INSERT INTO events SELECT ?,coalesce(max(seq),0)+1,?,?,? FROM events WHERE runId=?',run,type,now(),body.length>24000?json({preview:body.slice(0,22000),truncated:true}):body,run);
    if(type==='model.response')this.set('INSERT INTO usage_records(runId,payload) VALUES(?,?)',run,body);
  }
  events(run:string,after=0,limit=200){return this.all('SELECT * FROM events WHERE runId=? AND seq>? ORDER BY seq LIMIT ?',run,after,limit).map(r=>({...r,schemaVersion:1,payload:parse(r.payload)}))}
}


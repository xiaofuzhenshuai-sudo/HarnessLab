import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
const dir=mkdtempSync(join(tmpdir(),'harnesslab-sqlite-'));
const file=join(dir,'probe.sqlite');
try {
  const a=new DatabaseSync(file), b=new DatabaseSync(file);
  try {
    a.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE run(id TEXT PRIMARY KEY); CREATE TABLE event(run TEXT REFERENCES run(id), seq INTEGER, PRIMARY KEY(run,seq))');
    a.exec("BEGIN IMMEDIATE; INSERT INTO run VALUES('one'); INSERT INTO event VALUES('one',1)");
    assert.equal(b.prepare('SELECT count(*) AS n FROM event').get().n,0);
    a.exec('COMMIT');
    assert.equal(b.prepare('SELECT count(*) AS n FROM event').get().n,1);
    assert.throws(()=>a.exec("INSERT INTO event VALUES('missing',2)"));
    assert.equal(a.prepare('PRAGMA journal_mode').get().journal_mode,'wal');
    console.log(JSON.stringify({sqlite:a.prepare('select sqlite_version() AS v').get().v,wal:true,foreignKeys:true,commitVisibility:true}));
  } finally {b.close();a.close();}
} finally {rmSync(dir,{recursive:true,force:true});}

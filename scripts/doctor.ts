import {execFileSync} from 'node:child_process';
import {existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../apps/api/src/db.ts';
import {workspace} from '../apps/api/src/catalog.ts';
import {connectWorkspace} from '../packages/mcp-gateway/index.ts';
if(existsSync('.env'))process.loadEnvFile('.env');
const dir=mkdtempSync(join(tmpdir(),'harnesslab-doctor-'));
try {
 const s=new Store(dir);console.log('Node',process.version,'SQLite',s.one('SELECT sqlite_version() AS v').v,s.one('PRAGMA journal_mode').journal_mode);s.db.close();
 const c=await connectWorkspace(workspace(join(dir,'probe')));console.log('MCP',c.tools.length,'tools',c.schemaHash);await c.close();
 try{console.log('Runner',execFileSync('docker',['image','inspect',process.env.RUNNER_IMAGE??'harnesslab-runner:local','--format','{{.Id}}'],{encoding:'utf8',timeout:5000}).trim())}catch{console.error('Runner image unavailable');process.exitCode=1}
 console.log('DeepSeek',process.env.DEEPSEEK_API_KEY?'configured':'BLOCKED (key missing)');
} finally {rmSync(dir,{recursive:true,force:true})}


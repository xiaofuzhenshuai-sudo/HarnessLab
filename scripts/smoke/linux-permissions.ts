/** Verify native Linux ownership and rename semantics on a Docker-managed filesystem. */
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";
const run=promisify(execFile);
const volume="hl-posix-"+randomUUID();
const image="harnesslab-runner:local";
const rootMount="type=volume,src="+volume+",dst=/run-data";
const common=["run","--rm","--network","none","--read-only","--security-opt","no-new-privileges","--tmpfs","/tmp:rw,nosuid,noexec,size=8m"];
await run("docker",["volume","create","--label","harnesslab.test=permissions",volume]);
try{
  const setup=[
    "from pathlib import Path","import os",
    "p=Path('/run-data')","p.chmod(0o700)","os.chown(p,1000,1000)",
    "for d in ('inputs','artifacts','work','work/stage'):",
    " q=p/d; q.mkdir(); os.chown(q,1000,1000); q.chmod(0o777 if d=='work/stage' else 0o700 if d=='work' else 0o755)",
    "(p/'inputs/orders.csv').write_text('order_id,date,region,amount,status\\nA,2025-02-05,North,10.01,paid\\n')"
  ].join("\n");
  await run("docker",[...common,"--user","0:0","--mount",rootMount,"--entrypoint","python",image,"-c",setup]);
  const mount=(sub:string,dst:string,readonly=false)=>"type=volume,src="+volume+",volume-subpath="+sub+",dst=/"+dst+(readonly?",readonly":"");
  await run("docker",[...common,"--user","65534:65534","--cap-drop","ALL","--mount",mount("inputs","inputs",true),
    "--mount",mount("artifacts","artifacts",true),"--mount",mount("work/stage","output"),image,"clean_sales"]);
  const publish=[
    "import os","from pathlib import Path","p=Path('/run-data')","stage=p/'work/stage/cleaned.csv'",
    "assert stage.stat().st_uid==65534","os.rename(stage,p/'artifacts/cleaned.csv')",
    "assert '1001' in (p/'artifacts/cleaned.csv').read_text()","print('uid 65534 staged and uid 1000 atomically published cleaned.csv on Linux')"
  ].join("\n");
  const res=await run("docker",[...common,"--user","1000:1000","--cap-drop","ALL","--mount",rootMount,"--entrypoint","python",image,"-c",publish]);
  assert.match(res.stdout,/atomically published/);console.log(res.stdout.trim());
}finally{await run("docker",["volume","rm",volume]);}


import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, readFile, writeFile, realpath, chmod } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { inspect } from "../../packages/runner/index.ts";
import { hash } from "../../packages/runner/files.ts";

const run=promisify(execFile);
const dir=await realpath(await mkdtemp(path.join(tmpdir(),"hl-container-")));
for(const name of ["inputs","artifacts","work"])await mkdir(path.join(dir,name));
await chmod(path.join(dir,"artifacts"),0o777);
await writeFile(path.join(dir,"inputs","sample"),"sample");
await writeFile(path.join(dir,"outside-canary"),"synthetic");
const probe="hl-probe-"+randomUUID();
const data=(await run("docker",["run","--rm","--pull","never","--name",probe,"--user","65534:65534","--read-only",
  "--network","none","--security-opt","no-new-privileges","--cap-drop","ALL","--pids-limit","32","--memory","128m","--cpus","0.5",
  "--tmpfs","/tmp:rw,nosuid,noexec,size=8m",
  "--mount","type=bind,src="+path.resolve("scripts/smoke/docker-boundary.py")+",dst=/probe.py,readonly",
  "--mount","type=bind,src="+path.join(dir,"inputs")+",dst=/in,readonly",
  "--mount","type=bind,src="+path.join(dir,"artifacts")+",dst=/out","--entrypoint","python","harnesslab-runner:local","/probe.py"],
  {timeout:15000,env:{...process.env,HARNESSLAB_CANARY:"synthetic"}})).stdout;
console.log(data.trim());
assert.equal(await readFile(path.join(dir,"artifacts","result"),"utf8"),"checked");
assert.equal((await run("docker",["ps","-aq","--filter","name="+probe])).stdout.trim(),"");

await run("docker",["build","-t","harnesslab-timeout-probe:local","-f","scripts/smoke/Dockerfile.timeout","scripts/smoke"],{timeout:120000});
process.env.RUNNER_IMAGE="harnesslab-timeout-probe:local";
const label="label=harnesslab.run="+hash(dir).slice(0,24);
const listing=async()=>(await run("docker",["ps","-aq","--filter",label])).stdout.trim();
const controller=new AbortController();
const pending=inspect(dir,"inspect_table","sample",controller.signal);
for(let i=0;i<50 && !(await listing());i++)await sleep(100);
assert(await listing(),"container actually running before cancellation");
controller.abort();
await assert.rejects(pending,/RUNNER_CANCELLED/);
assert.equal(await listing(),"");
console.log("cancel propagates through runner and removes live container");
await assert.rejects(inspect(dir,"inspect_table","sample"),/RUNNER_TIMEOUT/);
assert.equal(await listing(),"");
console.log("32s timeout removes live container");



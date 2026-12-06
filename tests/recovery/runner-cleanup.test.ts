import { expect, it } from "vitest";
import { mkdtemp, mkdir, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { cleanupRunContainers } from "../../packages/runner/index.ts";
import { hash } from "../../packages/runner/files.ts";

const docker=promisify(execFile);
let available=true;
try{execFileSync("docker",["image","inspect","harnesslab-runner:local"],{stdio:"ignore",timeout:5000});}catch{available=false;}
it.skipIf(!available)("kills the MCP process during a write, reaps its orphan, preserves a sibling run",async()=>{
  await docker("docker",["build","-t","harnesslab-timeout-probe:local","-f","scripts/smoke/Dockerfile.timeout","scripts/smoke"]);
  async function start(){
    const dir=await realpath(await mkdtemp(path.join(tmpdir(),"hl-orphan-")));
    for(const dest of ["inputs","artifacts","work"])await mkdir(path.join(dir,dest));
    await writeFile(path.join(dir,"inputs","sample.txt"),"test");
    const client=new Client({name:"test",version:"1"});
    const transport=new StdioClientTransport({command:process.execPath,args:["--import","tsx","services/mcp-workspace/server.ts",dir],
      env:{RUNNER_IMAGE:"harnesslab-timeout-probe:local",HARNESSLAB_MCP_SESSION:randomUUID()},stderr:"ignore"});
    await client.connect(transport);
    const pending=client.callTool({name:"run_report_action",arguments:{action:"clean_sales"},_meta:{effectId:"test-write"}}).catch(e=>e);
    const live=async()=>(await docker("docker",["ps","-q","--filter","label=harnesslab.run="+hash(dir).slice(0,24)])).stdout.trim();
    await expect.poll(live,{timeout:8000}).not.toBe("");
    return {dir,client,transport,pending,live};
  }
  const first=await start(),other=await start();
  try{
    process.kill(first.transport.pid!,"SIGKILL");
    expect(await first.pending).toBeInstanceOf(Error);
    expect(await cleanupRunContainers(first.dir)).toBe(1);
    expect(await first.live()).toBe("");
    expect(await other.live()).not.toBe("");
    expect(await cleanupRunContainers(first.dir)).toBe(0);
  }finally{
    await Promise.all([first.client.close(),other.client.close()]);
    await Promise.all([cleanupRunContainers(first.dir),cleanupRunContainers(other.dir)]);
    await Promise.all([first.pending,other.pending]);
  }
},60000);

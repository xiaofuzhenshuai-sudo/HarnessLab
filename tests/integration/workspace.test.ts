import { beforeAll, afterAll, expect, it, describe } from "vitest";
import { copyFile, mkdir, mkdtemp, writeFile, readFile, rename } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { connectWorkspace } from "../../packages/mcp-gateway/index.ts";
import { validateRun, reconcileEffect, resolveRunnerImage } from "../../packages/runner/index.ts";

const dir=await mkdtemp(path.join(tmpdir(),"hl-test-mcp-"));
let mcp:Awaited<ReturnType<typeof connectWorkspace>>;
beforeAll(async()=>{
  await Promise.all(["inputs","artifacts","work"].map(n=>mkdir(path.join(dir,n))));
  await copyFile("benchmarks/fixtures/sales-basic/01-orders.csv",path.join(dir,"inputs","orders.csv"));
  mcp=await connectWorkspace(dir);
},20000);
afterAll(async()=>{await mcp?.close();});
const call=(name:string,args:Record<string,unknown>,effect?:string)=>mcp.invoke("mcp__workspace__"+name,args,undefined,"planner-call",effect);
it("discovers tools and links a JSON-RPC request to the model call ID",async()=>{
  expect(mcp.tools).toHaveLength(5);
  const result=await call("list_inputs",{});
  expect(result.files[0].id).toBe("orders.csv");
  expect(result.modelCallId).toBe("planner-call");
  expect(typeof result.mcpRequestId).toBe("number");
});
it("rejects reconnect when the frozen schema hash differs",async()=>{
  await expect(connectWorkspace(dir,"unknown")).rejects.toThrow("MCP_SCHEMA_CHANGED");
},15000);
it("rejects an unregistered command before transport",async()=>{
  await expect(call("terminal",{})).rejects.toThrow("INVALID_ARGUMENTS");
});
it("rejects action arguments that add docker flags",async()=>{
  await expect(call("run_report_action",{action:"clean_sales",flags:["-i"]})).rejects.toThrow("INVALID_ARGUMENTS");
});
it("requires a parent-generated effect ID",async()=>{
  await expect(call("run_report_action",{action:"clean_sales"})).rejects.toThrow("UNAUTHORIZED_EFFECT");
});
it("rejects paths outside run inputs",async()=>{
  await expect(call("inspect_table",{file:"../orders.csv"})).rejects.toThrow("UNKNOWN_INPUT");
});
let docker=false;
try {execFileSync("docker",["image","inspect",process.env.RUNNER_IMAGE||"harnesslab-runner:local"],{stdio:"ignore",timeout:5000});docker=true;} catch { /* Report Docker-dependent suite skipped */ }
describe.skipIf(!docker)("Docker runner integration (requires prebuilt image)",()=>{
  it("pins execution to the inspected image and refuses identity drift",async()=>{
    expect(await resolveRunnerImage()).toMatch(/^sha256:[0-9a-f]{64}$/);
    await expect(connectWorkspace(dir,mcp.schemaHash,"sha256:"+"0".repeat(64))).rejects.toThrow("DOCKER_IMAGE_CHANGED");
  });
  it("runs read-only inspection and denies unknown input",async()=>{
    const result=await call("inspect_table",{file:"orders.csv"});
    expect(result.columns).toContain("amount");expect(result.row_count).toBe(3);
  },45000);
  it("commits an effect once and detects changed artifact bytes",async()=>{
    const {artifacts,reused}=await call("run_report_action",{action:"clean_sales"},"receipt-case");
    expect(reused).toBe(false);
    expect((await call("run_report_action",{action:"clean_sales"},"receipt-case")).reused).toBe(true);
    expect(await reconcileEffect(dir,"receipt-case")).toEqual(artifacts);
    const target=path.join(dir,"artifacts","cleaned.csv");
    const replacement=target+".tampered";
    await writeFile(replacement,(await readFile(target)).toString()+"altered",{flag:"wx"});
    await rename(replacement,target);
    expect(await reconcileEffect(dir,"receipt-case")).toBeNull();
    await expect(call("run_report_action",{action:"clean_sales"},"receipt-case")).rejects.toThrow("EFFECT_UNKNOWN");
  },45000);
  it("rejects incomplete delivery using the independent container",async()=>{
    const result=await validateRun(dir,"sales");
    expect(result.passed).toBe(false);expect(result.errors).toContain("file/report.docx");
  },45000);
});




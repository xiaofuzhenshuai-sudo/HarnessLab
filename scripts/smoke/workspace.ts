import { mkdtemp, mkdir, cp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { connectWorkspace } from "../../packages/mcp-gateway/index.ts";
import { validateRun, reconcileEffect } from "../../packages/runner/index.ts";

const manifests = JSON.parse(await readFile("benchmarks/cases/index.json","utf8"));
const id = process.argv[2] || "combined-basic";
const entry = manifests.find((c:{id:string})=>c.id===id);
assert(entry);
const dir = await mkdtemp(path.join(tmpdir(),"hl-workspace-"));
await Promise.all(["work","artifacts"].map(n=>mkdir(path.join(dir,n))));
await cp(path.join("benchmarks/fixtures",id),path.join(dir,"inputs"),{recursive:true});
const mcp=await connectWorkspace(dir);
let call=0;
try {
  const invoke=(name:string,args:Record<string,unknown>,effectId?:string)=>
    mcp.invoke("mcp__workspace__"+name,args,undefined,"offline-probe-"+(++call),effectId);
  const inputs=await invoke("list_inputs",{});
  assert.equal(inputs.files.length,entry.inputs.length);
  const table=inputs.files.find((f:{type:string})=>f.type==="xlsx");
  const doc=inputs.files.find((f:{type:string})=>f.type==="docx");
  if(table)assert((await invoke("inspect_table",{file:table.id})).row_count>0);
  if(doc)assert((await invoke("inspect_document",{file:doc.id})).count>0);
  const actions = [
    ...(entry.scenario!=="B"?["clean_sales","summarize_sales","write_sales_report"]:[]),
    ...(entry.scenario!=="A"?["merge_items","write_review"]:[]),
    ...(entry.scenario==="C"?["assemble_manifest","write_overview"]:[])
  ];
  for(const action of actions){
    const effect=randomUUID();
    const response=await invoke("run_report_action",{action},effect);
    assert.equal(response.artifacts.length,1);
    assert.deepEqual(await reconcileEffect(dir,effect),response.artifacts);
    console.log(action,response.artifacts);
  }
  const verified=await validateRun(dir,entry.validator);
  console.log(JSON.stringify({id,workspace:path.basename(dir),checks:verified.checks.length,passed:verified.passed,errors:verified.errors}));
  assert(verified.passed);
}finally{await mcp.close();}



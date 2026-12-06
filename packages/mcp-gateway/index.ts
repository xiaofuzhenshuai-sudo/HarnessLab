import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { Ajv } from "ajv";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { hash, directory } from "../runner/files.ts";

import { resolveRunnerImage, cleanupRunContainers } from "../runner/index.ts";

const prefix = "mcp__workspace__";
const registry = new Set(["list_inputs","inspect_table","inspect_document","run_report_action","list_artifacts"]);
export async function connectWorkspace(runDir: string, expectedHash?: string, runnerImageId?:string) {
  if(runnerImageId) await resolveRunnerImage(runnerImageId);
  const dir = await directory(runDir);
  const base = path.dirname(fileURLToPath(new URL("../../package.json",import.meta.url)));
  const sessionId=randomUUID();
  let usedDocker=false;
  let cleanup:Promise<void>=Promise.resolve();
  const transport = new StdioClientTransport({command:process.execPath,
    args:["--import","tsx",path.join(base,"services/mcp-workspace/server.ts"),dir],
    cwd:base, env:{HARNESSLAB_MCP_SESSION:sessionId,...(process.env.RUNNER_IMAGE ? {RUNNER_IMAGE:process.env.RUNNER_IMAGE}:{}),
      ...(runnerImageId ? {HARNESSLAB_RUNNER_ID:runnerImageId}: {})}, stderr:"ignore",maxBufferSize:256*1024});
  const client = new Client({name:"harnesslab",version:"1.0.0"});
  client.onclose=()=>{
    if(usedDocker){
      cleanup=cleanupRunContainers(dir,sessionId).then(()=>{});
      void cleanup.catch(()=>{}); // close() surfaces cleanup failures to the owner.
    }
  };
  try {
    await client.connect(transport,{timeout:12000});
    const tools = [];
    const validators = new Map();
    const ajv = new Ajv({strict:false});
    let cursor: string | undefined;
    const cursors = new Set<string>();
    do {
      const page = await client.listTools({cursor}, {timeout:5000});
      for (const tool of page.tools) {
        const name = prefix + tool.name;
        if (!registry.has(tool.name) || validators.has(name)) throw Error("UNTRUSTED_TOOL_REGISTRY");
        validators.set(name, ajv.compile(tool.inputSchema));
        tools.push({name,description:tool.description ?? "",inputSchema:tool.inputSchema,
                    risk:tool.name==="run_report_action" ? "write" as const : "read" as const});
      }
      cursor = page.nextCursor;
      if (cursor && cursors.has(cursor)) throw Error("MCP_PAGINATION_CYCLE");
      if (cursor) cursors.add(cursor);
    } while(cursor);
    const schemaHash = hash(JSON.stringify(tools.sort((a,b)=>a.name.localeCompare(b.name))));
    if(expectedHash && schemaHash!==expectedHash) throw Error("MCP_SCHEMA_CHANGED");
    return {tools,schemaHash, close:async()=>{await client.close();await cleanup;}, async invoke(name:string,args:Record<string, unknown>,
      signal?:AbortSignal,modelCallId?:string,effectId?:string) {
      if (!validators.get(name)?.(args)) throw Error("MCP_INVALID_ARGUMENTS");
      signal?.throwIfAborted();
      const writing=name===prefix+"run_report_action";
      if(writing || name===prefix+"inspect_table" || name===prefix+"inspect_document")usedDocker=true;
      let acknowledged=false;
      try{
      const reply = await client.callTool({name:name.slice(prefix.length),arguments:args,
        _meta:{modelCallId,effectId}},undefined,{timeout:45000,signal});
      const block=Array.isArray(reply.content) && reply.content[0];
      if (!block || block.type!=="text" || typeof block.text!=="string" || block.text.length>65536) throw Error("MCP_RESULT_INVALID");
      if(reply.isError) {
        acknowledged=true;
        throw Error(block.text.slice(0,256));
      }
      return JSON.parse(block.text);
      }catch(error){
        if(writing && !acknowledged)throw Error("EFFECT_UNKNOWN");
        throw error;
      }
    }};
  } catch(err) { await client.close().catch(()=>{}); throw err; }
}





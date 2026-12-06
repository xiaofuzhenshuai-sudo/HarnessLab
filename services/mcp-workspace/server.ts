import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema, type Tool } from "@modelcontextprotocol/sdk/types.js";
import { Ajv } from "ajv";
import path from "node:path";
import { files, directory } from "../../packages/runner/files.ts";
import { actions, inspect, performAction } from "../../packages/runner/index.ts";

const dir = await directory(process.argv[2]);
const lifetime = new AbortController();
process.stdin.once("end",()=>lifetime.abort());
process.once("SIGTERM",()=>{lifetime.abort();void server.close();});
const server = new Server({name:"harnesslab-workspace", version:"1.0.0"}, {capabilities:{tools:{}}});
const empty = {type:"object",properties:{},additionalProperties:false} as const;
const fileSchema: Tool["inputSchema"] = {type:"object",required:["file"],properties:{file:{type:"string",minLength:1,maxLength:120}},additionalProperties:false};
const tools:Tool[] = [
  {name:"list_inputs",description:"List accessible input IDs, types and sizes.",inputSchema:empty},
  {name:"inspect_table",description:"Read CSV/XLSX columns, row count, incomplete rows and up to three sample rows.",inputSchema:fileSchema},
  {name:"inspect_document",description:"Read an input TXT/MD/DOCX with paragraph numbers for source citations.",inputSchema:fileSchema},
  {name:"run_report_action",description:"Run ONE business transformation. clean_sales reads inputs. summarize_sales needs cleaned.csv. write_sales_report needs summary.json. merge_items reads minutes. write_review needs action_items.json. assemble_manifest needs all sales and review artifacts. write_overview needs manifest.json.",
   inputSchema:{type:"object",properties:{action:{type:"string",enum:actions}},required:["action"],additionalProperties:false}},
  {name:"list_artifacts",description:"List current outputs, sizes and SHA-256 values.",inputSchema:empty}
];
const ajv=new Ajv();
const validate = new Map(tools.map(tool=>[tool.name,ajv.compile(tool.inputSchema)]));
server.setRequestHandler(ListToolsRequestSchema, async()=>({tools}));
server.setRequestHandler(CallToolRequestSchema, async(req,ctx)=>{
  const {name,arguments:args={},_meta} = req.params;
  const signal=AbortSignal.any([ctx.signal,lifetime.signal]);
  try {
    if(!validate.get(name)?.(args))throw Error("INVALID_CALL");
    let result;
    if(name==="list_inputs")result={files:await files(path.join(dir,"inputs"))};
    else if(name==="list_artifacts")result={artifacts:await files(path.join(dir,"artifacts"),true)};
    else if(name==="inspect_document" || name==="inspect_table")result=await inspect(dir,name,String(args.file),signal);
    else if(name==="run_report_action" && typeof _meta?.effectId==="string")
      result=await performAction(dir,String(args.action),_meta.effectId,signal);
    else throw Error("UNAUTHORIZED_EFFECT");
    return {content:[{type:"text",text:JSON.stringify({...result,mcpRequestId:ctx.requestId,modelCallId:_meta?.modelCallId})}]};
  }catch(err){
    const message=err instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(err.message) ? err.message : "MCP_TOOL_FAILED";
    return {isError:true, content:[{type:"text",text:message}]};
  }
});
await server.connect(new StdioServerTransport());



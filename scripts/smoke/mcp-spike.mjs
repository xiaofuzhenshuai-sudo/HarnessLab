import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
if (process.argv[2] === 'server') {
 const server = new McpServer({name:'harnesslab-spike',version:'0.1'});
 server.registerTool('length', {inputSchema:{text:z.string().max(64)}}, async ({text})=>({content:[{type:'text',text:String(text.length)}]}));
 await server.connect(new StdioServerTransport());
} else {
 const client=new Client({name:'harnesslab-spike-client', version:'0.1'});
 const transport =new StdioClientTransport({command:process.execPath,args:[process.argv[1],'server'],env:{}});
 await client.connect(transport);
 assert.equal((await client.listTools()).tools[0].name,'length');
 assert.equal((await client.callTool({name:'length',arguments:{text:'Hello'}})).content[0].text,'5');
 let invalid=false;
 try { invalid=(await client.callTool({name:'length',arguments:{text:42}})).isError; } catch { invalid=true; }
 assert.ok(invalid);
 const disconnected=new Promise(resolve=>client.onclose=resolve);
 process.kill(transport.pid); await disconnected;
 await assert.rejects(()=>client.listTools());
 await client.close();
 console.log('initialize / list / call / invalid schema / disconnect: PASS');
}

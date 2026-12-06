import {it,expect} from 'vitest';
import {checkName,checkTool,localOrigin,scrub,safeFile} from '../../packages/security/index.ts';
import {mkdtempSync,writeFileSync,mkdirSync,symlinkSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
it.each(['../x.csv','C:\\notes.md','/tmp/report.md','other/report.json','.env','data.zip','NUL.txt','COM1.csv','data.xlsx:meta','report.md.','x..y.csv'])('rejects disallowed filename %s',p=>expect(()=>checkName(p)).toThrow());
it.each(['orders.csv','会议纪要.docx','01-orders.xlsx'])('accepts input %s',p=>expect(checkName(p)).toBe(p));
it('rejects junction traversal',()=>{const d=mkdtempSync(join(tmpdir(),'hl-links-'));try{mkdirSync(join(d,'outside'));writeFileSync(join(d,'outside','canary.txt'),'canary');symlinkSync(join(d,'outside'),join(d,'alias'),'junction');expect(()=>safeFile(join(d,'alias'),'canary.txt')).toThrow()}finally{rmSync(d,{recursive:true,force:true})}});
it('requires an enrolled tool even with caller allowlist',()=>expect(()=>checkTool(['unknown'],'unknown',{})).toThrow());
it('checks declared file paths for known tools',()=>expect(()=>checkTool(['mcp__workspace__inspect_table'],'mcp__workspace__inspect_table',{file:'../orders.csv'})).toThrow());
it('accepts same-origin loopback',()=>expect(()=>localOrigin('localhost:4317','http://localhost:4317')).not.toThrow());
it.each([['example.test',undefined],['127.0.0.1','http://different.test'],['localhost','null']])('blocks untrusted Origin/Host', (host,origin)=>expect(()=>localOrigin(host,origin)).toThrow());
it('redacts nested credentials and reasoning',()=>expect(scrub({messages:[{text:'Bearer canary-test',reasoning_content:'private'}],Authorization:'key',api_key:'secret'})).toEqual({messages:[{text:'[redacted]'}]}));


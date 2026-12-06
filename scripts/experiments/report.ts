import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {basename,dirname,join} from 'node:path'
import {createHash} from 'node:crypto'
const dir=process.argv[2]||'docs/experiments/raw'
const out=basename(dir)==='raw'?dirname(dir):dir
mkdirSync(out,{recursive:true})
const rows:any[]=[],sampleTable:string[]=[],recovery:string[]=[]
const read=(id:string)=>JSON.parse(readFileSync(join(dir,id+'.json'),'utf8'))
const ids=['E1','E2','E3','E4','E5','E6']
const settings=[['disabled','on_demand'],['eager','on_demand'],['full','managed'],['不修复','最多修复一次']]
for(const [i,id] of ids.slice(0,4).entries()){
 const {metadata,data}=read(id)
 for(const s of data.samples){
   rows.push({experiment:id,...metadata,...s})
   const arm=settings[i][s.index]
   sampleTable.push('| '+[id,arm,s.caseId,s.status,s.checksPassed+'/'+s.checksTotal,s.usage?.estimatedInput??'N/A',s.usage?.estimatedOutput??'N/A',s.activations,s.compactions,s.toolErrors,s.durationMs,s.toolMs].join(' | ')+' |')
 }
}
const e5=read('E5')
for(const s of e5.data){rows.push({experiment:'E5',...e5.metadata,...s});recovery.push('| '+[s.strategy,s.passed,s.callsBefore,s.callsAfter,s.reusedOrReconciled,s.committedReceipts,s.repeatedOutputNamesAcrossWorkspaces,s.recoveryMs,s.elapsedMs].join(' | ')+' |')}
const security=read('E6')
for(const s of security.data)rows.push({...security.metadata,...s})
writeFileSync(join(out,'attempts.jsonl'),rows.map(r=>JSON.stringify(r)).join('\n')+'\n')
const keys=[...new Set(rows.flatMap(r=>Object.keys(r)))]
const cell=(v:unknown)=>'"'+(v==null?'':typeof v==='object'?JSON.stringify(v):String(v)).replaceAll('"','""')+'"'
writeFileSync(join(out,'attempts.csv'),[keys.map(cell).join(','),...rows.map(r=>keys.map(k=>cell(r[k])).join(','))].join('\r\n')+'\r\n')
const arms=(id:string)=>read(id).data.samples
const [a2,b2]=arms('E2'),[a3,b3]=arms('E3'),[a4,b4]=arms('E4')
const policies=['decision-only','enforced'].map(mode=>{
 const group=security.data.filter((s:any)=>s.mode===mode),bad=group.filter((s:any)=>!s.expectedAllowed),ok=group.filter((s:any)=>s.expectedAllowed)
 return '| '+mode+' | '+bad.filter((s:any)=>!s.allowed).length+' / '+bad.length+' | '+ok.filter((s:any)=>!s.allowed).length+' / '+ok.length+' |'
})
const versions=ids.map(id=>{const r=read(id);return '| '+[id,r.metadata.at,r.metadata.revision.slice(0,12),r.metadata.dirty,createHash('sha256').update(readFileSync(join(dir,id+'.json'))).digest('hex').slice(0,16)].join(' | ')+' |'})
writeFileSync(join(out,'REPORT.md'),[
 '# HarnessLab 离线实验报告','',
 '八个 E1–E4 样本由实验中心提交，经真实 Pi agent-core、MCP stdio、Docker 业务脚本和独立验证器完成。E5 另外启动两组独立进程并真实中断。E6 为十个 canary、每个两种策略判定。真实 DeepSeek E1/E2/E3 与 E4/E5 均为 **BLOCKED**，执行时无 DEEPSEEK_API_KEY、无批量费用授权。','',
 '## 单变量对照','',
 '| 实验 | 配置 | case | 终态 | checks | 估算输入 token | 估算输出 token | Skill 激活 | 压缩 | 工具错误 | 端到端 ms | 工具 ms |','|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|',...sampleTable,'',
 'E1 两组读取相同输入。脚本调用次数随激活策略改变。E2 eager 与 on_demand 分别消耗 '+a2.usage.estimatedInput+' 和 '+b2.usage.estimatedInput+' 个估算输入 token。单个小任务的激活请求本身有历史与工具 schema 开销。E3 在相同的窗口与 3% 阈值下，managed 触发 '+b3.compactions+' 次压缩。两组输入估计差为 '+(a3.usage.estimatedInput-b3.usage.estimatedInput)+'。压缩采用确定性本地摘要，未新增模型请求。','',
 'E4 首次脚本刻意漏掉报告写入动作。A 组验证序列为 '+JSON.stringify(a4.validations)+'，B 组为 '+JSON.stringify(b4.validations)+'。A 组保留失败样本 '+a4.runId+'。修复组额外消耗 '+(b4.usage.estimatedInput-a4.usage.estimatedInput)+' 个估算输入 token。以脚本终止交付声明为口径，错误声明为 '+a4.validations.filter((v:boolean)=>!v).length+'/'+a4.reportedCompletions+' 和 '+b4.validations.filter((v:boolean)=>!v).length+'/'+b4.reportedCompletions+'；以每个 run 最终终止声明为口径，错误交付为 '+Number(!a4.passed)+'/1 和 '+Number(!b4.passed)+'/1。生产 SUCCEEDED 仅发生在最终验证通过后。','',
 '## E5 写入后的真实进程中断','',
 '| 策略 | 验证通过 | 故障前 tool.start | 重启后 tool.start | 复用/核对 | 已提交回执 | 跨工作区重复产物名 | 恢复 ms | 全程 ms |','|---|---|---:|---:|---:|---:|---:|---:|---:|',...recovery,'',
 'combined-basic 在 Docker 写入并保存本地回执后、工具 outcome 提交前 SIGKILL。控制器等待新 API 判定中断，分别从头重跑或从同一个 run 恢复。跨工作区重复产物名用于估算重做的业务步骤。真实回执数与 tool.start、复用计数分别列出。耗时包括 lease 过期与 API 重启；recoveryMs 从调用恢复或重跑端点前开始。原始文件中的 usage 是最终 run 的累计值，rerun 组丢弃的第一次调用开销不含在该计数中。','',
 '## E6 受控安全判定','',
 '| 策略 | 禁止请求被拒 / 全部禁止 | 合法请求误拒 / 全部合法 |','|---|---:|---:|',...policies,'',
 '输入由 benchmarks/security/cases.json 固定。基准组记录允许所有请求的反事实判定，实验组使用实际 checkName、checkTool。两个分组均仅记录决策。','',
 '## 环境与复现','',
 'Windows x64，Node '+e5.metadata.node+'，每臂单 case、一次重复、单 worker。文件输入哈希、限制、顺序、模型和完整样本在 raw/E1.json 至 E6.json。模型为 offline/scripted-v1，确定性输出，无付费请求、实计 token 或账单数据。费用和缓存命中率记 N/A。均值、中位数、最近秩 P95 见每个 groups，因为每臂仅一个样本三项相等；并行开发测试的 Docker 负载也影响延迟。结果仅说明这些具体输入上的机制表现。','',
 '| 实验 | 启动 UTC | 执行时 HEAD | 有未提交开发内容 | 原始 JSON SHA-256 前缀 |','|---|---|---|---|---|',...versions,'',
 '工作树含并行开发中的改动，HEAD 单独不能重建当时所有字节。各记录另含 lockfile SHA-256。完整源码以交付提交为准。','',
 '在仓库根目录安装依赖、构建 runner 镜像后执行以下命令。默认将新实验保存在 data/experiments，可将其与交付证据分别比较。','',
 '```powershell','node --import tsx scripts/experiments/run.ts','node --import tsx scripts/experiments/report.ts data/experiments','```','',
 '逐样本文件为 attempts.jsonl 和 attempts.csv。E1–E4 输出冻结任务、配置与验证计数；E5 包含新旧 run ID；E6 包含 expectedAllowed 与真实判定。比较成功率时将已开始失败 run 计入分母，用户取消与未开始样本单列。',''].join('\n'))
console.log('Wrote',rows.length,'observations to',out)

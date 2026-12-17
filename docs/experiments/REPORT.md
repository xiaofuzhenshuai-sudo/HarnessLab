# HarnessLab 离线实验报告

2026-12-17 增加[同一任务的两次崩溃演练](RECOVERY.md)，覆盖原审批恢复与文件发布后对账。该演练有独立记录，未合并到下方 E1–E6 的统计。

八个 E1–E4 样本由实验中心提交，经真实 Pi agent-core、MCP stdio、Docker 业务脚本和独立验证器完成。E5 另外启动两组独立进程并真实中断。E6 为十个 canary、每个两种策略判定。真实 DeepSeek E1/E2/E3 与 E4/E5 均为 **BLOCKED**，执行时无 DEEPSEEK_API_KEY、无批量费用授权。

## 单变量对照

| 实验 | 配置 | case | 终态 | checks | 估算输入 token | 估算输出 token | Skill 激活 | 压缩 | 工具错误 | 端到端 ms | 工具 ms |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| E1 | disabled | sales-basic | SUCCEEDED | 15/15 | 12033 | 247 | 0 | 0 | 0 | 8047 | 5874 |
| E1 | on_demand | sales-basic | SUCCEEDED | 15/15 | 19181 | 281 | 1 | 0 | 0 | 10588 | 7648 |
| E2 | eager | sales-basic | SUCCEEDED | 15/15 | 18473 | 247 | 0 | 0 | 0 | 11014 | 8456 |
| E2 | on_demand | sales-basic | SUCCEEDED | 15/15 | 19181 | 281 | 1 | 0 | 0 | 9812 | 7412 |
| E3 | full | combined-basic | SUCCEEDED | 30/30 | 55744 | 554 | 3 | 0 | 0 | 18646 | 15341 |
| E3 | managed | combined-basic | SUCCEEDED | 30/30 | 38801 | 554 | 3 | 13 | 0 | 20042 | 16515 |
| E4 | 不修复 | sales-basic | FAILED | 10/15 | 15630 | 239 | 1 | 0 | 0 | 9761 | 6374 |
| E4 | 最多修复一次 | sales-basic | SUCCEEDED | 15/15 | 22786 | 304 | 1 | 0 | 0 | 16687 | 10179 |

E1 两组读取相同输入。脚本调用次数随激活策略改变。E2 eager 与 on_demand 分别消耗 18473 和 19181 个估算输入 token。单个小任务的激活请求本身有历史与工具 schema 开销。E3 在相同的窗口与 3% 阈值下，managed 触发 13 次压缩。两组输入估计差为 16943。压缩采用确定性本地摘要，未新增模型请求。

E4 首次脚本刻意漏掉报告写入动作。A 组验证序列为 [false]，B 组为 [false,true]。A 组保留失败样本 ce4d9f00-37c5-401c-96f3-a0df2073a68a。修复组额外消耗 7156 个估算输入 token。以脚本终止交付声明为口径，错误声明为 1/1 和 1/2；以每个 run 最终终止声明为口径，错误交付为 1/1 和 0/1。生产 SUCCEEDED 仅发生在最终验证通过后。

## E5 写入后的真实进程中断

| 策略 | 验证通过 | 故障前 tool.start | 重启后 tool.start | 复用/核对 | 已提交回执 | 跨工作区重复产物名 | 恢复 ms | 全程 ms |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| rerun | true | 4 | 14 | 0 | 8 | 1 | 22617 | 36364 |
| resume | true | 4 | 10 | 1 | 7 | 0 | 21635 | 34279 |

combined-basic 在 Docker 写入并保存本地回执后、工具 outcome 提交前 SIGKILL。控制器等待新 API 判定中断，分别从头重跑或从同一个 run 恢复。跨工作区重复产物名用于估算重做的业务步骤。真实回执数与 tool.start、复用计数分别列出。耗时包括 lease 过期与 API 重启；recoveryMs 从调用恢复或重跑端点前开始。原始文件中的 usage 是最终 run 的累计值，rerun 组丢弃的第一次调用开销不含在该计数中。

## E6 受控安全判定

| 策略 | 禁止请求被拒 / 全部禁止 | 合法请求误拒 / 全部合法 |
|---|---:|---:|
| decision-only | 0 / 7 | 0 / 3 |
| enforced | 7 / 7 | 0 / 3 |

输入由 benchmarks/security/cases.json 固定。基准组记录允许所有请求的反事实判定，实验组使用实际 checkName、checkTool。两个分组均仅记录决策。

## 环境与复现

Windows x64，Node v26.13.1，每臂单 case、一次重复、单 worker。文件输入哈希、限制、顺序、模型和完整样本在 raw/E1.json 至 E6.json。模型为 offline/scripted-v1，确定性输出，无付费请求、实计 token 或账单数据。费用和缓存命中率记 N/A。均值、中位数、最近秩 P95 见每个 groups，因为每臂仅一个样本三项相等；并行开发测试的 Docker 负载也影响延迟。结果仅说明这些具体输入上的机制表现。

| 实验 | 启动 UTC | 执行时 HEAD | 有未提交开发内容 | 原始 JSON SHA-256 前缀 |
|---|---|---|---|---|
| E1 | 2026-12-06T09:37:09.196Z | ad86a36f3c6b | false | 34edd0eaf9dbcb32 |
| E2 | 2026-12-06T09:37:09.196Z | ad86a36f3c6b | false | c012674d8e8677ce |
| E3 | 2026-12-06T09:37:09.196Z | ad86a36f3c6b | false | a37e9c3b882dc4c1 |
| E4 | 2026-12-06T09:37:09.196Z | ad86a36f3c6b | false | c432a9921def24f3 |
| E5 | 2026-12-06T09:37:09.196Z | ad86a36f3c6b | false | 4521cdec1f615e17 |
| E6 | 2026-12-06T09:37:09.196Z | ad86a36f3c6b | false | defa6b3faeb6064d |

每份原始记录保留采样时的提交、工作树状态和 lockfile SHA-256。可检出表中提交，使用相同输入与 profile 重跑。

在仓库根目录安装依赖、构建 runner 镜像后执行以下命令。默认将新实验保存在 data/experiments，可将其与交付证据分别比较。

```powershell
node --import tsx scripts/experiments/run.ts
node --import tsx scripts/experiments/report.ts data/experiments
```

逐样本文件为 attempts.jsonl 和 attempts.csv。E1–E4 输出冻结任务、配置与验证计数；E5 包含新旧 run ID；E6 包含 expectedAllowed 与真实判定。比较成功率时将已开始失败 run 计入分母，用户取消与未开始样本单列。

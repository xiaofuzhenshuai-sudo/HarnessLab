# 可以复核的工程证据

此页记录项目实现与观察值。个人掌握程度可通过独立复现、解释故障窗口和修改对应测试来检验。

## 投 Agent 运行时或工具平台岗位

简历可选用下面这条表述。请按自己的实际贡献调整动词，保留实验环境和范围。

> 基于 TypeScript、Pi、MCP 与 SQLite 实现本地 Agent 的写入审批和故障恢复。用进程强制终止测试审批中断、事务回滚和写入结果丢失，在同一任务两次中断后恢复原审批并核对文件哈希，两个写操作各派发一次。缺少有效回执时暂停自动重放。

### 面试时用三步讲清

1. 先解释旧故障。原审批仍是 pending，恢复后的运行却是 RUNNING。决定接口只接受 WAITING_APPROVAL，因此即使参数完全匹配也返回 409。修复必须同时保证原授权不会因重启而续期。
2. 打开[演示记录](../experiments/RECOVERY.md)。从事件 54 找到写入开始，再从 61 找到同一个 callId 的核对结果。说明为什么只看两个文件的哈希无法排除重复写入。
3. 说明保守策略的代价。缺失回执可能意味着工具还没执行，也可能已经执行但证据丢失。系统选择暂停，牺牲部分自动恢复率，避免盲目重放。若换成外部付款接口，应由对方支持幂等键和结果查询。

练习时运行 `npm run demo:recovery -- --inspect`，再执行 `npx vitest run tests/recovery/crash.test.ts -t corrupt-receipt`。能预测这两个实验为何得到不同终态，再把原理写进自己的简历。离线确定性样本不能推导线上模型效果、生产流量或分布式可靠性。

## 其他可复核的证据

| 范围 | 本次观察 | 复现入口 |
|---|---|---|
| 上游运行链 | Windows、Node v26.13.1，官方 Pi 1.8.0 实际执行两次工具调用，返回 UTF-8 长度 6 和 3，恢复与取消均有断言 | `git show 47acbe3:scripts/smoke/pi.mjs`，再执行 `node scripts/smoke/pi.mjs` |
| 新增模块 | 提交 977d2c57acebcec23e4efc9f5309d436e1d004a1 含 Pi/reference 两个适配分支、三种 Skill 加载策略、按完整事务压缩和测试 | `git show --stat 977d2c5` |
| 专项测试 | 2026-12-06 复测 5 个专项文件，共 35 项通过。包含 Pi 工具事务恢复、参数预算、故障注入与失败计量持久化、Skill 快照、真实回环 HTTP/SSE 的限流/认证/超时和 thinking 字段续传 | `npx vitest run tests/unit/skills.test.ts tests/unit/context.test.ts tests/integration/runtime.test.ts tests/integration/provider.test.ts tests/integration/runtime-fault.test.ts` |
| 离线 E3 | 在交付的 combined-basic 配对运行，full 和 managed 均通过独立验证。managed 触发了压缩，两个样本的用量字段是输入估算。读取 samples[].usage.estimatedInput 与 compactions 可重算差异 | [原始 E3](../experiments/raw/E3.json) |
| 离线 E5 | 同次故障注入比较，重跑与恢复都最终通过验证。用 committedReceipts 与 reusedOrReconciled 核对额外写入和复用；输出文件数量与模型调用次数是不同指标 | [原始 E5](../experiments/raw/E5.json) |

完整测试数量和限制以 [最终验收](../ACCEPTANCE_REPORT.md) 为准。回环协议测试使用本地合成响应，当前环境缺少真实 DeepSeek key，不能据此报告线上模型成功率、实际费用、上下文优化收益或收费实验结果。原始实验的 revision/dirty/lockSha256 描述采样时的工作树，演示时应保留这些字段。

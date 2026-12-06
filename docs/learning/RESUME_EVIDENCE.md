# 可以复核的工程证据

此页记录项目实现与观察值。个人掌握程度可通过独立复现、解释故障窗口和修改对应测试来检验。

| 范围 | 本次观察 | 复现入口 |
|---|---|---|
| 上游运行链 | Windows、Node v26.13.1，官方 Pi 1.8.0 实际执行两次工具调用，返回 UTF-8 长度 6 和 3，恢复与取消均有断言 | `git show 47acbe3:scripts/smoke/pi.mjs`，再执行 `node scripts/smoke/pi.mjs` |
| 新增模块 | 提交 977d2c57acebcec23e4efc9f5309d436e1d004a1 含 Pi/reference 两个适配分支、三种 Skill 加载策略、按完整事务压缩和测试 | `git show --stat 977d2c5` |
| 专项测试 | 2026-12-06 复测 5 个专项文件，共 35 项通过。包含 Pi 工具事务恢复、参数预算、故障注入与失败计量持久化、Skill 快照、真实回环 HTTP/SSE 的限流/认证/超时和 thinking 字段续传 | `npx vitest run tests/unit/skills.test.ts tests/unit/context.test.ts tests/integration/runtime.test.ts tests/integration/provider.test.ts tests/integration/runtime-fault.test.ts` |
| 离线 E3 | 在 2026-12-05 的 combined-basic 配对运行，full 和 managed 均通过独立验证。managed 触发了压缩，两个样本的用量字段是输入估算。读取 samples[].usage.estimatedInput 与 compactions 可重算差异 | [原始 E3](../experiments/raw/E3.json) |
| 离线 E5 | 同次故障注入比较，重跑与恢复都最终通过验证。用 committedReceipts 与 reusedOrReconciled 核对额外写入和复用；输出文件数量与模型调用次数是不同指标 | [原始 E5](../experiments/raw/E5.json) |

完整测试数量和限制以 [最终验收](../ACCEPTANCE_REPORT.md) 为准。回环协议测试使用本地合成响应，当前环境缺少真实 DeepSeek key，不能据此报告线上模型成功率、实际费用、上下文优化收益或收费实验结果。原始实验的 revision/dirty/lockSha256 描述采样时的工作树，演示时应保留这些字段。
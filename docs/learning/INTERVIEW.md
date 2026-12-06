# 从代码回答的 28 个追问

| 问题 | 回答与源码定位 |
|---|---|
| 1. 为什么选择 Pi 而非 LangGraph？ | 项目研究运行时如何管理可选工具、权限和恢复。模型根据工具结果决定下一步。流程固定时图编排很清楚，但对这里的开放任务需要额外管理动态工具循环。看 packages/runtime/index.ts 的 runRuntime。 |
| 2. 什么能力来自 Pi？ | 官方 runAgentLoopContinue 控制当前轮与下一轮，runToolCall 执行 schema 校验和工具生命周期。src 之外的上游实现可在 node_modules/@earendil-works/pi-agent-core/dist/agent-loop.js 定位。 |
| 3. 自研了哪些边界？ | apps/api/src/worker.ts 负责租约/状态和验证修复，gateway.ts 持久化审批与副作用，packages/context 管理发送视图，packages/eval 管理实验。 |
| 4. 怎样证明模型读取了工具结果？ | scripts/smoke/pi.mjs 的第二、三次构造响应时断言上一条 toolResult 的内容和 call ID。integration/provider.test.ts 另检查第二次 HTTP 请求实际带回工具结果。 |
| 5. 多个调用如何区分？ | packages/runtime/index.ts 的 validateCalls 校验 ID。模型给出的每个 call ID 在同一 run 内唯一；SDK 顺序执行并产生各自的 toolResult。 |
| 6. 为什么需要 reference loop？ | runRuntime 中的 reference 分支显式展示请求、执行、追加结果、停止，只作教学和对照；两个适配器共用 requestModel 与网关，减少比较中的实现差异。 |
| 7. Skill 是否就是一个 prompt？ | packages/skills/index.ts 同时处理元数据、正文、版本与引用资源，按需发现和激活。prompt 仅为其在特定轮次的一个投影。 |
| 8. 更新 Skill 后旧任务如何继续？ | apps/api/src/catalog.ts 的 Catalog.start 保存当时启用的快照。资源读取走 SkillSession 中的冻结内容，不会重新通过用户路径读宿主文件。 |
| 9. eager 与 on_demand 的代价？ | 前者首轮加入所有正文，后者可能需要额外模型回合激活。packages/skills/index.ts 的构造器和 invoke 展现两种成本来源。 |
| 10. MCP 和 function calling 有什么区别？ | function calling 是模型消息的工具声明和调用表示，MCP 是客户端/服务器发现和调用能力的协议。packages/mcp-gateway/index.ts 负责名称与 schema 映射。 |
| 11. 工具描述说“只读”可信么？ | connectWorkspace 依据项目自己的注册表标记风险；真正的准入在 Gateway.invoke。描述只进入模型上下文。 |
| 12. MCP 断线能否立即重发写操作？ | 已派发的写入可能成功。apps/api/src/gateway.ts 和 packages/runner/index.ts 的 reconcileEffect 核对 effect 与文件，证据不足时停止。 |
| 13. 怎样验证 Agent 已完成？ | apps/api/src/worker.ts 收到终止消息后调用 validateRun。runner-python/validators/oracle.py 从原输入重新核验清洗、统计、文档引用和输出文件。 |
| 14. 为何需要独立 oracle？ | 若验证器使用同一业务摘要判断对错，计算错误可能同时通过两端。oracle.py 用原始输入与实际产物验证，另考察损坏文件和缺字段。 |
| 15. 修复如何避免无限循环？ | Scheduler.execute 维护 attempt，与 maxRepairs 比较，把有限诊断追加为用户消息并沿用同一 usage。轮次和时间仍限制后续修复。 |
| 16. 如何避免悬空的 toolResult？ | packages/context/index.ts 的 manageContext 逐组识别 assistant 与后续全部结果，完整且非近期的事务才可成为摘要，原历史仍保留。 |
| 17. 怎么证明压缩有益？ | 按 packages/eval/src/metrics.ts 比较相同配置/任务的 full 与 managed 组，逐 run 对照实际输入和验证成功。离线估算只能描述机制变化。 |
| 18. 计量为空为何不能填 0 元？ | packages/runtime/provider.ts 对缺失 usage 使用 estimated 计数，routes.ts 的 estimateCost 在缺价格或无真实计量时返回 null。0 元会把未知误写成免费。 |
| 19. 如何对待限流和无效密钥？ | requestModel 的 classify 把 401/403 判为认证错误并立即退出，429/临时异常可以按 Retry-After 在预算内重试。tests/integration/provider.test.ts 记录实际请求次数。 |
| 20. checkpoint 与消息历史的区别？ | Scheduler.execute 的 save 除 messages 外还保留预算、已激活 Skill、修复轮次、产物哈希和 configHash。工具账本关联同一 run 供恢复。 |
| 21. 租约到期后旧 worker 怎么处理？ | Scheduler.tick 扫描过期租约，heartbeat 与 Gateway.fence 验证 owner；lifecycle.ts 的 transition 用 revision 做条件更新。 |
| 22. 工具成功、DB 尚未写 outcome 怎么办？ | packages/runner/index.ts 的 performAction 写 staged/committed receipt。下次通过 reconcileEffect 验证目标或暂存件，复用已核验结果。 |
| 23. 为什么不能承诺 exactly-once？ | 任意远端副作用无法与本地 SQLite 做统一事务。没有 receipt 或可靠外部幂等凭据时 Gateway 进入 NEEDS_RECONCILIATION，避免盲重放。 |
| 24. 模型越权如何处理？ | packages/security/index.ts 的 checkTool 与 Gateway.approval 限制工具、参数与执行条件。容器入口只能接收登记 action；模型无法把参数改成可执行命令。 |
| 25. 审批记录怎样避免偷换参数？ | 服务端对规范化参数计算 hash。审批绑定具体 invocation、校验时效、单次消费。查看 gateway.ts 的 approval 及 routes.ts 的 decision 处理。 |
| 26. 提示注入为何不能直接带出环境密钥？ | 只注册显式业务/Skill 工具，stdio 进程使用最小环境，容器不注入模型 key。packages/security/index.ts 的 scrub 用于日志防御；可信宿主自己仍需受保护。 |
| 27. SSE 掉线怎样补读？ | apps/api/src/routes.ts 从 events 表按 runId、seq 查询，客户端用已显示序号续传。UI 去重不影响 SQLite 中的原始记录。 |
| 28. 如何解释小样本和随机性？ | packages/eval/src/metrics.ts 按相同 case 交错各 profile 并保留失败和取消。报告有效分母、P95 的近邻秩、模型版本及样本量；单次成功不能外推到一般任务。 |

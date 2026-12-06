# 练习参考答案

做完每单元练习后核对。数据示例用于说明代码行为，实际运行数据取自本机 Trace 与实验报告。

| 单元 | 第一道练习 | 第二道练习 |
|---|---|---|
| L1 | Store.tx 的 T 来自 fn 的返回值。返回 {id:string, seq:number} 时，使用者可访问 id 与 seq，拼错字段会触发编译错误。若传 async 函数，T 可能变为 Promise；同步事务不会等待它。 | Scheduler.cancel 调用对应 AbortController.abort。execute 把信号与时限合并；runRuntime 再传给 provider 或 Gateway.invoke，MCP 调用和 runner 各自处理取消与清理。断开传输后仍需核对写入状态。 |
| L2 | 两者都有 model.request、model.response 和工具执行。pi 分支额外有 pi.agent_start/end，由官方事件产生；两者的验证均在 Scheduler 外层。 | 缺少结果的 assistant 工具调用无法形成协议要求的事务，应从账本追索已有结果或按既定恢复规则补齐。不能把缺失内容补成成功。 |
| L3 | hash 是原始正文和资源映射的 SHA-256。修改后 rescan 得到不同值。旧 run 保存的内容和哈希保持可复现。 | disabled 的 prompt 和技能工具集合均为空；eager 立即包含正文并提供资源读取；on_demand 首轮仅有元数据和两个受限工具。 |
| L4 | 启动失败说明无可用进程；握手失败说明协议初始化未成立；发现失败说明工具不可安全注册；调用失败则需区分业务错误、传输错误和未知写入。 | 工具声明内容变化使快照 hash 发生变化，重连时会得到 MCP_SCHEMA_CHANGED。新 run 可以获取新版本。 |
| L5 | 若最近的完整事务本身已比窗口更大，无法通过压缩旧事务满足约束，在发请求前抛出 CONTEXT_LIMIT。用受控外置结果和分页减少负担。 | 缺结果的整组 assistant 与仍有的结果都应保留供恢复或诊断；不可伪造该事务完成的摘要。 |
| L6 | intent→检查是否开始→可安全继续；发布→核验 receipt 与真实文件→复用 outcome；安全点→恢复完整消息、计量、Skill 激活状态和工具快照。缺证据的已派发写入进入 NEEDS_RECONCILIATION。 | 同一 run 的每个持久 invocation 单独标识。相同参数可有两次有意执行；重发同一 invocation 应读取原结果。 |
| L7 | 未登记工具在工具白名单处拒绝；非法路径在 checkName 和实际访问验证处拒绝；合法覆盖需通过审批、参数哈希与时效检查。 | 不同规范化参数产生另一个哈希；旧的决策绑定原 invocation，过期或消耗也会拒绝。 |
| L8 | 分母 4，验证通过 2，成功率 50%。1 条用户取消单列。故障导致的超时不得伪装成用户取消。 | 同时列出通过数/有效样本、端到端时间分布、修复次数和用量，并保留失败样本。分层检查同一 case 在两组中的结果。 |
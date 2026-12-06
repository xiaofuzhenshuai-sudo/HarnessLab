# ADR 0005　副作用恢复与对照实验

**选择。** SQLite 保存调度状态、意图、完成结果和检查点，受控文件保存业务产物。可幂等写以 run ID 和持久化 invocation ID 派生 effect ID。模型重复提出一个参数相同、call ID 不同的操作可代表有意覆盖，需要重新审批。写入 staging 后由宿主验证大小、数量及 SHA-256，在发布前记录 receipt。故障处理基于 receipt 与产物内容。

**原因。** 本地 SQLite 事务不能同时提交容器写入；单纯保存消息历史无法区分“已执行但响应丢失”和“尚未执行”。恢复通过 RECOVERING 独占租约进入，按 run label 清理其遗留容器，再验证输入、镜像、依赖、已发布字节及检查点。缺少充分凭据时进入 NEEDS_RECONCILIATION。无远端事务协调器，适用范围是登记的本地脚本。核心证据见 tests/recovery/crash.test.ts 和 tests/recovery/runner-cleanup.test.ts。

**上下文。** 默认按需披露 Skill，保存原始消息，构造请求时才按完整工具事务生成确定性摘要。full 和 eager 策略保留为实验对照；超过硬窗口、回收不足或预算耗尽都在请求边界停止。费用按用户定价和可用计量估算，离线传输只产生估计 token。

**实验。** 相同 case 的每个样本使用独立 run、相同输入、权限网关与验证器。轮换执行组顺序，在报告里列出实际 profile、哈希和缺失的计量。E4 用同一缺报告故障与独立验证器比较有无修复；E5 使用实际 kill/restart。E1–E6 的脚本化结果只回答机制问题；真实模型实验另有明确预算入口。部署采用本机 API 连接 Docker Desktop，从而避免在执行容器中挂载 Docker socket。


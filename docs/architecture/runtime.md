# 一次 run 如何完成

```mermaid
sequenceDiagram
  participant U as Web / CLI
  participant API as Fastify + SQLite
  participant W as Scheduler
  participant P as Pi Agent Loop
  participant G as Tool Gateway
  participant M as MCP workspace
  participant D as Docker
  U->>API: 创建任务并提交配置
  API-->>U: 202 run ID
  W->>API: 事务领取 lease
  W->>P: goal、已冻结工具和 Skill 元数据
  P->>API: 模型请求与回复摘要
  P->>G: 工具 ID、参数、call ID
  G->>API: 保存意图，必要时等待审批
  G->>M: stdio JSON-RPC
  M->>D: 固定镜像和动作
  D-->>M: 阶段文件
  M-->>G: 校验值与结果
  G->>API: outcome、事件、预算
  P->>API: 完整工具事务 checkpoint
  W->>D: 独立验证器只读核对产物
  W->>API: 验证结果、产物 hash、终态
  API-->>U: 按 seq 读取持久化事件
```

Pi 的 runAgentLoopContinue 调用 requestModel，工具集合来自当前 run 的 MCP 发现结果与 SkillSession。上游校验工具 schema、驱动消息轮次；本项目控制工具权限、审批、调度、费用估计、验证和恢复。参考 loop 在独立分支调用同一个 provider 和网关，供实验使用。离线传输由测试脚本指定行为，实际 SQLite、Pi、stdio、Docker、文件验证均参与执行。

## 数据模型与事务

tasks 保存目标及合同。profiles 保存当前配置及 revision。runs 保存独立冻结配置、输入/依赖/Skill 哈希、模型、租约及状态。每个 run 内 events 的主键为 (runId,seq)。checkpoints 保存状态内容和校验值。tool_invocations 通过 (runId,callId) 关联模型调用和稳定 effect，approvals 绑定 invocation 及参数哈希。artifacts 仅登记验证通过的文件。usage_records 记录模型请求结果的独立计量。validations 保留每次验收结果。experiments 与 experiment_runs 关联每个样本。表结构与迁移入口在 apps/api/src/db.ts 与 packages/eval/src/index.ts。

```mermaid
stateDiagram-v2
 [*] --> QUEUED
 QUEUED --> RUNNING
 RUNNING --> WAITING_APPROVAL
 WAITING_APPROVAL --> RUNNING
 RUNNING --> RETRY_WAIT
 RETRY_WAIT --> RUNNING
 RUNNING --> VERIFYING
 VERIFYING --> RUNNING
 VERIFYING --> SUCCEEDED
 VERIFYING --> FAILED
 RUNNING --> FAILED
 RUNNING --> CANCELLED
 RUNNING --> BUDGET_EXCEEDED
 RUNNING --> INTERRUPTED
 INTERRUPTED --> RECOVERING
 RECOVERING --> QUEUED
 RECOVERING --> INTERRUPTED
 INTERRUPTED --> NEEDS_RECONCILIATION
```

完整可执行转移表在 apps/api/src/lifecycle.ts。数据库使用 WAL、外键和 BEGIN IMMEDIATE。worker 以 owner、租约到期时间和 revision 检查提交资格。模型调用及容器执行发生于数据库事务外。SSE 只读已提交 events，首次读取、重连和导出共享同一序号；断线本身不会触发重新执行。

## 故障窗口

|中断时刻|恢复行为|
|---|---|
|模型生成 tool call 后、工具派发前|从 intent 历史恢复原 call ID，用已登记 invocation 继续|
|等待用户审批时|恢复原审批和截止时间，重新进入 WAITING_APPROVAL，发出 approval.restored|
|批准已保存、消费授权的事务尚未提交|SQLite 回滚未提交的消费与派发记录，恢复时重新核对决定与有效期|
|本地安全写成功、账本 outcome 前|将回执与原操作的目标文件绑定，核对 effect、阶段、字节数及 SHA-256 后复用结果|
|工具已完成、检查点已保存|从最后完整消息继续；原有输入和产物须符合快照|
|已派发、缺乏可核对凭据|进入 NEEDS_RECONCILIATION，等待人工核对或放弃|
|模型请求或只读 MCP 连接瞬断|受剩余预算与重试次数限制；MCP 重连校验同一 schema hash|

敏感 provider 续传保存在受限 checkpoint 中，事件仅包含显式构造的摘要。网关拒绝模型指定宿主路径、命令和 MCP 地址。管理员预登记的 MCP 进程属于信任边界，容器私有执行目录对模型不可见。部署和运维边界详见 ../DEPLOYMENT.md。


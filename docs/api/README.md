# 本地 API

基址 http://127.0.0.1:4317/api/v1 。GET /openapi.json 列出服务器实际注册的接口。未开启跨域写访问，程序只监听 loopback。错误包含 code、message、requestId。创建 run、取消、重跑和恢复为不同操作；创建、重跑返回 202。

|资源|读取|变更|
|---|---|---|
|任务|GET /tasks|POST /tasks 接受 caseId，或 goal 与 validatorId。POST /tasks/:id/inputs 使用 multipart 字段 file|
|配置|GET /profiles 和 /profiles/:id|POST /profiles 接受 name、config 和可选 id；PUT /profiles/:id 创建下一 revision|
|运行|GET /runs?status=FAILED&limit=20&offset=0，GET /runs/:id|POST /tasks/:id/runs 接受 profileId、可选 expectedRevision 与 Idempotency-Key header|
|控制|GET /runs/:id/checkpoints、/approvals|POST /runs/:id/cancel、/resume、/rerun，POST /approvals/:id/decision 绑定 argsHash 与 approve/deny|
|事件|GET /runs/:id/events?afterSeq=0&limit=200，GET /runs/:id/stream|SSE 使用 id、data、空行；Last-Event-ID 与 afterSeq 取较大值|
|产物|GET /runs/:id/artifacts，GET /artifacts/:id/download|已注册文件按哈希重新校验后下载|
|报告|GET /runs/:id/export 导出 JSONL，?format=summary 导出 JSON|详情页“重跑”将创建独立执行|
|Skills|GET /skills、GET /skills/:name|PATCH /skills/:name 接受 enabled，POST /skills/rescan|
|MCP|GET /mcp/servers，GET /mcp/servers/workspace/tools|POST /mcp/servers/workspace/connect 校验已登记的服务|
|评测|GET /eval/cases、/eval/experiments、/eval/experiments/:id、/:id/export?format=csv|POST /eval/experiments 接受 caseIds / suite、profiles、repeat；POST /eval/experiments/:id/cancel|
|健康|GET /health|只读环境状态|

### 写入审批与恢复

`GET /runs/:id/approvals` 返回 `action` 和 `target`，服务端按登记的动作和参数哈希推导这两个字段。无法匹配时两者为 null。客户端只能在运行处于 `WAITING_APPROVAL` 且记录仍为 `pending` 时提交决定。过期时间 `expiresAt` 为 Unix 毫秒时间戳。恢复不会续期。

`approval.created` 为首次申请，`approval.restored` 指向同一审批。收到 `approval.resolved` 表示决定已登记。只有批准仍有效时，`approval.consumed` 才会与 `tool.start` 同事务写入。若 `tool.end` 中 `result.reconciled` 为 true，该次结果来自已核对的回执。核对不通过时，恢复接口返回 409 与 `EFFECT_UNKNOWN`，运行进入 `NEEDS_RECONCILIATION`。

### 提交示例

以下命令使用 PowerShell。

```powershell
$base = 'http://127.0.0.1:4317/api/v1'
$task = Invoke-RestMethod "$base/tasks" -Method Post -ContentType 'application/json' -Body '{"caseId":"sales-basic"}'
$run = Invoke-RestMethod "$base/tasks/$($task.id)/runs" -Method Post -ContentType 'application/json' -Headers @{'Idempotency-Key'=[guid]::NewGuid().ToString()} -Body '{"profileId":"offline"}'
Invoke-RestMethod "$base/runs/$($run.id)"
```

输入标识符由平台生成。客户端只能下载 artifact ID，模型可读文件与 Skill 引用均限制在其 run 快照。缺失资源返回 404，状态冲突与过期审批返回 409，过大上传返回 413，无效参数返回 422。由于缺少真实密钥而无法启动在线 run 时返回 MISSING_PROVIDER_KEY。


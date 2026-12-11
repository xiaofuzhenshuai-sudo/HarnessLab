# 实施与追踪

|阶段 / 需求|实现与主要入口|实际执行证据|状态和余项|
|---|---|---|---|
|M0 · 选型|scripts/smoke，docs/adr，package-lock.json|SQLite WAL、双轮 Pi、stdio、Docker 探针。首个提交 47acbe3|本机可行性通过；在线 smoke 缺密钥|
|M1 · HL-01 / HL-02|apps/api/src/catalog.ts、db.ts、packages/runtime、apps/cli|Pi 与 reference 的工具往返、取消、历史重建、CLI 提交|离线贯通；真实 provider 验收待办|
|M2 · HL-03|packages/skills、skills/ 下三个标准目录|tests/unit/skills.test.ts、E1/E2|已实现|
|M2 · HL-04 / HL-07|packages/mcp-gateway、services/mcp-workspace、packages/runner、runner-python|MCP 协议与 Docker 边界探针、tests/security|已实现|
|M2 · HL-09 · A/B|benchmarks/cases、benchmarks/fixtures、runner-python/validators|独立验证 CSV/JSON/DOCX/Markdown，同组边界样本见 evidence/offline-cases.json|离线交付已验证；真实模型 A/B 待办|
|M3 · HL-05|packages/context、runtime/provider.ts、api/src/gateway.ts|上下文硬上限、压缩前后对照、工具消息配对|已实现|
|M3 · HL-06|api/src/lifecycle.ts、worker.ts、gateway.ts、private-state.ts|真实 SIGKILL、重启、写入凭据核对、未知状态的暂停|已实现，范围为本地受控产物|
|M3 · HL-07 / HL-08|packages/security、api/src/routes.ts、db.ts|Origin/Host、审批、SSE 补读、Trace 导出、synthetic canary|已实现|
|M4 · HL-10 · C|packages/eval、apps/web、scripts/experiments、tests/e2e|浏览器运行→审批→产物→实验；E1–E6 原始记录|离线通过；正式付费实验待授权|
|M5 · 工程交付|docs/、README、compose.yaml、.github/workflows|干净安装、全量测试、托管 CI 及 A01–A20 矩阵|公开仓库已发布，托管 CI 通过；在线验收待密钥和授权|

每项的 PASS / BLOCKED 口径、日期、运行命令和数值见 [最终验收](ACCEPTANCE_REPORT.md)。开发期间的实测失败与修复见 [测试报告](TEST_REPORT.md)。


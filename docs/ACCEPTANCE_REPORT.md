# HarnessLab 最终验收

**2026-12-17 增量验收**　代码 `25b0e4d` 在本机通过 117 项 Vitest、25 项 pytest、2 项 Playwright 及 [12 个离线任务](evidence/offline-cases-20261217.json)。新增证据覆盖 A06、A10、A11、A12、A18。总体仍为 **17 项 PASS、3 项 BLOCKED**。A03、A14、A15 仍需真实 DeepSeek 验证。历史实验保留原日期和结果。

|编号|补充核对|结果|
|---|---|---|
|A06|审批恢复保留参数、目标与期限。消费授权事务中断后有效决定可继续，过期决定无法派发。[测试](../tests/recovery/approval.test.ts)|PASS|
|A10、A11|两次中断后仍能按原 run ID 和事件编号核对审批及文件，两个写操作各一次派发。[实测事件](evidence/recovery.json)|PASS|
|A12|缺失或损坏回执后暂停恢复，错误目标无法从暂存区发布。[中断测试](../tests/recovery/crash.test.ts) · [回执测试](../tests/recovery/receipt.test.ts)|PASS|
|A18|浏览器展示动作和目标。可从恢复记录跳转到实际写入结果。[浏览器测试](evidence/playwright-20261217.log) · [页面](screenshots/recovery.png)|PASS|

## 原始验收记录

2026-12-06，在 Windows x64、Docker Desktop Linux Engine 29.10.1 上执行。应用源码基线为 `ad86a36f3c6b5fa37bf39df494332973dacb201a`；实验、报告与交付标记在其后提交。使用 Node v26.13.1、npm 11.20.0、SQLite 3.54.1、Pi 1.8.0、MCP SDK 1.32.2、Vue 3 与 Vite 7.3.8。数值来自本次安装、应用运行、容器和测试进程。

2026-12-11 补充验收。公开发布后，GitHub Actions 在 Ubuntu 上完成托管验证，A20 更新为 PASS。当前为 **17 项 PASS、3 项 BLOCKED**。A14、A15 同时考虑第 5 节中真实模型演示要求。未运行的收费实验见[实验报告](experiments/REPORT.md)。

|ID|状态|实际验收动作、证据和边界|
|---|---|---|
|A01|PASS|从本地 Git 仓库 clone 至全新临时目录，执行 npm ci、fixture 哈希核对、npm run build、npm run doctor。332 个包安装完成，48 份输入哈希匹配，tsc、vue-tsc、Vite 均通过。[命令输出](evidence/clean-install.log)|
|A02|PASS|node scripts/smoke/pi.mjs 实际执行 runAgentLoopContinue，前后两个 call ID 得到 6 和 3，再发起模型请求并终止。恢复与取消有单独断言；offline 仅替换模型传输。[探针](../scripts/smoke/pi.mjs)|
|A03|BLOCKED|本机缺少 DEEPSEEK_API_KEY；smoke 返回 2。回环 HTTP/SSE 已验证工具消息和 thinking 续传。真实 DeepSeek 工具往返仍待有密钥的环境执行。[复测记录](evidence/provider-privacy.md)|
|A04|PASS|运行 skills.test.ts、E1/E2。初始仅元数据、受限正文和资源读取、重复激活处理、eager 对照及版本冻结均可复验。[实验](experiments/REPORT.md)|
|A05|PASS|真实官方 SDK stdio initialize/list/call，发现 5 个工具。测试覆盖无效参数、受限路径、schema 变化、服务器断开和请求 ID 对应。[MCP 记录](adr/mcp-runner.md)|
|A06|PASS|API 集成和 Playwright 实际等待写审批。修改参数哈希和重复决定返回 409；拒绝、过期、取消后缺乏授权的写入没有登记产物。[集成测试](../tests/integration/api.test.ts)|
|A07|PASS|Docker 中 uid 65534、只读输入和根文件系统、仅 loopback、cap drop、cgroup 限额。取消与 32 秒超时后核对容器清理；另测 Linux UID 的阶段文件发布。[隔离记录](evidence/docker-security.log) · [Linux 权限](evidence/linux-permissions.log)|
|A08|PASS|context.test.ts 与 runtime.test.ts 验证完整工具事务、未完成事务、最近结果、硬上限前终止。E3 对同一 case 执行 full / managed，实际触发压缩并完成验证。[原始样本](experiments/raw/E3.json)|
|A09|PASS|Pi/reference 共用预算边界。测试覆盖轮数、调用次数、上下文限制、HTTP 401/429/503、超时与不可用计量、失败时的预算记录。[请求测试](../tests/integration/provider.test.ts) · [预算测试](../tests/integration/runtime-fault.test.ts)|
|A10|PASS|SQLite WAL 保留历史，API 集成测试逐号核对事件，从 Last-Event-ID 6 补读 7；刷新后的页面按 seq 去重。真实重启后仍可读取旧 run。[API 测试](../tests/integration/api.test.ts)|
|A11|PASS|API 子进程在 intent、产物发布后以及完整 checkpoint 后分别被 kill；新 API 领取恢复权，最终验证通过并核对 7 个已完成写入。同一实验比较恢复与重跑。[恢复测试](../tests/recovery/crash.test.ts) · [E5](experiments/raw/E5.json)|
|A12|PASS|已派发但无 receipt 的写操作恢复时拒绝自动重放，转 NEEDS_RECONCILIATION。另在 MCP 写入中终止子进程，校验只清理该 run 遗留容器。[清理测试](../tests/recovery/runner-cleanup.test.ts)|
|A13|PASS|容器中独立 oracle 校验文件、字段、金额、来源、内部表格及哈希。Python 测试涵盖损坏与错误输出。E4 实际保留缺报告失败样本，启用有限修复的组再次送验。[pytest](evidence/pytest.log) · [E4](experiments/raw/E4.json)|
|A14|BLOCKED|四个销售 case 均经 Pi、MCP、Docker 生成 cleaned.csv、summary.json、report.docx，离线业务验收 60/60。缺密钥使真实模型 A 类演示仍待执行。[样本与文件哈希](evidence/offline-cases.json)|
|A15|BLOCKED|四个文档 case 实际提取 TXT/MD/DOCX，生成结构化事项与报告，来源、冲突及缺失项离线验收 32/32。真实模型 B 类演示仍缺密钥。[样本与文件哈希](evidence/offline-cases.json)|
|A16|PASS|四个组合 case 各产生 7 个文件、14 次工具调用，共通过 120 次检查。真实 crash 测试还注入一次模型超时以及一次 MCP 断线，恢复后核对文件和已执行副作用。[检查结果](evidence/offline-cases.json) · [故障测试](../tests/recovery/crash.test.ts)|
|A17|PASS|实验中心按不同配置实际提交同一 case，保存逐样本 run、验证结果和聚合，支持取消及 JSON/CSV/Markdown 导出。离线 E1–E6 已运行并导出。正式模型实验待密钥和批量费用授权。[实验报告](experiments/REPORT.md)|
|A18|PASS|CLI 和 Vue 共用本机 API。Playwright 从提交、刷新、批准两次、下载验证产物到双组实验导出完成一次完整流程。[浏览器记录](evidence/playwright.log)|
|A19|PASS|受控 canary 禁止请求拦截 7/7、合法误拒 0/3。实际 MCP 进程、API、SSE、公开 Trace 的合成凭据测试通过；thinking 续传 checkpoint 使用加密。[隐私复测](evidence/provider-privacy.md) · [受控样本](experiments/raw/E6.json)|
|A20|PASS|源码、lockfile、工作流、架构、ADR、执行报告与学习资料齐备。2026-12-11 在 Ubuntu 24.04 的托管运行中，构建与边界探针通过，112 项 Vitest、25 项 pytest、1 项 Playwright 通过。[GitHub Actions](https://github.com/xiaofuzhenshuai-sudo/HarnessLab/actions/runs/48755638643) · [测试报告](TEST_REPORT.md)|

## 核对演示记录

完整任务矩阵实测脚本为 `npx tsx scripts/verify/cases.ts`，会建立 12 个新 run，下载注册产物并重新计算 SHA-256。交付时在 4327 端口运行的实例使用 data/showcase。销售样本 4a3fe50c-8f9f-4c05-a628-ae6f2d343c59、文档冲突样本 289d4804-06f8-467e-b444-f0ea2156eec3、组合样本 04acfdd6-921a-47fc-a98c-90022ba05bfc 可在该实例按 run ID 查看。新 clone 可自行生成新 ID。样本成功数只反映确定性离线模型与这套输入。


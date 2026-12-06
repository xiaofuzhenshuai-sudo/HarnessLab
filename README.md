# HarnessLab

HarnessLab 是本地优先的智能体运行与评测工作台。用同一套 Pi runtime 运行销售分析、文档核对与多阶段交付任务，再从工具事件、独立验证结果和故障恢复记录中复查模型完成了哪些步骤。它与 TracePilot 的分工是 Agent 运行控制与评测，项目不依赖向量数据库。

![真实工作台运行截图](docs/screenshots/workbench.png)

## 第一次运行

在项目根目录打开 PowerShell。环境需要 Node.js 22.19+、npm，以及能运行 Linux 容器的 Docker Desktop。首次安装和构建镜像需要网络。下面的离线任务使用真实 Pi、MCP、SQLite 和受限容器，模型传输为确定性测试脚本。

```powershell
npm ci
docker compose --profile build build runner
npm run build
npm run doctor
npm run dev
```

打开 [本机工作台](http://127.0.0.1:4317)，选择 sales-basic 和 offline，启动后查看事件、检查点和产物。在另一个终端也可以执行同一个任务。

```powershell
npm run harness -- run --case sales-basic --profile offline
npm run harness -- run --case review-conflict --profile offline
npm run harness -- run --case combined-basic --profile offline
```

每次都有独立 run ID。成功的销售任务可下载 cleaned.csv、summary.json 和 report.docx。文档任务可下载附带来源位置的行动事项与核对报告。详情页支持按事件类型过滤、审批、恢复和导出。已有 run 使用冻结配置，调整 profile 或 Skill 后创建新 run 才生效。

```mermaid
flowchart LR
  UI[Vue / CLI] --> API[Fastify]
  API --> DB[(SQLite WAL)]
  API --> W[Scheduler / worker]
  W --> Pi[Pi runtime]
  Pi --> Gateway[工具网关 / 审批]
  Gateway --> Skills[冻结的 Skills]
  Gateway --> MCP[stdio MCP 服务]
  MCP --> Docker[固定镜像 / 白名单动作]
  W --> Verify[独立容器验证器]
  Verify --> DB
  Eval[对照实验] --> API
```

## 测试与实验

```powershell
npm test
npm run test:e2e
npx tsx scripts/experiments/run.ts E1 E2 E3 E4 E5 E6
```

E1–E6 使用离线模型检验机制，故障实验会在临时目录中主动终止其专用 API 子进程。在线 smoke 需要 DEEPSEEK_API_KEY。真实模型批量实验需要费用授权。源码内没有预置 API 费用或成功率。变更依赖、镜像、数据、prompt 或模型后，请保留新的实验记录。

|入口|内容|
|---|---|
|[安装与部署](docs/DEPLOYMENT.md)|Windows、WSL2、环境变量、价格、预算与正式实验|
|[数据保留](docs/RETENTION.md)|列出、导出或显式回收过期终态运行|
|[架构](docs/architecture/runtime.md) · [ADR](docs/adr/0001-runtime-selection.md)|调用链、状态机、权限与恢复决策|
|[API](docs/api/README.md)|接口、审批与 SSE 示例|
|[验收报告](docs/ACCEPTANCE_REPORT.md) · [测试报告](docs/TEST_REPORT.md)|A01–A20 的证据和阻塞|
|[实验报告](docs/experiments/REPORT.md)|原始数据、对照条件、失败样本与限制|
|[源码学习](docs/learning/README.md)|八个单元、练习与面试追问|
|[交付清单](docs/DELIVERY.md)|版本、复现入口与未验证项|

项目以单用户、本地受信任 API 为边界。当前真实 DeepSeek 兼容性、A/B 在线演示和正式付费实验仍需用户环境验证；离线样本不能用于估计真实模型能力。只读回放读取历史事件，恢复使用原 run 检查点，重跑创建独立 run。


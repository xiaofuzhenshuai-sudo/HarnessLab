# HarnessLab

[English](README.en.md) · [架构](docs/architecture/runtime.md) · [故障演示](docs/experiments/RECOVERY.md) · [测试报告](docs/TEST_REPORT.md) · [CI](https://github.com/xiaofuzhenshuai-sudo/HarnessLab/actions/workflows/ci.yml)

**Agent 已经把文件写到磁盘，服务却在登记结果前崩溃。重启后，该再写一次吗？**

HarnessLab 是本地 Agent 运行与评测工作台。它用 Pi 驱动执行循环，通过 MCP 调用受限 Docker 工具，把审批、工具调用和检查点记入 SQLite。恢复时先核对写入回执和文件内容。证据充分就复用结果，无法确认就暂停，最终由独立验证器检查交付文件。

## 一次任务，两次进程崩溃

演示任务把会议纪要整理成行动清单和核对报告。第一次中断发生在等待审批时，第二次发生在文件写出之后。下面的截图和[事件摘录](docs/evidence/recovery.json)来自同一次运行。

|发生了什么|如何核对|
|---|---|
|审批时服务中断|事件 41 和 49 的审批 ID、参数哈希、截止时间相同|
|文件已写出，结果尚未登记|事件 54 首次派发，事件 61 用回执恢复结果。原调用只出现一次 `tool.start`|
|文件能否交付|事件 98 记录验证通过。演示脚本还下载两份产物，重新计算 SHA-256|

![运行详情中的两次中断、审批恢复及写入核对](docs/screenshots/recovery.png)

离线演示用脚本提供模型响应和审批决定。进程终止、重启、容器执行、数据库事务和文件校验都在本机实际发生。范围限于已登记的本地写操作。详见[故障窗口与复现方法](docs/experiments/RECOVERY.md)。

## 第一次运行

在项目根目录打开 PowerShell。环境需要 Node.js 22.19+、npm，以及能运行 Linux 容器的 Docker Desktop。首次安装和构建镜像需要网络。下面的离线任务使用真实 Pi、MCP、SQLite 和受限容器，模型传输为确定性测试脚本。

```powershell
npm ci
docker compose --profile build build runner
npm run build
npm run doctor
npm run demo:recovery -- --inspect
```

按终端提示打开本次运行的临时地址。点击“写入已核对”可以定位原始事件。按 Enter 后清理临时目录。自动检查可用 `npm run demo:recovery`，无需密钥。环境检查中的 DeepSeek 缺失仅影响在线模型。

若要上传文件或使用内置任务，启动[常规工作台](docs/screenshots/workbench.png)。

```powershell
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


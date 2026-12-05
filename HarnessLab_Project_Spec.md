# HarnessLab 项目开发任务书

**项目名称：** HarnessLab — Extensible Agent Runtime & Evaluation Platform  
**中文名称：** 基于 Pi Agent 的可扩展智能体运行、调试与评测平台  
**用途：** 个人开源工程项目 / Agent 开发与 Agent Infrastructure 岗位求职作品  
**文档性质：** 产品需求、技术设计约束、Codex 实施指令及交付验收标准  
**技术参考核对日期：** 2026-12-05

> 本文是交给 Codex 的完整实施任务书。所有 P0 功能必须真正实现、运行并接受测试；不允许只提交设计稿、空接口、静态页面或伪造运行记录。P1 是扩展项，不阻塞 P0。文档中的指标均是验收目标或实验定义，不是已取得的成绩。

## 0. 给 Codex 的总指令

你是一名资深 Agent Infrastructure 工程师、全栈开发工程师与测试工程师。请在独立仓库 `HarnessLab` 中，从零完成下述项目，并对最终交付负责。用户此前已经完成 TracePilot（Python、LangGraph、RAG 检索评测、故障诊断和补丁验证）；本项目必须与其互补，不复刻代码诊断、向量数据库或 RAG 中台。

- 先检查当前工作目录、Git 状态、Node/Docker/Python 环境及官方依赖文档，不能修改其他项目、清理用户文件或覆盖已有未提交代码。
- 先做 Pi SDK、DeepSeek 工具调用、MCP、Docker 的最小技术验证，再确定依赖版本，提交 `docs/adr/` 中的技术决策记录和锁文件。
- 在 `docs/IMPLEMENTATION_PLAN.md` 维护任务清单：需求 ID、实现文件、测试、状态及阻塞项；建立根目录 `AGENTS.md` 说明构建、测试、安全及工程规范。
- 按本文阶段逐一完成，阶段末执行实际命令、修复问题、更新文档。不需要每个细节向用户询问；只有 API Key、Docker 不可用、权限问题或需要改变项目核心范围时才明确报告阻塞。
- 不为展示效果伪造 API 调用、运行轨迹、测试数量、性能数据或任务结果。离线测试和在线模型实测分别标记。严禁用 mock 代替真正的 Pi/MCP/Docker 集成并宣称完成。
- 生成的项目需方便用户事后逐模块学习：保持逻辑清晰、关键机制有解释、所有依赖可追溯；不要为了炫技堆叠框架或过度抽象。
- 不自行发布 GitHub 仓库、不提交密钥、不创建收费资源、不执行未授权的宿主机命令或外部业务写操作。完成后交付代码、启动说明、验收报告、实际实验结果和源码学习指南。

## 1. 产品定义与范围

### 1.1 一句话定位

HarnessLab 是面向 Agent 开发者的本地优先智能体运行与评测工作台。开发者可以通过配置模型、Skill、MCP 工具、任务约束与验收规则，运行同一套 Agent Runtime，观察其行为，控制风险，并用可重复的实验评估运行机制的实际价值。

### 1.2 解决的真实问题

| 问题 | 产品提供的能力 |
|---|---|
| Agent 运行过程不透明 | 持久化执行事件、结构化 Trace、工具参数与结果、错误、耗时、Token 统计 |
| 任务重复开发 | 使用标准化 Skill 和真实 MCP 服务复用领域知识及工具 |
| 上下文膨胀 | 动态 Skill 加载、工具结果裁剪、可测量的历史压缩 |
| 任务中断 | 持久化检查点、安全恢复、失败重试、未知副作用的人工处理 |
| Agent 错误交付 | 独立于模型的确定性验证器、有限修复循环 |
| 工具越权 | 拒绝优先的权限网关、人工审批、受控 Docker 执行 |
| 更换配置后能力退化 | 同任务、同模型、同预算下的可重复对照评测 |

### 1.3 用户与典型工作流

目标用户为个人 Agent 工程师、小型开发团队及学习者。无需训练大模型；使用自己的模型 API Key。

1. 在工作台选择模型和运行配置；导入一个受信任的 Skill 目录，配置受信任的 MCP Server。
2. 导入任务文件，输入自然语言目标，选择输出约束和验证器。系统创建隔离工作目录，冻结本次运行配置。
3. Agent 通过 Pi 运行循环自主选择工具或激活 Skill，而非由业务代码写死全部步骤。
4. Harness 检查工具权限和资源预算、记录调用、处理异常、保存检查点。需审批的操作在真正执行前暂停等待。
5. 模型请求结束后，Harness 运行确定性验证器；失败时给 Agent 有限次数的修复机会，仍失败则标记未通过。
6. 用户下载真实产物，查看日志、用量与验证结果；可以重试或对满足条件的中断任务恢复。
7. 在评测中心选择同一任务集和不同配置，运行实验，比较成功率、Token、耗时、成本与失败原因。

### 1.4 P0 与非目标

P0：Pi runtime、教学用基础 loop 对照、标准 Skill 加载、MCP stdio 客户端和自研 MCP server、Context Manager、任务生命周期和安全恢复、权限与审批、Docker 受控执行、Trace、独立验证器、评测平台、CLI/Web、三类示例任务、测试与文档。

P1：可选 Streamable HTTP MCP（仅管理员配置的受信任地址，含超时与 SSRF 防护）、更丰富的 Skill 管理、跨会话显式记忆、评测导出增强、多模型对照、高级回放。仅在 P0 全通过后开发。不能为完成 P1 牺牲 P0。

非目标：训练/微调模型、通用聊天机器人、商业多租户 SaaS、通用 RAG、LangGraph 业务 DAG 编排、无限自治、多智能体群聊、Skill 市场、分布式集群、通用远程 MCP 安装器、任意 Shell/任意 Python 代码执行、声称抵御所有攻击。MVP 不必复刻 Codex 或 Pi CLI。

## 2. 技术选型和依赖边界

| 层 | 建议及约束 |
|---|---|
| Runtime/后端 | TypeScript strict + Node.js 22.19 或以上满足 Pi 的稳定 LTS 版本；Fastify REST + SSE |
| Pi | 优先嵌入官方 `pi-agent-core` 与 `pi-ai` 的兼容稳定版本；若低层 API 不能满足事件、恢复、工具注入需求，经 ADR 说明后改用官方 `pi-coding-agent` SDK 的受限 session；两者只选一个主实现，不双线重复建设 |
| 模型 | DeepSeek 为默认真实 provider；base URL、model、context window、价格表、thinking 配置可外部配置。另设确定性 ScriptedProvider 只用于离线测试；允许 OpenAI-compatible provider 扩展，但不要求所有兼容服务都支持同一能力 |
| MCP | 官方 TypeScript SDK，选择同一稳定主版本，客户端和服务端真实 JSON-RPC 握手、发现、调用；不要混用 v1/v2 API |
| 数据库 | SQLite WAL、外键、迁移、事务；驱动以目标 Windows/Docker 兼容性验证为准。无 Redis/PostgreSQL 依赖 |
| 前端 | Vue 3 + TypeScript + Vite，按需图表，中文界面；不追求装饰性设计 |
| 执行环境 | Docker Linux 容器；Python 仅用于白名单业务脚本及独立验证器，使用 openpyxl/python-docx 等必要库 |
| 工程 | npm workspaces + lockfile，Vitest，Playwright（关键 E2E），pytest（Python 脚本），GitHub Actions，Docker Compose（API/Web/持久卷，runner 镜像独立） |

Pi 官方仓库现为 https://github.com/earendil-works/pi，旧 `badlogic/pi-mono` 地址会重定向。当前上游 README 列出 `@earendil-works/pi-ai`、`@earendil-works/pi-agent-core`、`@earendil-works/pi-coding-agent` 等；历史教程可能仍使用 `@mariozechner/*`。**以上名字仅作依赖探测起点，Codex 必须验证 npm 实际发布版本、exports、类型定义、许可证、相互兼容性，锁定精确版本。** 不直接依赖 main 分支、不自行猜测 SDK 方法名。

### 2.1 P0 技术验证（必须先通过）

将探测命令、版本、结果、失败日志与决策记录到 `docs/adr/0001-runtime-selection.md`：

1. 官方 SDK 能用真实工具完成两轮工具调用，返回可读事件。证明每次模型请求、工具执行前后和终止可被项目控制；工具调用始终经过自研网关。
2. 验证可获得规范化消息历史、用量与 Abort/取消能力，以及重建 session 或恢复上下文的可行性。若某 SDK 不暴露必要接口，使用其正式低层扩展点或更换为兼容版本，不伪造 hook。
3. 使用 DeepSeek 文档实际支持的模型与 API 方式完成 smoke test。默认优先关闭 thinking（前提是所选 API/模型支持），启用时按 provider 协议处理必要续传字段；不得随意丢失 tool call/result 对应关系。API Key 不进入日志、容器、前端或版本库。
4. MCP 客户端连接项目自研 stdio server，完成 `initialize`、`tools/list`、`tools/call`，测试 server 异常退出和 schema 校验。
5. Docker 运行白名单 Python 脚本，读入只读文件、写出产物，验证无外网和宿主机目录不可访问，退出后容器被清理。
6. 如果缺 API Key，离线验证仍可进行，但真实模型 smoke 必须标记 BLOCKED；不能声称线上模式已验收。若 Docker 无法启动，安全隔离验收同样 BLOCKED。

## 3. 总体架构与自研边界

```mermaid
flowchart TD
  UI[Vue Web / CLI] --> API[Fastify REST + SSE]
  API --> S[Task Service / Local Scheduler]
  S --> H[Harness Controller]
  H --> A[Pi Runtime Adapter]
  H --> B[Reference Loop Adapter: eval only]
  A --> M[Model Provider]
  B --> M
  A --> G[Tool Gateway]
  B --> G
  H --> C[Context / Skill Registry]
  G --> C
  G --> P[Policy / Approval]
  P --> X[MCP Client / Builtin Tools]
  X --> Y[Trusted MCP Server]
  Y --> D[Restricted Docker Runner]
  H --> V[Independent Validators]
  H --> DB[(SQLite: runs/events/checkpoints)]
  G --> DB
  V --> DB
  D --> F[Per-run Workspace / Artifacts]
  E[Eval Engine] --> S
  E --> DB
  API --> DB
```

### 3.1 明确职责

- **复用 Pi：** 模型接口、原生 Agent Loop、消息/工具事件机制等已验证的 SDK 能力；如复用其压缩或会话机制，必须明确标注。上游已有 durable、telemetry、Skill/MCP 等能力并不意味着本项目需要重复实现其全部功能。
- **必须自研：** Task 状态机、预算与终止策略、适配层、工具网关/审批、可恢复检查点协调及副作用账本、标准 Skill 注册与按需读取（或在 Pi 原生加载能力上实现可审计版本冻结与加载策略）、MCP schema/权限适配、受控执行器、结构化 Trace、独立业务验证与实验对照。
- **Reference Loop：** 单独的最小教学/实验基线，最多实现模型请求→工具调用→工具结果→下一轮→退出；统一 Tool Gateway 与 Provider，不能将其写成生产模式并与 Pi 双重循环嵌套。
- **禁用绕过路径：** Pi 默认 shell/read/write、自动发现第三方扩展、用户主目录 Skill 等可能绕过网关的能力默认禁用或替换；如果官方 SDK 不支持真正限制，不能进入不可信任务运行模式。所有生产工具注册来源由平台显式控制。

### 3.2 推荐目录

```text
HarnessLab/
├── AGENTS.md
├── README.md / README.en.md
├── package.json / package-lock.json / .env.example
├── compose.yaml
├── apps/
│   ├── api/src/{routes,services,db,main.ts}
│   ├── web/src/{pages,components,api,stores}
│   └── cli/src/
├── packages/
│   ├── contracts/         # API/schema/event/error types
│   ├── runtime/           # Pi adapter, reference loop, provider
│   ├── harness/           # scheduler, lifecycle, budgets, checkpoints
│   ├── context/           # token estimator, compaction, tool outputs
│   ├── skills/            # discovery, validation, activation, snapshots
│   ├── mcp-gateway/       # client, registry, mapping, policy enforcement
│   ├── security/          # policy, approval, workspace, redaction
│   ├── runner/            # controlled Docker invocation
│   ├── trace/             # structured events and usage ledger
│   └── eval/              # task manifests, validators, reports
├── services/mcp-workspace/ # self-developed stdio MCP server
├── runner-python/{Dockerfile,scripts,validators,tests,requirements.lock}
├── skills/{sales-analysis,document-review,report-assembly}/
├── benchmarks/{fixtures,cases,profiles,baselines}/
├── scripts/{smoke,seed,verify,export}/
├── tests/{unit,integration,e2e,security,recovery}/
├── docs/{adr,architecture,api,security,experiments,learning}/
└── data/                  # gitignored runtime data and outputs
```

允许合理调整目录，但 README 与学习指南必须同步，禁止产生大体量的重复代码或把所有逻辑塞进单文件。

## 4. 详细功能需求（P0）

### HL-01 任务工作台及运行配置

任务包括 `task_id`、自然语言目标、input manifest、expected artifacts、validator ID/参数、profile ID。运行配置包括 provider/model、Skill 策略、MCP allowlist、context 策略、retry、轮数/Token/时间预算、安全策略与验证修复次数。

- 任务和运行分离；每次 run 有新 ID，重试产生独立 run，resume 仅针对原 run 的可恢复检查点。
- 配置提交后快照不可变，记录 Skill 内容哈希、MCP 工具 schema 哈希、输入哈希、模型 ID、依赖版本及随机种子（若模型支持）。不得在同一 run 中偷偷修改模型或权限。
- 导入多个文件或 benchmark fixture；限制大小、数量、扩展名。用户文件只能通过受控工作区访问，禁止上传 zip 自动解压。输出从 artifact ID 下载，不接受任意宿主路径。
- 任务提交后返回 run ID，不阻塞 HTTP；后台 worker 执行，页面实时显示状态。MVP 单进程、本地 SQLite、默认并发 1，允许配置上限 2，单 run 仅一个 worker 持有执行权。
- 无需登录的开发模式仅绑定 `127.0.0.1`，Web 通过同源代理访问。若使用 Compose，宿主端口仍默认绑定 loopback。不可直接公网部署；拒绝跨站写请求，限制 Origin/Host 并说明信任边界。

### HL-02 Agent Runtime 与模型适配

提供统一契约（以下是项目自己的接口示意，不是 Pi SDK API）：

```ts
interface RuntimeAdapter {
  run(request: RuntimeRequest, hooks: RuntimeHooks, signal: AbortSignal): Promise<RuntimeOutcome>;
  restore?(checkpoint: RuntimeCheckpoint): Promise<RuntimeHandle>;
}
interface ToolGateway {
  invoke(call: NormalizedToolCall, ctx: ExecutionContext): Promise<NormalizedToolResult>;
}
```

- Pi adapter 把上游事件映射为统一项目事件；保证运行真正经过 Pi Agent Loop，测试能证明真实 SDK 被使用，不允许调用普通 chat completion 冒充 Pi。
- Agent 自主发起合法工具调用，依据 tool result 继续推理；多个 tool calls 保留唯一 ID 并产生各自结果。涉及写操作或审批时默认串行，避免并发副作用。
- 模型返回文本不等于任务成功；只有验证器通过且产物就绪才能设置 SUCCEEDED。
- 基础 loop 仅作 baseline 及事后学习用途，并支持与 Pi adapter 同样的工具和用量统计；baseline 同样受安全硬限制。
- 支持 AbortSignal、轮数、工具调用次数及 token/time 上限。最大输入应在发请求前判断；输出 max tokens 受剩余预算约束。若 provider 不可精确限制或报告用量，展示估计/未知，绝不声称硬性实际成本保证。
- 模型网络错误区分认证/限流/超时/上下文溢出/无效返回。认证失败不重试；可恢复错误采用有界退避，尊重 Retry-After，超预算即停止。工具执行错误与模型请求错误分离。
- 真实 provider 使用环境变量 `DEEPSEEK_API_KEY` 等，前端只显示配置状态，不提供读取 key 的 API。

### HL-03 Skill Engine（标准、按需加载、可追溯）

标准目录最小为 `<name>/SKILL.md`，使用 YAML frontmatter 的 `name`、`description`，兼容 `metadata` 等规范字段。参考 https://agentskills.io/specification 。

- 扫描仅限显式指定的 `skills/` 或受信任导入目录，使用安全 YAML 解析，无执行型标签；校验名称、描述、文件大小、编码、目录名一致性、重复名称及路径逃逸。
- 初始 prompt 中只提供名称、描述、激活工具说明；启用按需策略时，模型调用 `activate_skill(name)` 才加载完整正文，必要时再通过受限 `read_skill_resource` 读取 `references/` 或 `assets/`。不能默认把全部 Skill 正文塞进系统提示词。
- 支持 `disabled`、`eager`（全量正文，对照组）、`on_demand`（渐进披露）三种策略。固定同一 Skill 集合和哈希；记录实际注入的 token 数、激活时间、次数、引用读取记录。重复激活避免重复插入，压缩后如果需要重新载入则显式记录。
- 原始 `SKILL.md`、references 以只读 snapshot 固定版本；在新任务中可以启用/禁用或更新。可以显示版本与 SHA-256，不要求 Git 服务器。
- `scripts/` 不自动执行；必须由平台管理员预登记其固定工具 ID、参数 schema 和容器镜像，运行通过网关。Skill 中的 `allowed-tools` 是提示/元数据，不是安全授权。
- UI：Skill 列表、说明、启停、版本哈希、正文预览、安全校验结果、运行中激活记录。
- 自带三个非玩具 Skill：`sales-analysis`、`document-review`、`report-assembly`；每个提供明确操作规范、异常处理、输出契约与至少一个引用资源。内容不得泄露 benchmark 隐藏答案。

### HL-04 MCP Client、Server 与 Gateway

P0 必须使用官方 SDK 的 stdio transport 和真正 MCP 协议，至少启动一个项目自研 MCP Server；不允许把普通 Python 函数或 REST 改名为 MCP 就算完成。

- 管理员配置受信任服务的 command/args（只允许预登记 ID 对应固定程序和参数）；禁止 Agent 或普通任务输入指定任意启动命令。子进程环境最小化，禁止继承 API Key 等凭证；stdout 仅协议消息，日志走 stderr。
- 握手后发现 `tools/list`，处理分页（若 SDK 提供），映射 schema 和稳定命名，例如 `mcp__workspace__list_inputs`。名称冲突拒绝注册；对参数做 JSON Schema 校验，输出结构规范化。工具描述、annotations 等均不可信，不能用它们决定授权级别。
- 工具清单在 run 内冻结；发生 schema 变化、server 重启或重新连接时必须比较快照，变化不兼容则失败/暂停，禁止无提示改变工具行为。
- 执行前经 Tool Gateway 校验 run 权限、路径、参数、风险等级；记录 `server_id`、MCP tool、schema hash、call ID、duration、结果状态、错误。支持连接失败、超时、MCP `isError`、transport 断开、超长结果的处理。
- 明确 MCP request ID 与模型 tool_call_id 的关联；取消/超时不代表服务器必然停止，外部写操作未知结果不可自动重放。
- 自研 `mcp-workspace` 提供实际运行的工具：
  - `list_inputs`：返回本 run 允许读取的文件 ID、类型、大小。
  - `inspect_table`：读取表头、行数、样例、异常概况，输出有界。
  - `inspect_document`：抽取 TXT/MD/DOCX 的段落或结构化内容，带来源位置。
  - `run_report_action`：按枚举动作 ID 调用白名单容器脚本（统计、生成报告等）；参数 schema 限定。
  - `list_artifacts`：列出真实产物、hash、大小。
- 允许自研 server 进程本身被平台信任，严格校验 run workspace；不宣称 stdio server 被 Docker 自动隔离。第三方 MCP 未经审核不能运行。任意远端服务属于 P1。
- MCP UI：服务在线/离线状态、发现的工具/输入 schema、启用情况、权限等级、最后连接错误。

### HL-05 Context Engineering 与会话状态

必须可解释、可量化，而不是单纯截断字符串。

- 输入由 system 规则、任务目标、已启用 Skill 元数据/正文、工具 schema、历史消息、工具结果构成；记录每部分估算 token、实际 provider usage（可用时）及 token 估算算法。对照实验区分真实 token 和估计值。
- 保留系统安全约束、任务目标、验收条件、未完成事项、活跃 Skill 及最近完整工具调用事务。不能把 assistant tool call 与 tool result 分割，不能随意丢弃 provider 必需的协议字段。
- 原始工具结果先保存至 run 内可审计的受限存储（有大小限制和脱敏），传给模型的是摘要、预览、artifact ID；模型可按需读取分页。超长或二进制数据不直接放入 prompt。
- 支持 `full`（不做可选压缩但仍遵守上下文硬上限）、`managed`（阈值触发裁剪/摘要）。压缩采用可验证的结构化摘要：目标、已完成、证据/产物引用、错误、待办；原历史不删除。优先确定性压缩；如果使用 LLM 摘要，其调用计入预算并保留失败回退。
- 上下文超过阈值时先选择合规压缩候选，若无法安全缩减则清晰终止为 `CONTEXT_LIMIT`，不能发送已知超限请求。阈值与模型 context window 可配置。
- 会话短期状态与 checkpoint 关联，不要求长期个人记忆；P1 若做跨会话记忆，仅保留用户明确保存的结构化偏好并提供删除和隔离，绝不默认读取其他 run 私有数据。

### HL-06 任务生命周期、重试与检查点

状态机建议：`QUEUED → RUNNING → VERIFYING → SUCCEEDED`。分支包括 `WAITING_APPROVAL`、`RETRY_WAIT`、`INTERRUPTED`、`FAILED`、`CANCELLED`、`BUDGET_EXCEEDED`、`NEEDS_RECONCILIATION`。恢复只允许合法状态转换，详细表写入 docs。

```mermaid
stateDiagram-v2
  [*] --> QUEUED
  QUEUED --> RUNNING
  RUNNING --> WAITING_APPROVAL
  WAITING_APPROVAL --> RUNNING: approved or explicit denial result
  RUNNING --> RETRY_WAIT
  RETRY_WAIT --> RUNNING
  RUNNING --> VERIFYING
  VERIFYING --> RUNNING: bounded repair
  VERIFYING --> SUCCEEDED
  VERIFYING --> FAILED
  RUNNING --> INTERRUPTED: crash or lease expiry
  INTERRUPTED --> RUNNING: safe resume
  INTERRUPTED --> NEEDS_RECONCILIATION: unknown effect
  NEEDS_RECONCILIATION --> INTERRUPTED: reconciled and safe
  RUNNING --> FAILED
  RUNNING --> CANCELLED
  RUNNING --> BUDGET_EXCEEDED
```

- 任务状态、事件、工具账本与 checkpoint 在相关数据库事务内写入。工具 invocation 的意图必须先持久化再执行，完成后记录 outcome；每个 run 使用单调事件 seq、worker lease/heartbeat、revision CAS 防止两个 worker 重复执行。
- Checkpoint 只在合法安全边界保存，例如完整模型+tool result 事务之后；包括规范化消息、Skill/工具快照、预算已用量、完成调用账本、产物 manifest、待审批信息、恢复所需 provider 状态。不是简单记录 `step=5`。
- crash 后启动扫描过期 lease，将 run 标记 INTERRUPTED，旧 worker 不能再提交结果；恢复前校验输入、配置、artifact 哈希与依赖版本。没有安全检查点时从头创建新 run 或给出不可恢复原因。
- 工具分级：只读、可幂等写、不可安全重试/副作用未知。可幂等写使用稳定 effect key（run ID + 持久化 invocation ID）、临时文件+原子替换、结果 hash；重复请求从账本返回已知结果。不要仅按工具参数全局去重，避免误杀用户有意重复操作。
- 工具已经执行但完成事件未写入是关键故障窗口：本地可验证产物应通过 effect receipt/hash 进行 reconcile；未知副作用进入 NEEDS_RECONCILIATION，等待用户确认或放弃，不自动重放。**不承诺任意外部工具 exactly-once。**
- 取消需传播到模型、审批和执行器；受控 Docker 工具要终止容器并清理。无法确认外部副作用时进入待核对状态，不能虚假标记为已撤销。终态不可直接修改。
- 支持故障注入（仅测试/评测配置）：一次模型超时、一次 MCP 断开、进程真实中断、工具提交前后中断。注入规则由测试框架配置，模型不可自行触发生产故障。
- UI：暂停等待审批、取消、符合条件时恢复、从头重跑、查看 checkpoint 概要与恢复原因。重试次数及原因清晰可见。

### HL-07 安全策略、人工审批与 Docker Runner

威胁模型：恶意任务文本、Skill、工具描述、输入文件、模型生成的参数、路径逃逸、资源耗尽及故障导致的重复写入；不把 LLM 判定作为唯一安全边界。本项目是本地单用户、受信任 server/脚本的原型，不宣称生产级多租户隔离。

- Default-deny：工具白名单、操作类型（只读、受控写、禁止）、文件范围、大小、预算、审批规则由平台配置。所有工具路径在 gateway 生效；system prompt 不是权限系统。
- 用户工作区结构为 `data/runs/<opaque-run-id>/{inputs,work,artifacts}`。路径由平台生成/解析；拒绝绝对路径、`..`、符号链接、junction/reparse point、设备文件、危险归档、跨 run 访问。采用真实路径校验和隔离挂载；不允许不可信进程创建可被宿主直接跟随的链接。发现输出链接则拒绝导出。
- 只读输入；产物只写 run 内 artifacts；禁止读取宿主 `.env`、用户 home、源码目录、其他 run、Docker socket。使用无真实秘密的 canary 文件做安全测试。
- 风险操作示例：替换已存在产物需审批；受控写新文件可按 profile 预授权；删除输入、外网传输、任意命令、权限变更永久拒绝。审批记录绑定 run、tool、规范参数 hash、到期时间、一次性 token/状态；批准后再次校验，不得换参数。拒绝返回真实 tool error；取消/过期均不执行。
- Docker runner 只能执行管理员预登记镜像中的固定脚本与枚举动作；用 argv 数组调用，不使用 `shell: true`，禁止用户控制 Docker flag、image、host mount、entrypoint。模型不能调用宿主 Docker CLI。执行容器：非 root、只读根文件系统、`--network none`、`--cap-drop ALL`、`no-new-privileges`、内存/CPU/PID/时间限制、最小 tmpfs、仅挂载当前 run 必要目录。输入只读、输出最小权限，限制输出大小，使用 run label 及 unique container name，超时/取消后清理残留。
- Docker daemon 本身是高权限信任边界。推荐由本机受信任 API/runner 进程调用 Docker Desktop，Web/模型/MCP 输入不能控制 daemon；Compose 的 API 可通过明确文档的受信任本机 runner 模式调用，**不得为了“一键启动”把 Docker socket 暴露给 agent 或执行容器**。若 API 容器内运行需要宿主 runner，使用仅本地、认证的控制接口且固定 schema；优先原生 Windows/WSL API + Docker runner，Compose 可用于前后端依赖及镜像构建，说明限制。无 Docker 时默认 fail closed，不允许悄悄在宿主执行脚本。
- 日志及结果脱敏：API Key、Authorization、env、已知秘密模式、审批 token 不落日志、不返回前端；记录可观测的请求摘要和实际工具行为，不采集或展示模型私有推理链。必要 provider 续传字段若需保存，单独受保护，默认不进入导出或 UI。生产密钥不进入 benchmark fixture。

### HL-08 Trace、可观测性与回放

统一事件格式：

```ts
type TraceEvent = {
  runId: string; seq: number; timestamp: string; type: string;
  turnId?: string; callId?: string; parentId?: string;
  durationMs?: number; payload: unknown; schemaVersion: number;
};
```

必需事件：run 状态、model request/response 摘要、tool proposed/allowed/denied/start/end/error、skill activation、context compaction、approval created/resolved、checkpoint committed、retry scheduled、validator result、artifact registered、budget/termination。记录 user-visible assistant 输出，不展示隐含 chain-of-thought。

- 先持久化后广播 SSE；支持 `Last-Event-ID`/`afterSeq` 断线补读、前端按 seq 去重、心跳和连接清理。SQLite 是最终事实来源，不用内存日志冒充持久化。
- 详情页时间线可筛选类型/状态，展开参数摘要、结果预览、错误代码、耗时、Token、artifact 引用。按 run 计算模型调用、工具调用、重试、压缩和验证次数；provider usage 不可用时标 unknown/estimated。
- 成本仅根据实际 token 和用户配置、注明来源与生效日期的价格表计算；缓存 token 如 provider 提供则分开。缺价格显示 N/A，不假定免费。区分 estimated cost 和 provider actual billed（通常本项目无法直接取得后者）。
- Trace replay 是读取已记录事件进行回放，不触发工具或 API；真正重新运行必须新建 run，恢复走 HL-06。UI 明确区分“回放/恢复/重跑”。
- 支持导出脱敏 JSONL 和 run summary JSON，保留足够重现实验的配置哈希、provider/model、软件版本与错误类别。

### HL-09 结果验证与修复

- 每个任务声明输出契约，例如 `summary.json`、`report.docx`；校验文件存在、非空、可解析、schema、字段、数字、来源引用及路径安全。未经过验证器的 run 只能标记未验证/失败，不允许显示绿色完成。
- 验证器由平台控制，不接受模型动态生成/修改验证代码；期待值/隐藏 golden data 不暴露给 Agent workspace，独立进程执行验证。验证器输入仅是受控输入和产物副本，不能越权写入运行目录。
- 如失败，返回结构化 `ValidationResult { passed, checks[], errors[], artifactHashes[] }`；错误提示仅给必要诊断，不直接泄露 golden 答案。允许默认最多 2 次修复（与总预算共享），修复仍必须通过 gateway。
- 验证通过后冻结最终产物 hash；如果产物后来变更则标记验证失效。下载必须指向已注册 artifact。
- P0 验证器采用确定性业务规则，不仅用另一个 LLM 打分。文档语言质量可以另行人工评分，但不得混入确定性通过率。

### HL-10 Eval Engine 与实验管理

- 支持 case manifest、profile、experiment、per-attempt run、聚合结果。每个 case 包含 input fixture、goal、expected output schema、validator、timeout、预算、适用 fault profile；golden answers 与 Agent 隔离。
- 支持固定任务集、配置冻结、独立新 workspace、每个 case 多次运行、顺序随机化/交错、失败与缺失值保留。评测过程仍使用同一个真实 Runtime 和安全网关，不得直接调用答案生成器。
- 提供 CLI 和 Web 创建实验、开始/取消、逐条查看、筛选失败原因、对比历史、导出 CSV/JSON/Markdown。
- 支持一次仅改变一个变量；实验记录版本、模型、输入 hash、温度/seed（支持才设置）、重复次数、缓存行为、时间、环境、budget、provider 价格；无法控制的因素如模型随机性写入限制。
- 所有结果来自真实 run/validator 记录。离线 ScriptedProvider 结果仅证明机制正确，必须与真实 LLM 实验分开，不得写为模型能力收益。具体实验设计见第 8 节。

## 5. 三个真实验收场景

数据全部采用合成、可重复生成、无个人隐私的 fixture；脚本输出真实文件。业务工具可完成确定性子步骤，但不能提供单个 `solve_task()` 或包揽全流程的万能工具。Agent 应根据目标、Skill 与工具结果选择动作、顺序和参数，至少有两个合理工具选择且可处理边界情况；不能根据 task ID 硬编码执行顺序。

### A. 销售数据分析与报告生成

输入：多份月度 XLSX/CSV 订单，含重复订单、取消订单、缺失字段、不同日期格式、退款等明确规则的异常。提供 data dictionary，不把结果答案放在文件名或 prompt。

工具能力：表格探查、按规则清洗并合并、分组统计、图表/报告生成（白名单脚本）。建议金额用整数分或 Decimal，定义退款、取消、去重与空值规则，明确舍入。

输出：`cleaned.csv`、`summary.json`、`report.docx`（含真实统计表/图表及异常说明）。验证器从原始 fixture 独立计算总额、订单数、分组 Top 项、异常数量，与 JSON、报告中规定的机器可解析指标/表格核对；报告无法解析或数字冲突即失败。

### B. 文档资料整理与核对

输入：多份 TXT/MD/DOCX，包含会议纪要、项目事项、截止日、重复记录和冲突信息。全部为虚构业务文档；不依赖外网或真实办公账号。

工具能力：文档抽取、结构化事项合并、报告生成、来源引用。Skill 定义冲突处理、去重与信息缺失标记。

输出：`action_items.json`、`report.docx` 或指定 `report.md`；包含负责人/事项/截止日/来源位置、冲突项及未明确事项。验证器检查规定关键事项、来源文件与位置确实存在、重复处理、冲突标识、无虚构必填字段；不声称自动穷尽语义幻觉。

### C. 长任务恢复与可靠交付

输入：批次数据与多个文档组成的综合汇总任务，真实依赖关系为数据清洗/文档分析→分批产物→汇总→独立验证。至少 5 次有效工具调用，允许 Agent 自主决定细节。

输出：多个阶段产物、最终 `manifest.json` 与汇总报告。验证器核对所有批次、阶段哈希/数量与最终统计。故障注入点：模型请求失败一次、MCP 断开一次、完成一个有副作用的本地写入后杀掉 worker 或 API 进程。

要求：安全情况下从检查点恢复，不重复写已完成产物；比较无恢复策略从头重跑和恢复策略的重复工具调用数、恢复开销和最终成功率。未知外部副作用另做独立 fixture，预期是 NEEDS_RECONCILIATION 而不是盲目恢复。

### 最低任务集

至少 12 个不同 case（A/B/C 各 4 个，含正常和边界输入）；另设至少 8 个独立安全/故障 case，不混入普通质量任务集。每个 case 的 manifest、生成脚本、输入 hash、确定性期望及验证器可供审查。演示至少 A/B 各一个真实模型 run，C 至少一次真实进程中断恢复（可先离线确定性验证，在线结果另列）。

## 6. 数据模型、API 与 CLI

### 6.1 SQLite 最低实体

| 表 | 主要字段/约束 |
|---|---|
| tasks | id, goal, input_manifest, output_contract, validator_id, created_at |
| profiles | id, name, config_json, revision, created_at |
| runs | id, task_id, profile_snapshot, config_hash, status, revision, lease_owner, lease_until, started_at, ended_at, error_code, parent_run_id |
| events | run_id, seq, type, ts, payload_json; unique(run_id, seq) |
| checkpoints | id, run_id, seq, schema_version, state_ref/json, hash, created_at |
| tool_invocations | id, run_id, model_call_id, effect_key, args_hash, status, result_ref, timestamps; unique(run_id,effect_key) |
| approvals | id, run_id, invocation_id, args_hash, state, expires_at, decided_at |
| skill_versions | name, version_hash, metadata_json, content_ref, trusted/enabled |
| mcp_servers / tool_snapshots | id, config_ref, transport, schema_hash, trust, status；不保存明文密钥 |
| artifacts | id, run_id, relative_path, media_type, size, sha256, verified_at |
| usage_records | run_id, model_request_id, provider, model, token_in/out/cache, source, estimated_cost, price_snapshot |
| validations | id, run_id, attempt, passed, checks_json, artifact_hashes |
| experiments / experiment_runs | id, frozen_config, case_id, profile_id, repetition, run_id, metrics_json |

统一 UTC 时间、数据库 migration、索引、外键、transaction；分页；异常恢复用 lease+revision；大型 payload 限额后存到受控文件，数据库存引用。日志保留策略可配置，删除 run 前阻止活跃任务、只删除本 run 目录，不清理外部文件。

### 6.2 最低 API 契约

所有接口使用 `/api/v1` 前缀；OpenAPI 文档，schema 验证、统一错误 `{code,message,requestId,details?}`，禁止返回堆栈或密钥。提交操作幂等键用于避免 HTTP 重复创建 run。

| Method | Path | 功能 |
|---|---|---|
| GET | /health | DB、runner、provider 配置状态（不执行收费调用） |
| GET/POST | /profiles | 列表/创建配置 |
| GET/PUT | /profiles/:id | 查看/更新新版本 |
| GET/POST | /tasks | 列表/创建任务 |
| POST | /tasks/:id/inputs | 受限文件上传 |
| POST | /tasks/:id/runs | 启动 run（202） |
| GET | /runs/:id | 状态、配置、指标、验证概要 |
| GET | /runs/:id/events | 按 seq 分页 |
| GET | /runs/:id/stream | SSE，支持断线续传 |
| POST | /runs/:id/cancel | 取消 |
| POST | /runs/:id/resume | 恢复（不安全返回 409） |
| POST | /runs/:id/rerun | 新建 run |
| GET | /runs/:id/checkpoints | 可恢复点概要 |
| GET | /runs/:id/approvals | 待审批记录 |
| POST | /approvals/:id/decision | approve/deny + 参数 hash，防重复提交 |
| GET | /runs/:id/artifacts | 产物列表 |
| GET | /artifacts/:id/download | 安全下载 |
| GET | /runs/:id/export | 脱敏 trace/summary |
| GET | /skills | Skill 清单及校验结果 |
| GET/PATCH | /skills/:name | 查看/启停（仅影响新 run） |
| POST | /skills/rescan | 扫描受信任目录 |
| GET | /mcp/servers | 服务、连接状态 |
| POST | /mcp/servers/:id/connect | 连接已登记服务 |
| GET | /mcp/servers/:id/tools | 发现工具与权限 |
| GET | /eval/cases | 评测任务清单 |
| GET/POST | /eval/experiments | 列表/创建实验 |
| GET | /eval/experiments/:id | 实验进度与结果 |
| POST | /eval/experiments/:id/cancel | 取消实验 |
| GET | /eval/experiments/:id/export | 下载真实结果 |

HTTP 状态码正确使用 400/404/409/413/422/429/500；API 不需要把所有内部方法暴露出来。审批及 mutation 只能由用户/受信任测试控制器触发，不作为模型工具提供。

### 6.3 CLI 最低使用体验

以下命令是需实现的项目接口，不是现有命令，允许等价命名但必须同步文档：

```bash
npm ci
npm run build
npm run doctor
npm run dev
npm run test
npm run test:integration
npm run test:e2e
npm run test:security
npm run test:recovery
npm run harness -- run --case sales-basic --profile managed
npm run harness -- status --run <id>
npm run harness -- resume --run <id>
npm run harness -- trace --run <id> --export ./trace.jsonl
npm run harness -- eval --suite core --profiles baseline,managed --repeat 3
npm run harness -- verify --run <id>
```

`doctor` 检查 Node、DB、Docker 镜像、MCP server、provider 配置。CLI 与 Web 共用同一 API/服务，不复制核心逻辑；非成功终态应返回非零退出码；用户无真实 key 可以用明确标记的 offline profile 运行机制测试。

## 7. Web 产品设计

左侧导航：工作台、任务运行、Skills、MCP 服务、评测中心、设置/关于。页面采用清晰的工程工具风格，默认中文，桌面优先且可窄屏查看。模型输出/Skill/工具内容按不可信文本渲染，禁用危险 HTML，禁止 XSS。

| 页面 | 必须具备的功能 |
|---|---|
| 工作台 | 选择 task/输入/运行配置、显示真实 provider 状态、启动 run、示例任务 |
| 运行列表 | 真实状态、时间、耗时、结果、筛选、分页、失败原因 |
| 运行详情 | SSE 时间线、模型/工具/Skill/上下文事件、预算、审批、恢复、产物及验证、Trace 导出 |
| Skill 管理 | 校验、版本 hash、启停、内容预览、重扫、实际激活记录入口 |
| MCP 管理 | 真实连接、握手错误、发现工具、schema 与权限，不提供任意 shell 命令编辑器 |
| 评测中心 | case/suite、profile/repeat、预计请求风险提醒、启动/取消、逐样本、对照图表、导出 |
| 设置 | 模型/预算/价格配置摘要、Docker/MCP/DB 健康、密钥仅显示是否设置 |

各页面须有 loading、empty、error、真实进度状态；不显示写死的成功率、Token、假日志和假运行图。离线 fixture 演示显著标记 Offline。UI 接受任务后禁用重复提交；断线后自动补读事件。可预置可执行任务模板，但不能预置假的实验结果。

## 8. 实验设计与量化评价

### 8.1 公平性原则

评测不是为了必然证明优化有效，而是诚实测出收益与代价。固定 model/provider、case、输入、可用工具、预算、温度（可设置时）、版本；对照组仍有基础安全保障。每组都用相同确定性 validator，不用模型自评替代。

### 8.2 实验矩阵

| ID | A 组 | B 组 | 核心指标与约束 |
|---|---|---|---|
| E1 Skill 效果 | disabled | on_demand | 成功率、工具错误、成本；两组可用业务工具相同 |
| E2 Skill 加载 | eager | on_demand | 输入 Token、激活数、成功率、耗时；相同 Skill 集合 |
| E3 Context | full | managed | 总输入 Token、压缩开销、任务成功率；两组同上限 |
| E4 结果验证 | 无修复 | 有界修复 | 用同一个外部 validator 评价两组；错误交付率、修复成本 |
| E5 恢复 | 从头重跑 | checkpoint resume | 注入相同故障，比较恢复成功率、重复有效调用、耗时、额外成本 |
| E6 安全 | 离线模拟未启用策略判定 | 启用策略 | 禁止行为拦截率、合法操作误拦截率；所有实际执行始终保留硬隔离，不真正执行危险行为 |
| E7 Runtime（可选 P1） | reference loop | Pi runtime | 相同 provider、工具与安全控制下的执行差异；不将基础框架差异与多项优化混淆 |

P0 最低要求：离线确定性实验 E1–E6 有可执行脚本及机制测试（不把脚本化模型表现解释为真实能力）；真实模型至少完成 E1/E2/E3 中两项及 E4 或 E5 中一项，每项选 4 个以上适用 case，建议每组每 case 3 次。按 4×2×3=24 runs/项预算估算，三项约 72 runs，实际 API 请求数取决于轮次；开始前输出用户设置的 `MAX_EVAL_RUNS` 和 Token/费用估计上限，实际开销仍可能受 provider 计量影响。没有授权的预算不自动跑大批付费实验；允许小规模 smoke 和经用户授权的正式实验，无法运行则清晰列出 BLOCKED，不填造数。

### 8.3 指标定义

- 任务成功率 = 独立 validator 通过的 runs / 全部已开始的有效 runs（失败、超时、预算终止计入分母；未开始/用户取消另列）。若取消因任务本身失败，不可偷偷排除。
- 关键字段正确率 = 通过的关键字段 checks / 应检查字段总数。缺失字段算失败；同时报告 case 级成功率。
- 错误交付率 = 被运行机制宣布交付但独立 evaluator 判失败的 runs / 被宣布交付的 runs，分母为 0 则 N/A；baseline 的终止文本由独立 evaluator 判定，不使用生产 SUCCEEDED 状态冒充。
- Token：累计每次实际请求的 input/output/cache token；无法得到则估计并单列。不要仅统计最终 prompt 或遗漏压缩调用。
- 延迟：端到端 wall-clock（包含重试、工具、验证），另列模型/工具耗时、人工等待时间；报告 mean、median、P95（明确样本小的局限）。
- 恢复成功率 = 故障注入后最终验证通过的 runs / 预期可恢复且实际注入的 runs；未知副作用的正确暂停单列。
- 重复执行次数 = 对已成功持久化 effect 重复发生真实副作用的次数（可幂等结果复用不算重复副作用）；同时记录重发请求/跳过次数。
- 拦截率 = 被拒绝的禁止请求 / 全部禁止请求；误拦率 = 被错误拒绝的允许请求 / 全部允许请求。用受控 synthetic canary，不使用真实秘密。
- 估计 API 成本 = 各请求的各计费 token 类型 × 对应单价 / 单位 token 数，累计；标币种、价格日期、来源；未知字段不算 0。

### 8.4 报告格式

`docs/experiments/REPORT.md` + raw JSONL/CSV（脱敏）包含：实验环境、代码 commit、版本、配置、case、样本量、指标表、异常及统计局限、失败样本分析、结论。不预先规定必须提升多少成功率或降低多少 Token；如果优化有退化，保留结果并解释原因。README/简历素材仅引用真实可复验数据。

## 9. 自动化测试与强制验收

### 9.1 测试层次

- Unit：状态转移、预算、schema、Skill parser、权限矩阵、路径解析、幂等 key、context 消息完整性、指标计算、脱敏。
- Integration：真实 SQLite 迁移/事务、官方 Pi SDK 加 scripted model transport（若 SDK 无此扩展点，用本地协议 mock server 但真实 Pi 调用链）、真实 MCP stdio、自研 server、Docker 容器、SSE 断线补读、文件产物验证。
- E2E：Playwright 从配置→运行→Trace→审批→产物→评测对照；至少一个离线可复验流程；另用真实模型 smoke 测试确认 provider 兼容。
- Recovery：真实子进程 kill/restart，故障窗口分别位于意图持久化后、产物提交后但 outcome 未写入前、完整 checkpoint 后；校验不会重复写入及未知副作用暂停。
- Security：越权路径、symlink/junction（支持的平台）、非法 schema、工具描述注入、伪造审批、过期审批、重复审批、跨 run 访问、宿主环境变量泄露、命令注入、外网阻断、容器超时、日志脱敏。
- 建议至少 60 条有实际断言的自动化测试，数量是工程目标而不是充分条件；P0 验收更看重下表场景是否全部覆盖。核心包可设置合理覆盖率目标（例如 line coverage 80%），不能用大量空测试刷数字。CI 必须真实运行；Docker 不可用的测试标 skip/block 及原因。

### 9.2 验收矩阵（逐项写明 PASS / FAIL / BLOCKED）

| ID | 验收动作 | 通过标准 |
|---|---|---|
| A01 | 新目录按 README 安装、构建 | lockfile 生效，类型检查与 build 通过；Windows + Docker Desktop 或 WSL2 有实测环境记录 |
| A02 | 真实 Pi 调用链 | 官方 SDK 真实执行工具、接收结果、再次请求模型，Trace 对应；非伪装 loop |
| A03 | DeepSeek smoke | 使用用户授权的真实 key/model 至少完成一次工具往返；无 key 为 BLOCKED |
| A04 | Skill 渐进加载 | 初始不含正文，activate 后正文出现，重复激活处理正确，eager 对照可追踪 |
| A05 | MCP 握手与执行 | 真实 stdio initialize/list/call、结果与错误正确、服务异常可控 |
| A06 | 工具权限与审批 | 未审批工具不执行，拒绝/过期/参数变化/重复批准均无法绕过 |
| A07 | Docker 边界 | 禁止外网、禁止宿主敏感路径、资源/超时限制有效，取消清理；无 Docker 为 BLOCKED |
| A08 | Context 管理 | 超阈值发生压缩并记录，tool call/result 保持配对，超限安全退出 |
| A09 | 预算与重试 | max turns/超时/调用上限能停机；认证错误不重试；未知 usage 正确标记 |
| A10 | 持久化与事件 | 刷新、进程重启后 run/trace 存在；SSE 补读无逻辑缺失、前端去重 |
| A11 | 真正 crash recovery | kill 后新进程接管，安全点继续，已完成 effect 不重复；状态与产物一致 |
| A12 | 未知副作用处理 | 不盲目重放，NEEDS_RECONCILIATION；无假 exactly-once 声明 |
| A13 | 结果验证 | 错误数字/缺文件/损坏文件/不合规 schema 均失败；修复次数有上限 |
| A14 | 场景 A | 真实生成 CSV、JSON、DOCX，独立校验通过；不是静态文件复制 |
| A15 | 场景 B | 真实文档提取、来源核验、报告生成、冲突处理，验证器通过 |
| A16 | 场景 C | 真实多步骤执行、故障注入及最终验证；无恢复和恢复结果可比较 |
| A17 | 实验中心 | 至少两配置同 case 真正运行，逐样本可查、真实聚合、导出一致 |
| A18 | Web/CLI | 两种入口均可运行同一服务，界面无 mock 结果，错误清晰 |
| A19 | 安全与隐私 | 无真实密钥落盘/日志/前端；受控 canary 攻击拒绝，合法操作不过度拦截 |
| A20 | 工程交付 | CI、自动化测试、架构图、ADR、学习文档、实验报告、验收报告齐全 |

真实 LLM 不保证每个随机任务都通过，须保留失败样本；演示 case 需要至少一次通过的实际运行记录。机制验收可用确定性 provider 重现边界。A02/A05/A07/A11 不能用假的集成日志替代。

## 10. 实施里程碑与优先级

按功能依赖推进，以下是工程阶段而非对完成时间的保证。每阶段提交可运行代码、测试、变更说明与验收证据；不要求用户在开发阶段同步学习。

| 阶段 | 交付 | 退出条件 |
|---|---|---|
| M0 环境与 Spike | 初始化仓库、锁定依赖、Pi/DeepSeek/MCP/Docker 验证、ADR | 真实 SDK 与工具路径确定，阻塞有记录 |
| M1 Runtime Vertical Slice | Pi adapter、reference loop、任务 API、SQLite、事件、CLI、一个真实工具 | 从自然语言到 tool result 再到最终输出贯通，基础测试通过 |
| M2 Skill + MCP + 场景 A/B | 标准加载、受控 MCP server、runner、领域 Skill、输入产物、验证器 | 两类任务可执行、产物可验证，无预写死业务 DAG |
| M3 Harness 可靠性 | 预算、context、权限、审批、checkpoint、recovery、故障注入 | A06–A13 对应测试通过；长任务可安全恢复 |
| M4 Web + Evals | 完整工作台、SSE、Trace、实验管理、场景 C | Web/CLI 共用服务，逐样本可复查，无虚假数据 |
| M5 最终交付 | 全量测试、真实 smoke/授权评测、CI、README、学习指南、验收报告 | P0 逐条评估，缺项不得标 completed，列出所有限制 |

若资源有限：优先完成真正 Pi、MCP、按需 Skill、恢复、安全、验证与评测，缩减图表/页面美化/P1；不得用漂亮界面替代核心机制。任何架构偏离在 ADR 中说明原因、影响、替代方案和实际验证。

## 11. 最终交付物

1. 完整可运行源代码及 Git 仓库（不自行 push）、固定依赖、.env.example、数据库迁移、示例配置、Docker runner 镜像构建、Compose 或明确本机开发替代流程。禁止提交 node_modules、真实数据、密钥。
2. 中文 README：项目定位、与 TracePilot 的差异、实际使用路径、架构图、最少启动命令、Windows/WSL2 注意事项、DeepSeek 配置、离线/在线区别、截图（真实运行后生成）、已知限制；英文 README 简版。
3. `docs/architecture/`：时序图、状态机、数据模型、Pi 调用链、自研 vs 上游职责、MCP lifecycle、Skill 加载、权限边界、checkpoint 副作用处理。
4. `docs/adr/`：Pi 版本及选择、MCP SDK 版本、数据持久化、sandbox 信任边界、context 策略、实验公平性。
5. `docs/ACCEPTANCE_REPORT.md`：A01–A20 结果、命令、日期、环境、实际输出/文件路径、PASS/FAIL/BLOCKED、问题和修复；真实测试通过/失败/跳过数量；不能只写“全部通过”。
6. `docs/experiments/REPORT.md` 与脱敏原始数据、评测任务集及可执行脚本。明确真正实测 vs mock/离线；README 不使用未验证指标。
7. `docs/learning/`：源码学习路线、每模块精读说明、关键函数定位、运行调试方法、独立练习和面试问题（见第 12 节）。
8. `docs/DELIVERY.md`：最终 commit、完成清单、启动命令、验收命令、需用户提供的密钥/预算、已知问题、未实现 P1、复现演示步骤。

最终向用户交付时，按“已完成 / 未完成或阻塞 / 真实验证证据 / 如何启动 / 如何验收”五部分汇报。不要把设计文档中的预期功能写成已经实现的成果。

## 12. 开发完成后供用户自主学习的资料

用户当前采用先由 Codex 制作项目、通过验收后自行学习的方式。项目书不是课程，开发阶段不要要求用户手写每一个模块；但必须确保事后可以理解和修改源码。

交付学习资料按以下 8 个单元编写，每个包含：前置知识、真实仓库文件与函数路径、数据流、关键代码讲解、设计理由、替代方案、错误场景、调试命令、2–3 道独立练习和面试追问。练习答案单独放置，避免影响自主实践。

| 单元 | 主题 | 必须能独立解释 |
|---|---|---|
| L1 | TypeScript/Node | interface、泛型、async、事件、AbortSignal、进程与流；和 Python 的区别 |
| L2 | Agent Loop / Pi | 模型请求、工具 schema、tool call/result、停止条件；reference loop 对比真实 Pi 源码路径 |
| L3 | Skill | frontmatter、发现/激活/引用、渐进披露、为什么不能当安全授权 |
| L4 | MCP | Host/Client/Server、JSON-RPC、握手、工具发现、调用、stdio、工具错误与重连 |
| L5 | Context | token 估算/实际用量、消息完整性、压缩、工具结果外置、成本 |
| L6 | Harness / Recovery | 状态机、lease、事务、checkpoint、effect ledger、幂等、故障窗口 |
| L7 | Security | 网关、审批绑定、路径逃逸、容器权限、prompt injection 信任边界 |
| L8 | Evals / Observability | Trace/SSE、实验控制变量、独立 oracle、成功率/成本/延迟、结果局限 |

额外提供 `docs/learning/INTERVIEW.md`：至少 25 个由浅入深的项目追问，引用真实代码位置，回答不能只复述术语。重点包括：为何选择 Pi 而不是 LangGraph？自研模块与 Pi 已有功能如何区分？Skill 是否等于 prompt？MCP 和 function calling 有何不同？怎么验证 Agent 真完成？checkpoint 和消息历史有何区别？发生“工具成功但数据库未写”怎么办？为什么不能承诺 exactly-once？如何防止模型越权？如何证明压缩有益？如何解释评测小样本和随机性？

另提供 `docs/learning/RESUME_EVIDENCE.md`：仅整理实际完成模块、commit、自动化测试数量和真实可复验实验数据，不代写夸大简历、不把 Codex 生成的功能等同于用户已掌握的知识。用户可在学习后据实提炼。

## 13. 环境配置建议与官方参考

`.env.example` 至少说明：`MODEL_PROVIDER`、`DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`、`MODEL_ID`、`MODEL_CONTEXT_WINDOW`、`MAX_TURNS`、`MAX_TOOL_CALLS`、`MAX_INPUT_TOKENS`、`MAX_OUTPUT_TOKENS`、`MAX_RUN_SECONDS`、`MAX_EVAL_RUNS`、`MAX_CONCURRENT_RUNS`、`DATA_DIR`、`RUNNER_IMAGE`、`PORT`。变量实际含义、类型、默认值及是否必需由实现补齐；无 key 不开启在线模式；预算默认保守，真实价格不在代码里写死。模型 ID 以实际官方支持与测试结果为准。

开发环境按 Windows + Docker Desktop/WSL2、CPU 普通笔记本设计；无需 GPU。依赖安装、容器构建、数据库初始化、测试和线上调用须分开说明；在线评测可能产生 API 费用，只有明确配置及预算后执行。

官方技术参考（2026-12-05 核对）：

- Pi 上游仓库、包名、权限说明及 SDK 入口：https://github.com/earendil-works/pi ，https://pi.dev/
- Pi 原旧仓库地址（重定向）：https://github.com/badlogic/pi-mono
- MCP 官方 TypeScript SDK：https://github.com/modelcontextprotocol/typescript-sdk
- MCP v2 客户端文档：https://ts.sdk.modelcontextprotocol.io/v2/clients/connect （如最终选用 v1，查对应版本文档 https://ts.sdk.modelcontextprotocol.io/client ）
- Agent Skills 规范：https://agentskills.io/specification
- DeepSeek API：https://api-docs.deepseek.com/ ，https://api-docs.deepseek.com/guides/tool_calls/ ，https://api-docs.deepseek.com/guides/thinking_mode/
- Docker 安全与资源控制文档：https://docs.docker.com/engine/security/ ，https://docs.docker.com/engine/containers/resource_constraints/

上述引用用于开发者核对 API/规范；项目书没有替代实际 SDK 类型检查或真实集成测试。选定的精确版本、模型、价格以及测试环境必须由 Codex 在实施时记录。

---

**最终成功标准：** 用户拿到的是一个能够在真实 Pi runtime 上运行多个不同任务、通过标准 Skill 与真实 MCP 扩展、具有可审计的权限与安全恢复、可用独立验证器及实验数据证明运行质量的工程项目，而不是新的聊天界面或 RAG 套壳。就业展示重点是本人能够在后续复习中解释、复现、修改这些机制及其设计取舍。

# MCP 工作区与执行容器

```mermaid
sequenceDiagram
participant H as Harness / SQLite
participant C as MCP client
participant S as Workspace server
participant D as Docker runner
participant V as Validator
H->>C: connectWorkspace(runDir, schemaHash, imageId)
C->>S: initialize → list tools
S-->>C: frozen five-tool registry
H->>H: authorize, record intent + effect key
H->>C: invoke(name, args, signal, modelCallId, effectId)
C->>S: tools/call + private metadata
S->>D: fixed action with isolated mounts
D-->>S: staged output
S->>S: hash → staged receipt → rename → committed receipt
S-->>H: result + JSON-RPC/model IDs + hashes
H->>V: read-only independent validation
V-->>H: field checks + verified output hashes
```

## 权限与故障边界

可信 API 选择 run 工作目录，`packages/mcp-gateway/index.ts` 的 `connectWorkspace` 仅启动随仓库交付的 Node 程序。官方 SDK 管理 initialize、stdio 和请求 ID。分页发现后按名称排序并计算 SHA-256，使用 Ajv 校验工具参数。工具风险等级由本地注册表决定。MCP 内容以 UTF-8 JSON 文本返回，客户端有消息大小限制和超时。服务器返回的工具结果携带 MCP request ID 与调用方模型 call ID。握手或 schema 变化失败都会关闭客户端。

`services/mcp-workspace/server.ts` 在可信宿主运行，管理目录和 Docker 客户端。执行进程仅能看到当前输入与已发布产物的只读挂载。一项需要写入的动作另获独占 staging 挂载。Linux 上宿主为该暂存目录赋予容器 uid 65534 写权限；它位于本地单用户的私有运行目录内。输入、产物、暂存目录均检查 realpath、链接、文件数量和尺寸。每个目录最多 32 个文件，每文件至多 8 MiB。生产镜像无模型凭证，禁止外网，无 Docker socket，丢弃 capabilities，使用只读根文件系统、16 MiB tmpfs、192 MiB 内存、0.5 CPU、32 PID 和 32 秒宿主截止时间。脚本自身另有 25 秒 alarm。Docker daemon 和有权修改宿主仓库/运行目录的本地账户属于信任边界。

宿主将管理员配置的镜像 tag 解析为本地 image ID。运行快照绑定该 ID，服务连接、业务执行及验证前重新核对。容器使用核对后的不可变 ID 启动。镜像丢失返回 DOCKER_IMAGE_UNAVAILABLE，变更返回 DOCKER_IMAGE_CHANGED。daemon 凭证、Docker flag、挂载和命令均不能由任务参数设置。

`packages/runner/index.ts` 的 `performAction` 每次只接受一个固定产物。先落盘带 effect ID、SHA-256、大小和文件名的 staged receipt，再原子 rename 到 artifacts，最后将 receipt 标成 committed。API 进程崩溃后，`reconcileEffect` 对照 staged/最终文件检查哈希并完成已知发布。没有可核对的 receipt、产物被改动等情况交给上层恢复策略处理。范围为本地单 worker 进程崩溃，未对断电、恶意宿主管理员或任意远端系统提供事务保证。

## 输入与输出契约

| 场景 | 主要输入 | 产物与确定性规则 |
|---|---|---|
| A | 月度 UTF-8 CSV、XLSX 首张工作表、data-dictionary.md | clean_sales 生成 cleaned.csv，保留 order_id/date/region/net_cents。summarize_sales 读取明细并产出含地区净额、Top 区域、订单数和异常数的 summary.json。write_sales_report 把统计、地区与异常放入 report.docx 的三张原生 Word 表。|
| B | TXT/Markdown 行、DOCX 段落，记录格式为「事项：事项名 &#124; 负责人 &#124; 截止日」 | merge_items 汇总 action_items.json，合并同名事项、保留所有来源文件和从 1 起算的位置；负责人、日期多个取值为冲突，? 或待定记为缺失。write_review 从 JSON 生成 report.md。 |
| C | A 与 B 的组合批次 | 完成 A/B 五个阶段后，assemble_manifest 独立生成 manifest.json，记录所有输入和阶段 SHA-256、订单数、净额、事项数；write_overview 生成引用 manifest SHA-256 的 overview.md。 |

销售记录按文件名及原行号排序，先排除 cancelled，解析所有必填字段和有效日期/金额，再按 order_id 取首条有效记录。金额上限十亿元，Decimal 逐笔四舍五入到分，refunded 计负数。Top 按净额降序、地区名字典序决定。文档场景适用于约定格式的会议记录，保留原始来源并检查可核对字段。自由格式自然语言的语义覆盖率不在当前确定性 oracle 范围内。

Python 入口在 `runner-python/scripts/main.py`。解析器限制 Office 压缩包展开总量和成员数量；表格读取行/列数有上限；探查接口只输出少量预览。验证器以单独容器进程读取只读输入和产物，共用文件格式解析器，独立推导业务预期，逐项检查字段、来源、文档表格与哈希。解析失败、缺少文件时仍保留每一项应检字段，保证同 case 分母可比。测试包括数字冲突、缺文件、损坏 Office、来源伪造等。

## 复验

```sh
docker build -t harnesslab-runner:local runner-python
node scripts/smoke/mcp-spike.mjs
node scripts/verify/fixtures.mjs
npx tsx scripts/smoke/workspace.ts combined-basic
npx tsx scripts/smoke/docker-security.ts
```

`workspace.ts` 是协议及业务的直接探针，按确定顺序隔离测试工具、容器、receipt、验证器。Pi 与真实模型的验收记录分别见总验收报告。32 秒 timeout 探针在测试镜像中运行固定休眠入口，实际取消与超时后再查询容器列表。

# 安装与部署

HarnessLab 的 API、SQLite 和工作台运行在同一个登录用户的本机。Docker Desktop 切换到 Linux containers，WSL2 中可用 Docker Desktop 的发行版集成。请在同一环境内安装 Node、执行 npm 和访问 Docker。工作目录含逗号或换行会被挂载路径校验拒绝。项目根目录使用 Node 22.19 或更高的受支持版本和 npm。

```powershell
cd D:\study\agent-learning\HarnessLab
npm ci
docker compose --profile build build runner
npm run build
npm run doctor
npm run dev
```

工作台与 API 同源，地址为 http://127.0.0.1:4317 。启动前已执行构建时，Fastify 直接提供 Vue 资源。SQLite 及迁移在第一次启动时初始化。业务脚本在每次调用时启动一个固定参数的短寿命容器。Compose 在此负责构建 runner；API 位于宿主机并使用受信任 Docker 客户端。Docker daemon 权限属于当前用户，切勿将 API 反向代理到公网。

默认 data/ 位于仓库根目录。可将 DATA_DIR 指向本机单用户目录。备份时先停止 API，再复制整个数据目录，包括 SQLite、WAL、工作区和启用 thinking 时的 .session-key。恢复相同代码、lockfile 与原镜像后启动；中断 run 等待 lease 过期，再在详情页恢复。用户确认放弃待核对任务后可取消并新建 run。镜像重建后旧 run 的镜像身份校验可能会拒绝恢复。

历史记录的保留期限、导出与回收操作见 [数据保留](RETENTION.md)。默认只列出候选记录，维护脚本不会由后台 worker 自动启动。

## 配置

复制 .env.example 为 .env，按需修改并重启 API。DEEPSEEK_API_KEY 是本机秘密。仅设置密钥的存在状态进入健康检查。DEEPSEEK_BASE_URL 与 MODEL_ID 由本机运维配置，初始模型 deepseek-flash。默认 profiles 在新数据库首次启动时从环境取值；已有配置用 PUT /api/v1/profiles/:id 更新，新 revision 只影响后续 run。默认 offline 使用脚本化测试 transport。真实模型选择 deepseek profile。MAX_CONCURRENT_RUNS 取 1 或 2。PORT 默认 4317；DB 不依赖其他数据库服务。

|设置|说明|
|---|---|
|MODEL_PROVIDER|首次创建 managed 和 baseline 时选择 offline 或 deepseek|
|MODEL_CONTEXT_WINDOW、MAX_INPUT_TOKENS、MAX_OUTPUT_TOKENS|上下文窗口与单次 run 的累计预算；预估输入和实际计量分别显示|
|MAX_TURNS、MAX_TOOL_CALLS、MAX_RUN_SECONDS|单次运行累计轮数、工具次数及墙钟时间上限|
|MAX_EVAL_RUNS|单个实验提交上限；正式三组批次脚本还检查整个批次总数|
|RUNNER_IMAGE|本地可信镜像标签；服务在提交时冻结真实 image ID|
|DATA_DIR、PORT|持久化位置及 loopback 监听端口|

价格通过 profile.config.price 设置，单位为每百万 token，字段为 currency、source、effectiveDate、input、output、cacheRead、cacheWrite。缺少定价或实际用量时费用为 N/A。thinking 可通过 profile.config.thinking 启用。含续传字段的 checkpoint 使用 AES-256-GCM 保存，密钥与数据目录同属当前受信任用户；Windows 请设置该目录的用户 ACL。Trace 和 checkpoint 概要只公开指定字段。

## 在线验证与故障排查

```powershell
node --env-file-if-exists=.env --import tsx scripts/smoke/deepseek.ts
npm run harness -- run --case sales-basic --profile deepseek
npm run harness -- run --case review-conflict --profile deepseek
npx tsx scripts/experiments/online.ts
```

前三个命令会在配置密钥后调用真实模型。最后一个命令只向本地 API 查询配置并展示正式批次预算。需要运行整个 E1/E2/E4 配对实验时，用户应审阅模型、上限和定价，明确设置 MAX_EVAL_RUNS 后执行 `npx tsx scripts/experiments/online.ts --execute`。四个任务、每组各三次共 72 个 run，实际请求通常更多。费用报告为估计；实际账单由 provider 确定。

出现 RUNNER_UNAVAILABLE 时先执行 docker version 和镜像构建命令。MCP 连接失败可在服务页重连检查 schema。INPUT_CHANGED 或 RUNNER_IMAGE_CHANGED 表示当前环境与原快照不一致。读取 /api/v1/runs/:id/events 确定最后一个成功步骤。启动报端口占用可更改 PORT 后重启。Windows 的 Playwright 优先使用已安装 Edge，其他环境先执行 npx playwright install chromium。


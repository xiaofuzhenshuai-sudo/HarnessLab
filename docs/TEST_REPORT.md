# 测试报告

## 2026-12-17 恢复协议回归

在 Windows、Node 26.13.1、SQLite 3.54.1 和本地 Docker Linux 容器中验证代码版本 `25b0e4d`。依赖重新执行 npm ci。构建、类型检查、48 个输入文件哈希检查及本地 MCP 和 runner 探测通过。DeepSeek 探测显示缺少密钥。

|范围|通过|可复核记录|
|---|---:|---|
|Vitest 单元、集成、安全、恢复|117 / 117|[19 个测试文件](evidence/vitest-20261217.log)，仅将日志中的仓库绝对路径替换为 `<repo>`|
|容器内 pytest|25 / 25|[Python 与验证器](evidence/pytest-20261217.log)|
|Playwright 浏览器流程|2 / 2|[操作记录](evidence/playwright-20261217.log)，包含恢复记录跳转、390 像素视口检查及审批目标断言|
|离线业务合同|12 / 12|[本次样本](evidence/offline-cases-20261217.json)，212 项检查，48 份文件经 HTTP 下载并逐一比对 SHA-256|

三个测试框架共 144 项通过，业务检查单列。新增测试包含等待审批时崩溃、授权消费事务回滚、过期决定、错误目标、损坏回执及连续两次中断。复现步骤见[故障演练](experiments/RECOVERY.md)。历史数据保留在下方。

## 2026-12-06 初版复验

初版本机复验于 2026-12-06 在 Windows x64 + Docker Desktop Linux 容器完成。应用代码、锁文件及业务模板基线为 ad86a36，在同一份干净克隆快进到 2a96686 后，使用重新实测并归档的 E1–E6 样本做全量复验。

|范围|真实命令或入口|通过|失败|跳过|证据|
|---|---|---:|---:|---:|---|
|TypeScript / Vue / Vite|npm ci；npm run build；npm run doctor|构建及健康检查通过|0|0|[安装构建输出](evidence/clean-install.log)|
|Vitest 单元、集成、安全、恢复|npm test -- --reporter=verbose|112|0|0|[17 个文件的详细记录](evidence/vitest.log)|
|Python 脚本及独立验证器|构建 Dockerfile 的 test target，运行 harnesslab-runner-tests:local|25|0|0|[容器 pytest](evidence/pytest.log)|
|Playwright 浏览器 E2E|npm run test:e2e|1|0|0|[浏览器记录](evidence/playwright.log)|
|离线 case 合同|npx tsx scripts/verify/cases.ts|12 个 run，212 项业务检查|0|0|[run ID、校验值与文件清单](evidence/offline-cases.json)|

三个自动化测试框架合计 138 项通过。最后一行是独立业务运行的检查数，未加入自动化测试数量。每个 case 的产物都通过实际 HTTP 下载并与 SQLite 登记的 SHA-256 比对。A/B/C 三类任务分别生成 12、8、28 个文件。

## 实测过的边界

- 首个 Pi 探针使用官方 agent-core 完成两个工具事务；真实 MCP 握手核对了 schema、参数错误和 transport 断开。无外部模型的集成测试仍使用正式 SDK。
- Playwright 在真实 UI 运行审批样本，刷新后处理两次写审批，下载产物，提交两组对照并核对导出。详细时间见原始输出。
- 恢复测试对独立 API 发送真实进程终止信号。分别覆盖 intent 后、产物发布后、完整 checkpoint 后，以及缺少可核实回执的派发窗口。MCP 服务在运行中被终止时，测试核对清理只影响所属 run。
- 安全与隐私测试使用临时目录和合成凭据。Docker 隔离、Linux 文件权限与 provider 隐私的分项记录见 [Docker](evidence/docker-security.log)、[Linux](evidence/linux-permissions.log) 和 [隐私](evidence/provider-privacy.md)。
- 留存清理的验证仅操作临时测试库，涉及的终态、引用、过期与恢复测试已纳入 Vitest 总数。仓库默认启动不会清理用户数据。

## 发现与修正

1. 依赖首次安装期间 npm 下载遇到 ECONNRESET。降低并发并利用已缓存的包重试后安装完成；最终从无 node_modules 的独立克隆执行 npm ci 验证锁文件。
2. 上游 Pi 会更新传入的消息历史。适配器在恢复时复制检查点历史，以真实 abort 与 restore 探针校验行为。
3. Web 首次 E2E 暴露任务下拉框缺少独立 accessible name。补齐标签后，从任务配置到双组结果导出的整条浏览器链通过。
4. 首次最终验收出现 111 项通过、1 项失败。聚合函数新增货币与估算费用字段后，早期原始实验的 groups 尚无这两个字段。保留了[当次失败输出](evidence/vitest-before-refresh.log)，从源码提交 ad86a36 的干净工作树重新执行全部 E1–E6，再根据新原始数据生成报告。原有严格相等断言保留，最终 112 项均通过。E4 故意漏报告的对照样本仍保留 FAILED。
5. 2026-12-11 首次托管 CI 的 Vitest 为 110 项通过、2 项失败。Linux 宿主进程可以替换业务产物，但无法原地覆盖容器 UID 所拥有的文件。两处篡改测试改为在宿主拥有的目录内原子替换文件，继续核对下载拒绝、验证失效和回执不匹配。[首次托管运行](https://github.com/xiaofuzhenshuai-sudo/HarnessLab/actions/runs/48754643159)

## 外部依赖

修复提交 `27bc459` 在 Windows 的两个相关集成文件中通过全部 15 项测试。托管 Ubuntu 复验通过构建、隔离与权限探针、112 项 Vitest、25 项 pytest、1 项 Playwright。[托管复验](https://github.com/xiaofuzhenshuai-sudo/HarnessLab/actions/runs/48755638643)

无真实密钥时 DeepSeek smoke 明确退出 2，未产生计费请求。正式在线评测和托管 CI 的执行状态见 [20 项验收](ACCEPTANCE_REPORT.md)。Windows + Docker Desktop 是本次完整复验环境，Linux UID 兼容性另有专项容器测试。


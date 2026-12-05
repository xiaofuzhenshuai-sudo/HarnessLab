# 工作台、CLI 与实验设计

2026-12-05 在 Windows、Node 26.13.1 的独立临时目录实际运行前端探测。通过 npm 安装 Vue 3.5.47、Vite 7.3.8、@vitejs/plugin-vue 6 和 @playwright/test 1.65.2。构建一个真实 Vue 单文件组件，Vite 报告 10 个模块、1.02 秒，Playwright headless 启动本机 Edge 并取得版本 158.0.4370.61。临时构建不计入产品验收。项目精确版本由根 lockfile 固定。

## 接口验收协议

CLI 与 Vue 共用 /api/v1。通过 POST /tasks 选 fixture 或上传文件，再通过 POST /tasks/:id/runs 提交，记录 id。等待真实终态，将 run detail 的 validator 结果、产物列表及下载 hash 与 Trace 的同 run ID、单调 seq 核对。浏览器刷新或 SSE 重连以持久化序号续传。CLI 对失败终态使用非零退出码。后续 Playwright 使用隔离数据目录和本地 HTTP，不提供替代 API。

## 对照实验

运行一对配置时冻结 case、输入哈希、环境和配置，记录每个样本。按 case 与重复次序轮换 A/B 顺序，减少顺序偏差。缺失 usage 与 price 保留空值。Docker 构建、人工审批和付费在线模式单独记录。E1 至 E4 每组仅改变策略字段。E5 在隔离数据目录使用子进程故障注入。E6 对合成请求仅比较判定，禁用策略的一侧绝不会执行工具。评测中心与 CLI 只向同一服务提交真实任务。

官方依据见 [Vue Quick Start](https://vuejs.org/guide/quick-start.html)、[Vite Guide](https://vite.dev/guide/) 和 [Playwright Browsers](https://playwright.dev/docs/browsers)。

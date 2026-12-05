# ADR 0001　运行时与本地存储

日期 2026-12-05。环境为 Windows x64、PowerShell、Node v26.13.1、npm 11.20.0、Python 3.13.13、Docker Desktop 4.101.0 / Linux Engine 29.10.1。生产依赖以 package-lock.json 为准。探测期间 npm view 返回 @earendil-works/pi-agent-core 1.8.0，声明 Node >=22.19，与 pi-ai 和 pi-schema 1.8.0 配套。官方 MCP v1 SDK 为 1.32.2。选择 agent-core 以显式控制工具集合。实际调用证据以同目录专项记录为准。

## 本地存储

运行 node scripts/smoke/sqlite.mjs 得到 {"sqlite":"3.54.1","wal":true,"foreignKeys":true,"commitVisibility":true}。两个连接分别读取同一个临时文件，已验证未提交事件不可见、commit 后可见、无效外键被拒绝。在本地受信任 API 中使用 node:sqlite，无需单独编译 native addon。保持事务短小，事务期间不等待模型、用户或 MCP。

## 在线与授权

环境检查只执行 Test-Path Env:DEEPSEEK_API_KEY，返回 False。没有发出计费请求。官方工具调用示例采用 deepseek-flash 及 thinking.type=disabled。项目仅对实际发起并回收工具结果的在线 run 作能力验收。模型价格由操作者配置。

## 核对入口

[Pi 上游](https://github.com/earendil-works/pi) · [MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk) · [Node SQLite](https://nodejs.org/api/sqlite.html) · [DeepSeek Tool Calls](https://api-docs.deepseek.com/guides/tool_calls/) · [Thinking mode](https://api-docs.deepseek.com/guides/thinking_mode/) · [Agent Skills](https://agentskills.io/specification) · [Docker 安全](https://docs.docker.com/engine/security/)


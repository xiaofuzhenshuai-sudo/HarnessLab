# MCP 与执行器可行性记录

2026-12-05，Windows PowerShell，Docker Desktop 4.101.0 / engine 29.10.1，Linux amd64。npm 发布的 @modelcontextprotocol/sdk 1.32.2 为 MIT，客户端和服务端共用该版本。独立探针通过官方 stdio transport 完成握手和工具发现，以 Hello 调用 length 返回 5，拒绝 number 参数，终止子进程后 list 抛错。

复验命令为 `node scripts/smoke/mcp-spike.mjs`。首次迁移目录后 npm 安装尚未结束，直接启动出现 ERR_MODULE_NOT_FOUND，通过 data/mcp-spike 独立安装同版本重试通过。

Docker 探针使用预置 python:3.13-slim，镜像摘要 sha256:168d3a5d10f2152f8e8d77b6843ac82c22a846cfefeef7afdf9aa630404e82a7。以 uid/gid 65534 运行 scripts/smoke/docker-boundary.py，输入挂载只读、输出目录可写，drop ALL、网络 none、只读根文件系统、0.5 CPU、128m、32 pids、8m tmpfs、no-new-privileges。实测标准输出为 `{"readonly_input": true, "only_loopback": true, "uid": 65534, "result": "checked"}`，宿主产物 result 内容 checked，按指定名称查询无残留容器。

宿主 API 和 MCP server 属于可信控制平面，仅注册五种业务工具，按运行固定路径派生挂载，永不把 daemon socket 挂载到执行容器。无 Docker 时业务动作与验证均失败关闭。

[Docker 安全](https://docs.docker.com/engine/security/) · [资源约束](https://docs.docker.com/engine/containers/resource_constraints/) · [官方 MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk)


# 构建与测试流水线

仓库的 Actions 工作流位于 `.github/workflows/ci.yml`。Ubuntu job 使用 Node 24、Docker Linux 和 Chromium，离线模式无需密钥；运行 `npm ci`、fixture SHA-256 校验、TypeScript/Vite 构建、构建并测试 runner、MCP 与 Docker 探针、Vitest 和 Playwright。工作流仅有仓库内容读取权限。

从新 clone 的仓库根目录复验：

```sh
npm ci
node scripts/verify/fixtures.mjs
npm run build
docker build --target runner -t harnesslab-runner:local runner-python
docker build --target test -t harnesslab-runner-tests:local runner-python
docker run --rm --network none --read-only --tmpfs /tmp:rw,nosuid,noexec,size=32m --cap-drop ALL --security-opt no-new-privileges --pids-limit 32 --memory 192m harnesslab-runner-tests:local
node scripts/smoke/mcp-spike.mjs
npx tsx scripts/smoke/docker-security.ts
npx tsx scripts/smoke/linux-permissions.ts
npm test
npx playwright install chromium
npm run test:e2e
```

Linux CI 使用 `playwright install --with-deps chromium` 同时安装浏览器系统依赖。Windows 配置可使用本机 Edge。业务探针和 CI 应先构建镜像。数据、Docker 临时镜像与浏览器缓存均在受控测试环境生成。CI 的时间和模型消耗不包括任何收费评测。

本机验证平台是 Windows PowerShell + Docker Desktop 的 Linux 容器。业务与边界执行记录见 [工作区探针](evidence/workspace.log) 和 [Docker 隔离探针](evidence/docker-security.log)。Docker 原生 Linux 文件系统另行验证了 POSIX 权限。UID 65534 写入专属 stage，宿主侧 UID 1000 成功原子发布产物。[Linux 权限记录](evidence/linux-permissions.log)

2026-12-11，提交 `27bc459` 在 GitHub 托管 Ubuntu 24.04 runner 上完成整个工作流。构建、MCP、Docker 隔离及 Linux 权限探针通过，112 项 Vitest、25 项 pytest、1 项 Playwright 通过。[托管运行](https://github.com/xiaofuzhenshuai-sudo/HarnessLab/actions/runs/48755638643)


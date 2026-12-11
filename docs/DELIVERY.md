# 本地交付记录

交付日期为 2026-12-06。项目位置为 D:\study\agent-learning\HarnessLab。应用、部署与测试源码的干净复验基线为 `ad86a36f3c6b5fa37bf39df494332973dacb201a`。签收证据归档在同一仓库的本地标签 `harnesslab-local-v1`。以下命令输出包含最终报告的完整交付 commit。

```powershell
git rev-parse "harnesslab-local-v1^{commit}"
git status --short
```

## 启动和复现

1. 在仓库根目录执行 `npm ci`、`docker compose --profile build build runner`、`npm run build`、`npm run doctor`。
2. 运行 `npm run dev`。默认地址为 http://127.0.0.1:4317 。交付演示实例使用 http://127.0.0.1:4327 ，其数据库和已验证产物保存在 data/showcase。要在关机后打开这批记录，在 PowerShell 中设置 `$env:PORT='4327'` 与 `$env:DATA_DIR='data/showcase'` 后启动。
3. 在工作台选择 offline、sales-basic 并启动。在运行详情中展开工具事件，下载 summary.json 和 report.docx。选择 review-conflict 可以检查文档核对结果；选择 combined-basic 可以查看七份产物的清单。
4. 在评测中心选择一个 case、两个离线配置和一次重复。查看各组实际样本及导出结果。交付演示实例中已有实验 9579356c-842e-489d-a614-c1924ce9e5a6。
5. 执行 `npm test`、`npm run test:e2e`。单独运行 `npm run test:recovery` 会在临时目录杀掉测试实例然后重启。Python 容器测试和网络隔离探针命令见 [CI 说明](CI.md)。
6. 要复跑整套样本与 E1–E6，分别运行 `npx tsx scripts/verify/cases.ts`（需启动 API）和 `npx tsx scripts/experiments/run.ts`（脚本启动独立测试实例）。模型实验价格/授权与配置见 [部署](DEPLOYMENT.md)。

## 交付入口

|资料|位置|
|---|---|
|需求、源码和依赖|仓库根目录项目书、apps、packages、services、runner-python、benchmarks、skills、package-lock.json|
|实现状态、20 项验收和测试结果|[实施清单](IMPLEMENTATION_PLAN.md) · [验收报告](ACCEPTANCE_REPORT.md) · [测试报告](TEST_REPORT.md)|
|运行链路、状态机与信任边界|[运行架构](architecture/runtime.md) · [MCP 与 runner](architecture/workspace.md) · [选型 ADR](adr/0001-runtime-selection.md)|
|原始实验与失败样本|[实验报告](experiments/REPORT.md) · [逐样本 JSONL](experiments/attempts.jsonl) · [CSV](experiments/attempts.csv)|
|部署、接口与运维|[安装部署](DEPLOYMENT.md) · [API](api/README.md) · [数据保留](RETENTION.md)|
|源码学习|[八单元](learning/README.md) · [独立练习答案](learning/ANSWERS.md) · [面试追问](learning/INTERVIEW.md) · [可复核工程证据](learning/RESUME_EVIDENCE.md)|

## 尚待外部条件

- A03、A14、A15 的在线部分需要在本机设置 DEEPSEEK_API_KEY。正式多组评测还需明确费用授权。默认三项、四 case、每臂三次的计划为 72 runs。可先运行只展示计划的 `npx tsx scripts/experiments/online.ts`。
- P1（远程 MCP、跨会话记忆、多模型能力对照和高级回放）未纳入本次实现。数据保留、隐私和恢复边界见对应文档。独立业务验证覆盖已声明的结构、来源和统计规则；开放域语言质量需要另行评价。

## 公开发布

2026-12-11 发布源码和原始交付标签 `harnesslab-local-v1`。提交 `27bc459` 修正了托管 Linux 的产物篡改测试，托管 CI 随后通过，A20 完成验收。[公开仓库](https://github.com/xiaofuzhenshuai-sudo/HarnessLab) · [托管运行](https://github.com/xiaofuzhenshuai-sudo/HarnessLab/actions/runs/48755638643)


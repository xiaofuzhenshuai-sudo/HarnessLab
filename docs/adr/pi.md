# ADR 0002　Pi 接入、Skill 快照与请求预算

2026-12-05 于 Windows x64，Node v26.13.1、npm 11.20.0。M0 在业务适配层之前运行。重现命令如下。

```powershell
npm view @earendil-works/pi-agent-core@1.8.0 exports engines license dependencies --json
npm view @earendil-works/pi-ai@1.8.0 exports engines license --json
node scripts/smoke/pi.mjs
npx tsx scripts/smoke/deepseek.ts
```

**依赖。** 两个包均为 MIT，根导出均提供 ESM 和类型。core 的 dependencies 将 pi-ai、pi-schema 固定为 1.8.0，engines 要求 Node >=22.19.0。采用公开的 `runAgentLoopContinue` 与受等待的事件监听器；没有初始化 Pi CLI、编码代理或扩展发现。所有可执行工具从本 run 冻结的声明构造，统一进入 `hooks.invoke`。工具批次顺序执行。

**探测与修正。** 初次 npm pack 因 ECONNRESET 失败，从相同 npm 官方 tarball 取回并检查类型，最终成功通过锁文件安装。首次尝试复用一份数组做两次 continue 时，遇到 “Cannot continue from message role: assistant”。实测 SDK 会给传入数组追加消息。探针改为从完整 toolResult 边界复制数组，成功恢复。开发期首次 checkpoint 测试发现可执行工具闭包不可结构化克隆，改用 `toToolDeclaration` 保存 JSON 声明。

**实际离线结果。** 探针使用 Pi 官方 faux transport，两个模型工具调用分别测量 UTF-8 字节长度，得到 6 和 3，调用 ID 为 first、second。共 3 个请求、2 对 tool_execution_start/end，终止后传入已完成的工具结果并继续，得到 stop；另传已取消的 signal 得到 aborted。faux 的 usage 是合成计量。平台另行统计估算值，线上实际用量仅采纳 provider 返回的非空 usage。

**线上协议。** 官方样例的模型为 deepseek-flash，默认发送 thinking.type=disabled。启用 thinking 时，Pi 原生 assistant 消息的必要续传字段保留在受信任的历史中，事件面只显示 text 区块和计量。回环 HTTP/SSE 服务验证请求体、同一 tool_call_id 对应工具结果、thinking 续传、超时与重试计数。本机真实 DeepSeek smoke 输出 `BLOCKED DeepSeek smoke requires DEEPSEEK_API_KEY`。两种验证证据分别记录。[官方工具调用](https://api-docs.deepseek.com/guides/tool_calls/) · [Thinking](https://api-docs.deepseek.com/guides/thinking_mode/) · [Pi 源码](https://github.com/earendil-works/pi)

**请求控制。** `packages/runtime/provider.ts` 在每次尝试前计算历史、工具声明及剩余总预算，预留输出空间。网络错误先分型，SDK 自动重试设为零，由平台执行有界重试并遵守 Retry-After。输出不足、时间超限、模型调用数耗尽等情况安全退出。无精确 tokenizer 时用 UTF-8 字节数/3 的上取整估算。它受语言、序列化和模型分词影响，线上误差可能导致拒绝请求或计量差异。

**上下文。** 采用确定性事务摘要。完整历史不变，传输视图保留用户目标、系统约束、激活 Skill、近期工具事务，旧工具观测转为有限摘要。相比额外模型摘要，这种方式可复现且无额外计费，但会丢失较早细节。full 与 managed 使用相同硬上限，不能安全缩小时报告 CONTEXT_LIMIT。

**Skill。** 使用显式根目录读取 UTF-8、严格 YAML 和白名单资源，版本哈希覆盖原始正文与资源。运行快照是纯数据，后续 rescan 不影响历史 run。为实现可重复的文本注入，此版本只接受文字 references/assets，有大小与深度限制。正文和目录中 scripts 均无执行权限。[Agent Skills 规范](https://agentskills.io/specification)

专项复测用 `npx vitest run tests/unit/context.test.ts tests/unit/skills.test.ts tests/integration/runtime.test.ts tests/integration/provider.test.ts`。
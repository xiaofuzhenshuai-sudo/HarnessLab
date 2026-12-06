# A03 与 A19 的独立复测

2026-12-06，Windows x64，Node v26.13.1。探测进程中的 DEEPSEEK_API_KEY 未设置。使用 node:child_process.spawnSync 再创建显式移除该变量的进程，运行 `node --import tsx scripts/smoke/deepseek.ts`。stdout 为空，stderr 和退出状态如下。

```text
BLOCKED DeepSeek smoke requires DEEPSEEK_API_KEY
exitCode=2
```

本次没有连接真实 DeepSeek。实际模型工具往返及收费实验继续标为 BLOCKED。

```powershell
npx vitest run tests/security/private-provider.test.ts
```

最后一次运行的 Vitest 输出如下。

```text
Test Files  1 passed (1)
     Tests  1 passed (1)
  Start at  17:34:27
  Duration  8.79s (transform 52ms, setup 0ms, import 129ms, tests 8.47s, environment 0ms)
```

测试使用临时 API 进程和临时数据根目录，为该进程生成随机合成凭据。固定于 loopback 的 HTTP/SSE 协议端点收到两次请求，第二次收到原调用要求的私有续传块。真实 MCP 服务完成 list_inputs；测试预加载探针在至少两个实际 SDK 子进程内记录布尔值，确认它们未收到 API 密钥变量和父进程的私有标记。测试探针不打印变量值。

本案例有意只列出输入而未生成业务产物，运行进入 FAILED，符合验证器契约。断言覆盖 health、profiles、MCP 服务与工具、run 详情、events、checkpoints、导出摘要、JSONL、SSE。公开返回及存储事件均未出现合成凭据或私有块。至少两个真实检查点以 sealed-v1 AES-GCM 格式存储，使用本地会话密钥解密可恢复续传块。测试结束后清理临时目录。
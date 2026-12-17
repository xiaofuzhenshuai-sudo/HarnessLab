# HarnessLab

A local-first agent workbench for controlled execution, debugging and evaluation. A Vue client and CLI share a Fastify API. The official Pi agent loop calls a permission gateway, frozen skills and a stdio MCP service. Fixed actions run in restricted Docker containers. Independent validators check the actual CSV, JSON, Markdown and DOCX artifacts.

**What happens if a tool publishes a file and the worker dies before it records the result?** The [two-crash demo](docs/experiments/RECOVERY.md) stops a dedicated API process during approval, then again after publishing a file. The same approval retains its deadline. The next worker checks the receipt and file bytes before reusing the output. Missing or inconsistent evidence halts automatic recovery. See the [recorded events](docs/evidence/recovery.json) and [corresponding screenshot](docs/screenshots/recovery.png).

From the repository root, install Node 22.19+ and Docker with Linux container support, then run:

```sh
npm ci
docker compose --profile build build runner
npm run build
npm run doctor
npm run demo:recovery -- --inspect
npm run dev
```

The demo prints a temporary local URL. Press Enter to clean up after inspecting the trace. For unattended use, run `npm run demo:recovery` without the extra flags.

After `npm run dev`, open http://127.0.0.1:4317 and choose an offline profile or run `npm run harness -- run --case sales-basic --profile offline` in a second terminal. The offline transport uses deterministic responses. The SDK, database, MCP transport, validators and containers execute locally. Live DeepSeek requires DEEPSEEK_API_KEY. Paid experiments require explicit authorization. See [acceptance](docs/ACCEPTANCE_REPORT.md), [experiments](docs/experiments/REPORT.md) and [deployment](docs/DEPLOYMENT.md) for the measured scope and limitations.


import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { sha } from '../../packages/security/index.ts';
import { fresh, start, until } from './process.ts';

type Event = { seq: number; timestamp: string; type: string; payload: Record<string, any> };
type Approval = { id: string; state: string; argsHash: string; expiresAt: number; callId: string; target: string };
type Artifact = { id: string; name: string; size: number; sha256: string };

async function waitForCrash(exit: Promise<unknown>) {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      exit,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('Expected the API to die after the write')), 45000);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// The demo and CI run the same assertions. Only the model and operator are scripted.
export async function runRecovery(
  log: (message: string) => void = () => {},
  inspect?: (url: string) => Promise<void>
) {
  const slot = await fresh();
  let server: Awaited<ReturnType<typeof start>> | undefined;
  const started = Date.now();
  try {
    server = await start(slot);
    const profile = await server.call('/profiles', {
      name: 'Recovery demo',
      config: { provider: 'offline', adapter: 'pi', approveWrites: true, maxRepairs: 0 }
    });
    const task = await server.call('/tasks', { caseId: 'review-basic' });
    const run = await server.call('/tasks/' + task.id + '/runs', { profileId: profile.id });
    const path = '/runs/' + run.id;
    const current = () => server!.call(path);
    const pending = async (): Promise<Approval> => {
      await until(current, (r) => r.status === 'WAITING_APPROVAL', 45000);
      const rows: Approval[] = await server!.call(path + '/approvals');
      const matches = rows.filter((a) => a.state === 'pending');
      assert.equal(matches.length, 1);
      return matches[0];
    };
    const decide = (a: Approval, argsHash = a.argsHash) =>
      server!.call('/approvals/' + a.id + '/decision', { decision: 'approve', argsHash });
    const resume = async () => {
      await until(current, (r) => r.status === 'INTERRUPTED', 20000);
      await server!.call(path + '/resume', {});
    };

    const first = await pending();
    assert.equal(first.target, 'action_items.json');
    log('1/4  等待写入 ' + first.target + ' 的审批，强制终止独立 API 进程');
    await server.stop('SIGKILL');
    server = await start(slot, { HARNESS_TEST_CRASH: 'after-effect' });
    await resume();
    const restored = await pending();
    assert.deepEqual(restored, first, 'Restart must preserve the original approval, arguments and expiry');
    await assert.rejects(decide(first, '0'.repeat(64)), /409 .*APPROVAL_CONFLICT/);
    log('2/4  原审批和有效期保持不变，错误参数被拒绝。批准后在写入完成、结果登记前再次强制终止');
    await decide(restored);
    await waitForCrash(server.exit);
    const before = sha(await readFile(join(slot.dir, 'runs', run.id, 'artifacts', first.target)));

    server = await start(slot);
    await resume();
    const second = await pending();
    assert.equal(second.target, 'report.md');
    assert.notEqual(second.id, first.id);
    // A different approval is active, so this checks the original ID, not just the run state.
    await assert.rejects(decide(first), /409 .*APPROVAL_CONFLICT/);
    log('3/4  首次写入已对账，重复审批被拒绝。批准第二份文件 ' + second.target);
    await decide(second);
    const final = await until(
      current,
      (r) => ['SUCCEEDED', 'FAILED', 'NEEDS_RECONCILIATION', 'BUDGET_EXCEEDED'].includes(r.status),
      60000
    );
    assert.equal(final.status, 'SUCCEEDED', final.errorCode);
    assert.equal(final.validation?.passed, true);
    const approvals: Approval[] = await server.call(path + '/approvals');
    assert.deepEqual(
      approvals.map((a) => a.state),
      ['consumed', 'consumed']
    );
    const artifacts: Artifact[] = await server.call(path + '/artifacts');
    assert.deepEqual(
      artifacts.map((a) => a.name),
      [first.target, second.target]
    );
    for (const a of artifacts) {
      const response: Response = await fetch(server.base + '/artifacts/' + a.id + '/download', {
        signal: AbortSignal.timeout(10000)
      });
      assert.equal(response.status, 200);
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.equal(bytes.length, a.size);
      assert.equal(sha(bytes), a.sha256);
      if (a.name === first.target) assert.equal(a.sha256, before);
    }
    const events: Event[] = await server.call(path + '/events?limit=1000');
    const timeline = events.filter(
      ({ type, payload: p }) =>
        type.startsWith('approval.') ||
        (type === 'run.state' && ['INTERRUPTED', 'RECOVERING', 'SUCCEEDED'].includes(p.status)) ||
        (['tool.start', 'tool.end'].includes(type) && p.name === 'mcp__workspace__run_report_action')
    );
    const count = (type: string, test: (p: Event['payload']) => boolean) =>
      timeline.filter((e) => e.type === type && test(e.payload)).length;
    const interruptions = count('run.state', (p) => p.status === 'INTERRUPTED');
    const restoredCount = count('approval.restored', (p) => p.id === first.id);
    const writes = count('tool.start', () => true);
    const reconciled = count('tool.end', (p) => p.callId === first.callId && p.result?.reconciled === true);
    assert.deepEqual([interruptions, restoredCount, writes, reconciled], [2, 1, 2, 1]);
    for (const a of approvals) {
      for (const type of ['approval.created', 'approval.resolved', 'approval.consumed']) {
        assert.equal(
          count(type, (p) => p.id === a.id),
          1,
          type
        );
      }
      assert.equal(
        count('tool.start', (p) => p.callId === a.callId),
        1
      );
    }
    log('4/4  两次中断后验证通过。两个写操作各派发一次，两份下载文件的 SHA-256 均一致');
    const elapsedMs = Date.now() - started;
    if (inspect) await inspect(new URL('/#/run/' + run.id, server.base).href);
    return {
      caseId: 'review-basic',
      runId: run.id,
      provider: final.config.provider,
      adapter: final.config.adapter,
      runnerImageId: final.config.runnerImageId,
      dependencyHash: final.config.dependencyHash,
      elapsedMs,
      status: final.status,
      validationPassed: final.validation.passed,
      interruptions,
      restoredCount,
      writes,
      reconciled,
      firstFileSha256BeforeResume: before,
      artifacts: artifacts.map(({ name, size, sha256 }) => ({ name, size, sha256 })),
      timeline: timeline.map(({ seq, timestamp, type, payload }) => ({ seq, timestamp, type, payload }))
    };
  } finally {
    await server?.stop();
    await rm(slot.dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const json = process.argv.includes('--json');
  const inspect = process.argv.includes('--inspect');
  if (inspect && (json || !process.stdin.isTTY))
    throw Error('--inspect requires an interactive terminal without --json');
  const result = await runRecovery(
    json ? undefined : console.log,
    inspect
      ? async (url) => {
          const readline = createInterface({ input: process.stdin, output: process.stdout });
          try {
            console.log('在浏览器查看本次运行 ' + url);
            await readline.question('按 Enter 停止临时服务并清理该任务的文件。');
          } finally {
            readline.close();
          }
        }
      : undefined
  );
  console.log(
    json
      ? JSON.stringify(result, null, 2)
      : result.status + ' · ' + result.runId + ' · ' + result.elapsedMs + ' ms'
  );
}

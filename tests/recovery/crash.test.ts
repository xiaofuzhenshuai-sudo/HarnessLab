import { it, expect } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { sha } from '../../packages/security/index.ts';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { launch } from '../helpers/service.ts';
it.each(['after-intent', 'after-effect', 'after-checkpoint', 'unknown-dispatch', 'corrupt-receipt'])(
  'real process death and restart at %s',
  async (fault) => {
    const point = fault === 'corrupt-receipt' ? 'after-effect' : fault;
    const dir = mkdtempSync(join(tmpdir(), 'hl-recovery-'));
    const first = await launch(
      dir,
      point,
      fault === 'after-effect' ? { HARNESS_TEST_MODEL_TIMEOUT_ONCE: '1', HARNESS_TEST_MCP_DROP_ONCE: '1' } : {}
    );
    let next: Awaited<ReturnType<typeof launch>> | undefined;
    try {
      const task = await first.call('/tasks', { caseId: 'combined-basic' });
      const run = await first.call('/tasks/' + task.id + '/runs', { profileId: 'offline' });
      await first.exited;
      const db = new DatabaseSync(join(dir, 'harness.sqlite'));
      const before = db
        .prepare(
          "SELECT effect,status FROM tool_invocations WHERE runId=? AND name='mcp__workspace__run_report_action' ORDER BY rowid LIMIT 1"
        )
        .get(run.id);
      db.close();
      const outfile = join(dir, 'runs', run.id, 'artifacts', 'cleaned.csv');
      const prior = existsSync(outfile) ? readFileSync(outfile) : null;
      if (fault === 'corrupt-receipt') {
        expect(before?.status).toBe('started');
        expect(prior).toBeTruthy();
        const receipt = join(dir, 'runs', run.id, 'work', 'receipts', sha(String(before!.effect)) + '.json');
        writeFileSync(receipt, '!', { flag: 'r+' });
      }
      next = await launch(dir);
      await next.status(run.id, ['INTERRUPTED']);
      if (fault === 'unknown-dispatch' || fault === 'corrupt-receipt') {
        await expect(next.call('/runs/' + run.id + '/resume', {})).rejects.toThrow('EFFECT_UNKNOWN');
        expect((await next.call('/runs/' + run.id)).status).toBe('NEEDS_RECONCILIATION');
        if (fault === 'corrupt-receipt') expect(readFileSync(outfile)).toEqual(prior);
        else expect(existsSync(outfile)).toBe(false);
        return;
      }
      await next.call('/runs/' + run.id + '/resume', {});
      const final = await next.status(run.id, ['FAILED', 'SUCCEEDED', 'NEEDS_RECONCILIATION']);
      expect(final.validation?.passed, JSON.stringify(final)).toBe(true);
      const db2 = new DatabaseSync(join(dir, 'harness.sqlite'));
      try {
        const rows = db2
          .prepare(
            "SELECT effect,status FROM tool_invocations WHERE runId=? AND name='mcp__workspace__run_report_action'"
          )
          .all(run.id);
        expect(rows).toHaveLength(7);
        expect(rows.every((r) => r.status === 'done')).toBe(true);
        if (before) expect(rows.some((r) => r.effect === before.effect)).toBe(true);
      } finally {
        db2.close();
      }
      if (fault === 'after-effect') {
        expect(prior).toBeTruthy();
        expect(readFileSync(outfile)).toEqual(prior);
        const events = await next.call('/runs/' + run.id + '/events?limit=1000');
        expect(events.filter((e: any) => e.type === 'fault.injected')).toHaveLength(1);
        expect(events.filter((e: any) => e.type === 'mcp.reconnect')).toHaveLength(1);
        expect(events.some((e: any) => e.type === 'tool.end' && e.payload.result?.reconciled)).toBe(true);
      }
      expect((await next.call('/runs/' + run.id + '/artifacts')).length).toBe(7);
    } finally {
      await next?.stop();
      await first.stop();
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
    }
  },
  150000
);

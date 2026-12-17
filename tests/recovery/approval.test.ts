import { expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { launch } from '../helpers/service.ts';
import { runRecovery } from '../../scripts/experiments/recovery.ts';

it('restores a pending approval and reconciles a published write across two process deaths', async () => {
  const result = await runRecovery();
  expect(result).toMatchObject({
    provider: 'offline',
    adapter: 'pi',
    status: 'SUCCEEDED',
    interruptions: 2,
    restoredCount: 1,
    writes: 2,
    reconciled: 1
  });
}, 200000);

it.each(['valid', 'expired'])(
  'replays the original decision after transaction rollback (%s)',
  async (mode) => {
    const dir = await mkdtemp(join(tmpdir(), 'hl-decision-'));
    let api = await launch(dir, 'approved-before-dispatch');
    try {
      const profile = await api.call('/profiles', {
        name: 'approval crash',
        config: { approveWrites: true, maxRepairs: 0 }
      });
      const task = await api.call('/tasks', { caseId: 'review-basic' });
      const run = await api.call('/tasks/' + task.id + '/runs', { profileId: profile.id });
      const path = '/runs/' + run.id;
      await api.status(run.id, ['WAITING_APPROVAL']);
      const [first] = await api.call(path + '/approvals');
      await api.call('/approvals/' + first.id + '/decision', { argsHash: first.argsHash, decision: 'approve' });
      await api.exited;

      const db = new DatabaseSync(join(dir, 'harness.sqlite'));
      try {
        expect(
          db
            .prepare(
              `SELECT a.state,t.status FROM approvals a JOIN tool_invocations t
        ON t.id=a.invocationId WHERE a.id=?`
            )
            .get(first.id)
        ).toMatchObject({ state: 'approve', status: 'intent' });
        // Simulate the deadline passing while the service is down.
        if (mode === 'expired') db.prepare('UPDATE approvals SET expiresAt=0 WHERE id=?').run(first.id);
      } finally {
        db.close();
      }

      api = await launch(dir);
      await api.status(run.id, ['INTERRUPTED']);
      await api.call(path + '/resume', {});
      const next = await api.status(run.id, ['WAITING_APPROVAL', 'FAILED']);
      const rows = await api.call(path + '/approvals');
      expect(rows[0]).toMatchObject({ id: first.id, state: mode === 'valid' ? 'consumed' : 'expired' });
      expect(rows.filter((a: any) => a.callId === first.callId)).toHaveLength(1);
      const events = await api.call(path + '/events?limit=1000');
      const starts = events.filter((e: any) => e.type === 'tool.start' && e.payload.callId === first.callId);
      expect(starts).toHaveLength(mode === 'valid' ? 1 : 0);
      if (mode === 'valid') expect(next.status).toBe('WAITING_APPROVAL');
      if (next.status === 'WAITING_APPROVAL') {
        expect(rows[1].target).toBe('report.md');
        await api.call(path + '/cancel', {});
        await api.status(run.id, ['CANCELLED']);
      }
    } finally {
      await api.stop();
      await rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
    }
  },
  120000
);

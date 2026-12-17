import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { Store, id, now, json, parse } from './db.ts';
import { digest, scrub, checkTool, Fault } from '../../../packages/security/index.ts';
import { writeTarget, reconcileWrite } from './writes.ts';
import { faultPoint, transition } from './lifecycle.ts';
import type { Call } from '../../../packages/runtime/types.ts';
import type { SkillSession } from '../../../packages/skills/index.ts';
import type { connectWorkspace } from '../../../packages/mcp-gateway/index.ts';
import type { Profile } from './config.ts';

export class Gateway {
  constructor(
    private db: Store,
    private key: string,
    private dir: string,
    private owner: string,
    private cfg: Profile,
    private mcp: Awaited<ReturnType<typeof connectWorkspace>>,
    private skills: SkillSession,
    private reconnect: () => Promise<Awaited<ReturnType<typeof connectWorkspace>>>
  ) {}
  fence() {
    const r = this.db.run(this.key);
    if (r.owner !== this.owner || r.lease < Date.now()) throw new Fault('LEASE_LOST', 409);
  }
  evt(type: string, details: unknown) {
    this.fence();
    this.db.event(this.key, type, details);
  }
  private async approval(invocation: string, argsHash: string, required: boolean, signal: AbortSignal) {
    const { db, key, owner } = this;
    const approvalId: string | undefined = db.tx(() => {
      this.fence();
      const prior = db.one('SELECT * FROM approvals WHERE invocationId=? ORDER BY rowid DESC LIMIT 1', invocation);
      if (!prior && !required) return;
      if (prior && (prior.runId !== key || prior.argsHash !== argsHash)) throw new Fault('APPROVAL_CONFLICT', 409);

      const aid = prior?.id ?? id();
      const expiresAt = prior?.expiresAt ?? Date.now() + 120000;
      if (!prior) {
        db.set(
          'INSERT INTO approvals VALUES(?,?,?,?,?,?,?)',
          aid,
          key,
          invocation,
          argsHash,
          'pending',
          expiresAt,
          null
        );
      }
      if (!prior || (prior.state === 'pending' && expiresAt > Date.now())) {
        this.evt(prior ? 'approval.restored' : 'approval.created', {
          id: aid,
          argsHash,
          invocation,
          expiresAt,
          ...writeTarget(argsHash)
        });
        transition(db, key, 'WAITING_APPROVAL', null, owner);
      }
      return aid;
    });
    if (!approvalId) return;

    for (;;) {
      signal.throwIfAborted();
      this.fence();
      const a = db.one('SELECT state,expiresAt FROM approvals WHERE id=?', approvalId);
      if (a.state !== 'pending' || a.expiresAt <= Date.now()) {
        if (a.state === 'approve' && a.expiresAt > Date.now()) return approvalId;
        db.tx(() => {
          this.fence();
          db.set(
            "UPDATE approvals SET state='expired' WHERE id=? AND state IN ('pending','approve') AND expiresAt<=?",
            approvalId,
            Date.now()
          );
          if (db.run(key).status === 'WAITING_APPROVAL') transition(db, key, 'RUNNING', null, owner);
        });
        throw new Fault('APPROVAL_DENIED', 403);
      }
      await wait(100, undefined, { signal });
    }
  }
  async invoke(call: Call, signal: AbortSignal): Promise<unknown> {
    const db = this.db,
      key = this.key,
      hash = digest(call.args),
      started = Date.now(),
      common = { callId: call.id, name: call.name, argsHash: hash, schemaHash: this.mcp.schemaHash };
    this.evt('tool.proposed', { ...common, args: call.args });
    try {
      checkTool(this.cfg.allowlist, call.name, call.args);
    } catch (e) {
      this.evt('tool.denied', common);
      throw e;
    }
    const write = call.name === 'mcp__workspace__run_report_action';
    const target = write ? writeTarget(hash) : undefined;
    if (write && !target) throw new Fault('INVALID_WRITE_ACTION', 422);
    let inv = db.one('SELECT * FROM tool_invocations WHERE runId=? AND callId=?', key, call.id);
    if (inv && (inv.argsHash !== hash || inv.name !== call.name)) throw new Fault('CALL_ID_CONFLICT', 409);
    if (inv?.status === 'done') {
      this.evt('tool.reused', common);
      return parse(inv.result);
    }
    if (inv?.status === 'error') throw new Fault('PREVIOUS_TOOL_ERROR', 422);
    if (!inv) {
      const uuid = id();
      db.tx(() => {
        this.fence();
        db.set(
          'INSERT INTO tool_invocations VALUES(?,?,?,?,?,?,?,?,?)',
          uuid,
          key,
          call.id,
          call.name,
          hash,
          key + '-' + uuid,
          'intent',
          null,
          now()
        );
        this.evt('tool.allowed', common);
      });
      inv = db.one('SELECT * FROM tool_invocations WHERE id=?', uuid);
    }
    const finish = (result: unknown) => {
      db.tx(() => {
        this.fence();
        db.set("UPDATE tool_invocations SET status='done',result=? WHERE id=?", json(result ?? null), inv.id);
        this.evt('tool.end', { ...common, durationMs: Date.now() - started, result });
      });
      return result;
    };
    if (write && inv.status === 'started') {
      const receipt = await reconcileWrite(this.dir, inv);
      if (!receipt) {
        db.tx(() => transition(db, key, 'NEEDS_RECONCILIATION', 'EFFECT_UNKNOWN', this.owner));
        throw new Fault('EFFECT_UNKNOWN', 409);
      }
      return finish({ artifacts: receipt, reconciled: true });
    }
    try {
      let approvalId: string | undefined;
      if (target) {
        faultPoint('after-intent');
        const required = this.cfg.approveWrites || existsSync(join(this.dir, 'artifacts', target.target));
        approvalId = await this.approval(inv.id, hash, required, signal);
      }
      const dispatched = db.tx(() => {
        this.fence();
        signal.throwIfAborted();
        // Either both changes commit, or the same decision remains available after restart.
        if (approvalId) {
          const consumed = db.set(
            `UPDATE approvals SET state='consumed'
            WHERE id=? AND runId=? AND invocationId=? AND argsHash=? AND state='approve' AND expiresAt>?`,
            approvalId,
            key,
            inv.id,
            hash,
            Date.now()
          );
          if (!consumed.changes) {
            // The deadline may have passed while waiting for the SQLite write lock.
            db.set(
              "UPDATE approvals SET state='expired' WHERE id=? AND state='approve' AND expiresAt<=?",
              approvalId,
              Date.now()
            );
            if (db.run(key).status === 'WAITING_APPROVAL') transition(db, key, 'RUNNING', null, this.owner);
            return false;
          }
          faultPoint('approved-before-dispatch');
          if (db.run(key).status === 'WAITING_APPROVAL') transition(db, key, 'RUNNING', null, this.owner);
          this.evt('approval.consumed', { id: approvalId, invocation: inv.id, ...target, ...common });
        }
        db.set("UPDATE tool_invocations SET status='started' WHERE id=?", inv.id);
        this.evt('tool.start', {
          ...common,
          ...target,
          serverId: call.name.startsWith('mcp__') ? 'workspace' : null
        });
        return true;
      });
      if (!dispatched) throw new Fault('APPROVAL_CONFLICT', 409);
      if (write) faultPoint('unknown-dispatch');
      let result: unknown;
      if (call.name === 'read_tool_result') {
        const ref = String(call.args.ref);
        if (!/^[a-f\d-]{36}$/.test(ref)) throw new Fault('INVALID_RESULT_REF');
        const offset = Number(call.args.offset ?? 0);
        if (!Number.isSafeInteger(offset) || offset < 0) throw new Fault('INVALID_OFFSET');
        result = {
          ref,
          offset,
          text: readFileSync(join(this.dir, 'work', 'results', ref), 'utf8').slice(offset, offset + 2048)
        };
      } else if (call.name === 'activate_skill' || call.name === 'read_skill_resource') {
        result = this.skills.invoke(call.name, call.args);
        this.evt(call.name === 'activate_skill' ? 'skill.activation' : 'skill.resource', {
          ...common,
          args: call.args,
          estimatedTokens: Math.ceil(Buffer.byteLength(json(result)) / 3)
        });
      } else {
        const inject =
          process.env.HARNESS_TEST_MODE === '1' &&
          process.env.HARNESS_TEST_MCP_DROP_ONCE === '1' &&
          !write &&
          !db.one("SELECT seq FROM events WHERE runId=? AND type='mcp.fault_injected'", key);
        if (inject) {
          await this.mcp.close();
          this.evt('mcp.fault_injected', { ...common, reason: 'closed stdio transport' });
        }
        try {
          result = await this.mcp.invoke(call.name, call.args, signal, call.id, inv.effect);
        } catch (e) {
          if (
            write ||
            signal.aborted ||
            this.cfg.limits.retries < 1 ||
            !/closed|connect|transport/i.test(String(e))
          )
            throw e;
          this.evt('mcp.reconnect', common);
          this.mcp = await this.reconnect();
          this.fence();
          signal.throwIfAborted();
          result = await this.mcp.invoke(call.name, call.args, signal, call.id, inv.effect);
        }
      }
      if (write) faultPoint('after-effect');
      const out = scrub(result),
        body = json(out ?? null);
      const resultDir = join(this.dir, 'work', 'results');
      mkdirSync(resultDir, { recursive: true });
      writeFileSync(join(resultDir, inv.id), body.slice(0, 131072));
      return finish(
        body.length > 12000 ? { ref: inv.id, preview: body.slice(0, 4096), length: body.length } : out
      );
    } catch (e) {
      this.fence();
      // Losing a transport after dispatch does not establish whether a write happened.
      const dispatched = db.one('SELECT status FROM tool_invocations WHERE id=?', inv.id).status === 'started';
      if (
        write &&
        dispatched &&
        (signal.aborted ||
          /closed|disconnect|timeout|timed out|transport|EFFECT_UNKNOWN|RECONCILIATION_REQUIRED/i.test(String(e)))
      ) {
        db.tx(() => transition(db, key, 'NEEDS_RECONCILIATION', 'EFFECT_UNKNOWN', this.owner));
        throw e;
      }
      db.tx(() => {
        db.set("UPDATE tool_invocations SET status='error' WHERE id=?", inv.id);
        this.evt('tool.error', { ...common, error: String(e).slice(0, 240), durationMs: Date.now() - started });
      });
      throw e;
    }
  }
}

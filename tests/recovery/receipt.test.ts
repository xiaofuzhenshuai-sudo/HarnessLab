import { expect, it } from 'vitest';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digest, sha } from '../../packages/security/index.ts';
import { reconcileWrite } from '../../apps/api/src/writes.ts';

it('checks the registered target and receipt before publishing any staged bytes', async () => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'hl-receipt-')));
  try {
    const effect = 'staged-review';
    const invocation = { effect, argsHash: digest({ action: 'write_review' }) };
    const stage = join(dir, 'work', 'stage-' + sha(effect));
    const receipts = join(dir, 'work', 'receipts');
    const dest = join(dir, 'artifacts');
    await mkdir(stage, { recursive: true });
    await mkdir(receipts);
    await mkdir(dest);
    const receipt = join(receipts, sha(effect) + '.json');
    const contents = Buffer.from('review');
    const artifact = { name: 'report.md', size: contents.length, sha256: sha(contents) };
    const valid = { state: 'staged', effect, artifact };
    await writeFile(join(stage, artifact.name), contents);
    await writeFile(join(stage, 'summary.json'), contents);
    for (const invalid of [
      '{',
      'null',
      JSON.stringify({ ...valid, state: 'unknown' }),
      JSON.stringify({ ...valid, effect: 'other' }),
      JSON.stringify({ ...valid, artifact: { ...artifact, size: 1 } }),
      JSON.stringify({ ...valid, artifact: { ...artifact, name: 'summary.json' } }),
      JSON.stringify({ ...valid, artifact: { ...artifact, sha256: sha('different') } })
    ]) {
      await writeFile(receipt, invalid);
      expect(await reconcileWrite(dir, invocation)).toBeNull();
      expect(await readdir(dest)).toEqual([]);
    }
    await writeFile(receipt, JSON.stringify(valid));
    expect(await reconcileWrite(dir, invocation)).toEqual([artifact]);
    expect(JSON.parse(await readFile(receipt, 'utf8')).state).toBe('committed');
    expect(await readFile(join(dest, artifact.name))).toEqual(contents);
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});

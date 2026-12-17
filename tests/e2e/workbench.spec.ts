import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { runRecovery } from '../../scripts/experiments/recovery.ts';
test('submits an offline task, approves writes, downloads verified output and compares two configurations', async ({
  page,
  request
}) => {
  const api = '/api/v1';
  const r = await request.post(api + '/profiles', {
    data: { id: 'approval-test', name: 'Offline 审批', config: { approveWrites: true } }
  });
  expect(r.ok()).toBeTruthy();
  await page.goto('/');
  await page.getByLabel('任务模板').selectOption('review-basic');
  await page.getByLabel('运行配置').selectOption('approval-test');
  mkdirSync('docs/screenshots', { recursive: true });
  if (process.env.CAPTURE_DOCS === 'all') await page.screenshot({ path: 'docs/screenshots/workbench.png' });
  await page.getByRole('button', { name: '启动运行' }).click();
  await expect(page.getByRole('heading', { name: '运行详情' })).toBeVisible();
  const current = page.url();
  await page.reload();
  for (let i = 0; i < 2; i++) {
    const approve = page.getByRole('button', { name: '批准', exact: true });
    await expect(approve).toBeVisible({ timeout: 60000 });
    const panel = page.locator('.approval');
    await expect(panel.getByRole('heading')).toContainText(i === 0 ? '合并文档行动项' : '生成文档核对报告');
    await expect(panel.locator('strong')).toHaveText(i === 0 ? 'action_items.json' : 'report.md');
    const decision = page.waitForResponse(
      (response) => response.url().endsWith('/decision') && response.status() === 200
    );
    await approve.click();
    await decision;
    await expect(approve).toHaveCount(0);
  }
  await expect(page.getByText('验证通过', { exact: true })).toBeVisible({ timeout: 90000 });
  const doc = page.getByRole('link', { name: /report.md/ });
  expect((await request.get((await doc.getAttribute('href'))!)).status()).toBe(200);
  expect(page.url()).toBe(current);
  const seq = await page.locator('details.event code').allTextContents();
  expect(new Set(seq).size).toBe(seq.length);
  expect(seq.length).toBeGreaterThan(15);
  await page.getByRole('link', { name: '评测中心' }).click();
  await page.getByLabel('任务', { exact: true }).selectOption('review-basic');
  for (const cb of await page.getByRole('checkbox').all()) await cb.uncheck();
  await page.getByLabel('baseline · Offline', { exact: true }).check();
  await page.getByLabel('managed · Offline', { exact: true }).check();
  await page.getByRole('button', { name: '启动实验' }).click();
  await expect(page.getByText(/· COMPLETED/)).toBeVisible({ timeout: 120000 });
  const json = page.getByRole('link', { name: '导出 JSON' });
  const exp = await (await request.get((await json.getAttribute('href'))!)).json();
  expect(exp.samples).toHaveLength(2);
  expect(exp.samples.every((s: { passed: boolean }) => s.passed)).toBeTruthy();
  expect(exp.groups.every((g: { valid: number; passed: number }) => g.valid === 1 && g.passed === 1)).toBeTruthy();
});

test('opens the original reconciliation event after two API restarts', async ({ page }) => {
  const evidence = await runRecovery(undefined, async (url) => {
    await page.goto(url);
    const trail = page.getByRole('region', { name: '故障恢复记录' });
    await expect(trail.getByText('运行中断', { exact: true })).toHaveCount(2);
    await expect(trail.getByText('恢复原审批', { exact: true })).toBeVisible();
    await expect(trail.getByText('运行完成', { exact: true })).toBeVisible();
    const row = trail.getByRole('button', { name: /写入已核对/ });
    await expect(row).toContainText('action_items.json · SHA-256 一致 · 共派发 1 次');
    await expect(page.getByText('验证通过', { exact: true })).toBeVisible();
    if (process.env.CAPTURE_DOCS === '1' || process.env.CAPTURE_DOCS === 'all') {
      mkdirSync('docs/screenshots', { recursive: true });
      await page.screenshot({ path: 'docs/screenshots/recovery.png' });
    }
    await page.getByLabel('事件类型').selectOption('run.state');
    await row.click();
    const detail = page.locator('details.event[open]');
    await expect(detail).toContainText('tool.end');
    await expect(detail).toContainText('"reconciled": true');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(trail).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.goto('about:blank');
  });
  if (process.env.CAPTURE_DOCS === '1' || process.env.CAPTURE_DOCS === 'all') {
    writeFileSync('docs/evidence/recovery.json', JSON.stringify(evidence, null, 2) + '\n');
  }
});
